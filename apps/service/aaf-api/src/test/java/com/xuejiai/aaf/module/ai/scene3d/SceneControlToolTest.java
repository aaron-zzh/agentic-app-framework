package com.xuejiai.aaf.module.ai.scene3d;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.InstanceOfAssertFactories.map;

import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ClassPathResource;

import com.xuejiai.aaf.common.util.JsonUtils;
import com.xuejiai.aaf.framework.intelligent.agent.model.InvocationContext;
import com.xuejiai.aaf.framework.intelligent.agent.model.ToolAuthorizationContext;
import com.xuejiai.aaf.framework.intelligent.agent.model.ToolRef;
import com.xuejiai.aaf.framework.intelligent.agent.port.ToolInvocationPort.ToolInvocation;
import com.xuejiai.aaf.framework.intelligent.shared.event.ExecutionEvent.ControlMode;
import com.xuejiai.aaf.framework.intelligent.shared.id.StableId.AssistantId;
import com.xuejiai.aaf.framework.intelligent.shared.id.StableId.ConversationId;
import com.xuejiai.aaf.framework.intelligent.shared.id.StableId.CorrelationId;
import com.xuejiai.aaf.framework.intelligent.shared.id.StableId.ExecutionId;
import com.xuejiai.aaf.framework.intelligent.shared.id.StableId.IdempotencyKey;
import com.xuejiai.aaf.framework.intelligent.shared.id.StableId.RunId;
import com.xuejiai.aaf.framework.intelligent.shared.id.StableId.SessionId;
import com.xuejiai.aaf.framework.intelligent.shared.id.StableId.TaskId;
import com.xuejiai.aaf.framework.intelligent.shared.id.StableId.TenantId;
import com.xuejiai.aaf.framework.intelligent.shared.id.StableId.UserId;
import com.xuejiai.aaf.module.ai.skill.SkillMarkdownSourceParser;
import com.xuejiai.aaf.module.ai.skill.SkillMarkdownSourceParser.ToolRequirement;

import tools.jackson.core.type.TypeReference;

class SceneControlToolTest {

    private final SceneControlTool tool = new SceneControlTool(new SceneManifestRegistry());

    @Test
    @DisplayName("Given 内置工具 When 读取元数据 Then 只读且 schema 必填 sceneId 与 action")
    void should_declare_read_only_schema() {
        // 调用 + 断言
        assertThat(tool.toolName()).isEqualTo("scene_control");
        assertThat(tool.readOnly()).isTrue();
        assertThat(tool.description()).isNotBlank();
        assertThat(tool.inputSchema())
                .containsEntry("type", "object")
                .containsEntry("additionalProperties", false)
                .containsEntry("required", List.of("sceneId", "action"));
        assertThat(tool.inputSchema().get("properties"))
                .asInstanceOf(map(String.class, Object.class))
                .containsOnlyKeys(
                        "sceneId",
                        "action",
                        "targets",
                        "animation",
                        "expression",
                        "material",
                        "visible");
    }

    @Test
    @DisplayName("Given 合法播放动画指令 When 调用 Then 返回校验后的指令且省略无值字段")
    void should_return_command_when_play_animation_valid() {
        // 调用
        var result =
                tool.invoke(
                                invocation(
                                        Map.of(
                                                "sceneId",
                                                "robot",
                                                "action",
                                                "PLAY_ANIMATION",
                                                "animation",
                                                "Wave")))
                        .block();

        // 断言
        assertThat(result).isNotNull();
        assertThat(
                        JsonUtils.parseObject(
                                result.output(), new TypeReference<Map<String, Object>>() {}))
                .containsExactly(
                        Map.entry("type", "scene_control"),
                        Map.entry("sceneId", "robot"),
                        Map.entry("action", "PLAY_ANIMATION"),
                        Map.entry("animation", "Wave"));
        assertThat(result.metadata()).containsEntry("action", "PLAY_ANIMATION");
    }

    @Test
    @DisplayName("Given 合法高亮、显示隐藏、换材质、表情与复位指令 When 调用 Then 每条指令只带所需字段")
    void should_return_commands_for_each_valid_action() {
        // 调用 + 断言
        assertThat(
                        output(
                                Map.of(
                                        "sceneId",
                                        "robot",
                                        "action",
                                        "HIGHLIGHT",
                                        "targets",
                                        List.of("Shoulder.L", "Arm.L", "Hand.L", "Hand.L"))))
                .containsEntry("targets", List.of("Shoulder.L", "Arm.L", "Hand.L"))
                .containsOnlyKeys("type", "sceneId", "action", "targets");
        assertThat(
                        output(
                                Map.of(
                                        "sceneId",
                                        "robot",
                                        "action",
                                        "SET_VISIBLE",
                                        "targets",
                                        List.of("Head"),
                                        "visible",
                                        false)))
                .containsEntry("visible", false)
                .containsEntry("targets", List.of("Head"));
        assertThat(
                        output(
                                Map.of(
                                        "sceneId",
                                        "robot",
                                        "action",
                                        "SET_MATERIAL",
                                        "targets",
                                        List.of("Foot.R"),
                                        "material",
                                        "Main")))
                .containsEntry("material", "Main");
        assertThat(
                        output(
                                Map.of(
                                        "sceneId",
                                        "robot",
                                        "action",
                                        "SET_EXPRESSION",
                                        "expression",
                                        "Surprised")))
                .containsEntry("expression", "Surprised");
        assertThat(output(Map.of("sceneId", "robot", "action", "RESET")))
                .containsOnlyKeys("type", "sceneId", "action");
    }

    @Test
    @DisplayName("Given 未登记场景 When 调用 Then 拒绝执行")
    void should_reject_when_scene_unknown() {
        assertRejected(Map.of("sceneId", "car", "action", "RESET"), "未知场景");
    }

    @Test
    @DisplayName("Given 清单外部件 When 高亮 Then 拒绝执行")
    void should_reject_when_part_unknown() {
        assertRejected(
                Map.of("sceneId", "robot", "action", "HIGHLIGHT", "targets", List.of("Tail")),
                "未知部件");
    }

    @Test
    @DisplayName("Given 未定义动作 When 调用 Then 拒绝执行")
    void should_reject_when_action_unknown() {
        assertRejected(Map.of("sceneId", "robot", "action", "EXPLODE"), "未知动作");
    }

    @Test
    @DisplayName("Given 动作缺少必需参数 When 调用 Then 拒绝执行")
    void should_reject_when_required_parameter_missing() {
        assertRejected(Map.of("sceneId", "robot", "action", "PLAY_ANIMATION"), "缺少必需参数");
        assertRejected(
                Map.of("sceneId", "robot", "action", "SET_VISIBLE", "targets", List.of("Head")),
                "缺少必需参数: visible");
        assertRejected(
                Map.of("sceneId", "robot", "action", "HIGHLIGHT", "targets", List.of()),
                "非空部件 key 数组");
        assertRejected(Map.of("action", "RESET"), "sceneId 必须为非空字符串");
    }

    @Test
    @DisplayName("Given 清单外动画、表情或材质 When 调用 Then 拒绝执行")
    void should_reject_when_animation_expression_or_material_unknown() {
        assertRejected(
                Map.of("sceneId", "robot", "action", "PLAY_ANIMATION", "animation", "Fly"),
                "未知 animation");
        assertRejected(
                Map.of("sceneId", "robot", "action", "SET_EXPRESSION", "expression", "Happy"),
                "未知 expression");
        assertRejected(
                Map.of(
                        "sceneId",
                        "robot",
                        "action",
                        "SET_MATERIAL",
                        "targets",
                        List.of("Head"),
                        "material",
                        "Gold"),
                "未知 material");
    }

    @Test
    @DisplayName("Given 动作带无关参数或未知参数 When 调用 Then 拒绝执行")
    void should_reject_when_parameter_not_applicable() {
        assertRejected(
                Map.of("sceneId", "robot", "action", "RESET", "targets", List.of("Head")),
                "不接受参数: targets");
        assertRejected(Map.of("sceneId", "robot", "action", "RESET", "speed", 2), "不接受参数: speed");
        assertRejected(
                Map.of(
                        "sceneId",
                        "robot",
                        "action",
                        "SET_VISIBLE",
                        "targets",
                        List.of("Head"),
                        "visible",
                        "false"),
                "visible 必须为布尔值");
    }

    @Test
    @DisplayName("Given 3D 场景角色种子 When 对照技能必需工具 Then 必需工具都在角色白名单内且绑定 3D 场景知识库")
    void should_seed_scene_role_whitelist_covering_skill_required_tools() throws Exception {
        // 准备参数
        var skill =
                new SkillMarkdownSourceParser()
                        .parse(
                                new ClassPathResource(
                                        "aaf/skills/system.skill.scene-3d-control.md"));
        var block = between(seedSql(), "SELECT 'system.role.scene-3d'", "FROM ai_role_category");
        var literals = Pattern.compile("'(\\[[^']*])'").matcher(block).results().toList();

        // 断言
        assertThat(skill.toolAccessMode()).isEqualTo("RESTRICT");
        assertThat(skill.systemBinding()).isNull();
        assertThat(literals).hasSize(3);
        assertThat(literals.get(0).group(1))
                .isEqualTo(
                        "[{\"skillKey\":\"system.skill.scene-3d-control\",\"activationMode\":\"ON_DEMAND\"}]");
        var whitelist = JsonUtils.parseArray(literals.get(1).group(1), String.class);
        assertThat(whitelist)
                .containsAll(skill.tools().stream().map(ToolRequirement::toolName).toList())
                .containsExactly(SceneControlTool.TOOL_NAME);
        assertThat(literals.get(2).group(1))
                .isEqualTo("[\"00000000-0000-0000-0000-000000000302\"]");
    }

    @Test
    @DisplayName("Given 默认用户模板与默认角色种子 When 检查工具白名单 Then 只有 3D 场景角色持有 scene_control")
    void should_keep_scene_control_out_of_default_role() throws Exception {
        // 准备参数
        var sql = seedSql();
        var generalist = between(sql, "4, 'system.role.generalist'", "ON CONFLICT");
        var template = between(sql, "1, 6, 'system.assistant.default-user'", "ON CONFLICT");

        // 断言
        assertThat(generalist).doesNotContain(SceneControlTool.TOOL_NAME);
        assertThat(template).doesNotContain(SceneControlTool.TOOL_NAME);
        assertThat(Pattern.compile("\"scene_control\"").matcher(sql).results().count())
                .isEqualTo(1);
    }

    private Map<String, Object> output(Map<String, Object> arguments) {
        var result = tool.invoke(invocation(arguments)).block();
        assertThat(result).isNotNull();
        return JsonUtils.parseObject(result.output(), new TypeReference<Map<String, Object>>() {});
    }

    private void assertRejected(Map<String, Object> arguments, String message) {
        assertThatThrownBy(() -> tool.invoke(invocation(arguments)).block())
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining(message);
    }

    private static String seedSql() throws Exception {
        return new ClassPathResource("db/seed/v12__init_seed_data.sql")
                .getContentAsString(StandardCharsets.UTF_8);
    }

    private static String between(String text, String start, String end) {
        var from = text.indexOf(start);
        assertThat(from).as("种子缺少片段: " + start).isNotNegative();
        var to = text.indexOf(end, from);
        assertThat(to).as("种子片段未结束: " + start).isPositive();
        return text.substring(from, to);
    }

    private static ToolInvocation invocation(Map<String, Object> arguments) {
        var identity = "execution-1";
        var context =
                new InvocationContext(
                        new TenantId("9"),
                        new UserId("7"),
                        11L,
                        new AssistantId("assistant-1"),
                        new ConversationId(identity),
                        new SessionId(identity),
                        new TaskId(identity),
                        new ExecutionId(identity),
                        new RunId(identity),
                        null,
                        new CorrelationId(identity),
                        null,
                        new IdempotencyKey(identity),
                        ControlMode.COLLABORATIVE,
                        null,
                        null,
                        new ToolAuthorizationContext(Map.of()));
        return new ToolInvocation(
                "call-1",
                new ToolRef(SceneControlTool.TOOL_NAME, 1L, SceneControlTool.TOOL_NAME),
                arguments,
                context);
    }
}
