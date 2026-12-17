package com.xuejiai.aaf.module.sdoc.doc.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.InstanceOfAssertFactories.LIST;
import static org.assertj.core.api.InstanceOfAssertFactories.MAP;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.core.io.ClassPathResource;
import org.springframework.core.io.support.PathMatchingResourcePatternResolver;

/** 内置文档 Markdown 解析单元测试。 */
class SdocBuiltinParserTest {

    private static final String PATH = "widgets/demo.md";
    private static final String UID = "0193f000-0000-7000-8000-00000000e999";

    // ==================== 合法文件 ====================

    @Test
    @DisplayName("Given 合法的内置文档 When 解析 Then 得到身份、元数据、内容层与视图层")
    void should_parse_identity_meta_content_and_layouts() {
        // 准备参数
        var raw =
                header(
                                """
                                uid: %s
                                shortCode: w-demo
                                kind: widget
                                typeName: 组件
                                title: 演示
                                summary: 一段摘要
                                tags: [a, b]
                                views: [text, source]
                                defaultView: text
                                contains:
                                  - 0193f000-0000-7000-8000-00000000000a
                                  - doc: 0193f000-0000-7000-8000-00000000000b
                                    version: 2
                                revision: 3
                                """
                                        .formatted(UID))
                        + """

                        # 演示

                        正文只供阅读。

                        ```json content
                        {"key": "sense.demo", "props": {"type": "object"}}
                        ```

                        ```json layouts
                        {"paged": {"design": {"width": 1920, "height": 1080}, "pages": []}}
                        ```
                        """;

        // 调用
        var doc = SdocBuiltinParser.parse(PATH, raw);

        // 断言：身份
        assertThat(doc.path()).isEqualTo(PATH);
        assertThat(doc.uid()).isEqualTo(UUID.fromString(UID));
        assertThat(doc.shortCode()).isEqualTo("w-demo");
        assertThat(doc.kind()).isEqualTo("widget");
        assertThat(doc.typeName()).isEqualTo("组件");
        assertThat(doc.revision()).isEqualTo(3);

        // 断言：元数据保持文件顺序且不含身份字段与 revision
        assertThat(doc.meta().keySet())
                .containsExactly("title", "summary", "tags", "views", "defaultView", "contains")
                .doesNotContain("uid", "shortCode", "kind", "typeName", "revision");
        assertThat(doc.meta()).containsEntry("tags", List.of("a", "b"));
        assertThat(doc.meta().get("contains"))
                .asInstanceOf(LIST)
                .containsExactly(
                        "0193f000-0000-7000-8000-00000000000a",
                        Map.of("doc", "0193f000-0000-7000-8000-00000000000b", "version", 2));

        // 断言：代码块
        assertThat(doc.content()).asInstanceOf(MAP).containsEntry("key", "sense.demo");
        assertThat(doc.layouts()).containsOnlyKeys("paged");
    }

    @Test
    @DisplayName("Given 无 typeName 或 typeName 为空白 When 解析 Then typeName 为空")
    void should_return_null_type_name_when_absent_or_blank() {
        var absent = SdocBuiltinParser.parse(PATH, header(baseHeader(1)));
        var blank = SdocBuiltinParser.parse(PATH, header(baseHeader(1) + "typeName: ' '\n"));

        assertThat(absent.typeName()).isNull();
        assertThat(blank.typeName()).isNull();
        assertThat(blank.meta()).doesNotContainKey("typeName");
    }

    @Test
    @DisplayName("Given 无 json 代码块 When 解析 Then 内容层与视图层为空，其他语言代码块被忽略")
    void should_return_null_content_and_layouts_when_no_blocks() {
        var raw =
                header(baseHeader(1))
                        + """

                        ```json
                        {"ignored": true}
                        ```

                        ```js content
                        const x = 1;
                        ```
                        """;

        var doc = SdocBuiltinParser.parse(PATH, raw);

        assertThat(doc.content()).isNull();
        assertThat(doc.layouts()).isNull();
    }

    @Test
    @DisplayName("Given CRLF 换行与 UTF-8 BOM When 解析 Then 与 LF 文件结果一致")
    void should_handle_crlf_and_bom() {
        var lf = header(baseHeader(1)) + "\n```json content\n{\"a\": 1}\n```\n";
        var crlf = "\uFEFF" + lf.replace("\n", "\r\n");

        var fromLf = SdocBuiltinParser.parse(PATH, lf);
        var fromCrlf = SdocBuiltinParser.parse(PATH, crlf);

        assertThat(fromCrlf.uid()).isEqualTo(fromLf.uid());
        assertThat(fromCrlf.meta()).isEqualTo(fromLf.meta());
        assertThat(fromCrlf.content()).isEqualTo(fromLf.content());
    }

    @Test
    @DisplayName("Given 文件头含 YAML 日期 When 解析 Then 转为 ISO 字符串")
    void should_normalize_yaml_date_to_iso_string() {
        var doc = SdocBuiltinParser.parse(PATH, header(baseHeader(1) + "published: 2026-12-14\n"));

        assertThat(doc.meta()).containsEntry("published", "2026-12-14T00:00Z");
    }

    // ==================== 非法文件 ====================

    @Test
    @DisplayName("Given 缺 uid When 解析 Then 抛错且信息含文件路径")
    void should_throw_with_path_when_uid_missing() {
        var raw = header(baseHeader(1).replace("uid: " + UID + "\n", ""));

        assertThatThrownBy(() -> SdocBuiltinParser.parse(PATH, raw))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining(PATH)
                .hasMessageContaining("缺少 uid");
    }

    @Test
    @DisplayName("Given uid 不是 UUID When 解析 Then 抛错且信息含文件路径")
    void should_throw_with_path_when_uid_invalid() {
        var raw = header(baseHeader(1).replace(UID, "not-a-uuid"));

        assertThatThrownBy(() -> SdocBuiltinParser.parse(PATH, raw))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining(PATH)
                .hasMessageContaining("uid 非法");
    }

    @Test
    @DisplayName("Given 缺 title When 解析 Then 抛错且信息含文件路径")
    void should_throw_with_path_when_title_missing() {
        var raw = header(baseHeader(1).replace("title: 演示\n", ""));

        assertThatThrownBy(() -> SdocBuiltinParser.parse(PATH, raw))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining(PATH)
                .hasMessageContaining("缺少 title");
    }

    @ParameterizedTest
    @DisplayName("Given revision 不是正整数 When 解析 Then 抛错且信息含文件路径")
    @ValueSource(strings = {"0", "-1", "'1'", "1.5", "abc"})
    void should_throw_with_path_when_revision_not_positive_integer(String revision) {
        var raw = header(baseHeader(1).replace("revision: 1", "revision: " + revision));

        assertThatThrownBy(() -> SdocBuiltinParser.parse(PATH, raw))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining(PATH)
                .hasMessageContaining("revision 须为正整数");
    }

    @Test
    @DisplayName("Given 缺 revision When 解析 Then 抛错且信息含文件路径")
    void should_throw_with_path_when_revision_missing() {
        var raw = header(baseHeader(1).replace("revision: 1\n", ""));

        assertThatThrownBy(() -> SdocBuiltinParser.parse(PATH, raw))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining(PATH)
                .hasMessageContaining("revision 须为正整数");
    }

    @Test
    @DisplayName("Given 重复的 json content 代码块 When 解析 Then 抛错且信息含文件路径")
    void should_throw_with_path_when_content_block_duplicated() {
        var raw =
                header(baseHeader(1))
                        + "\n```json content\n{\"a\": 1}\n```\n\n```json content\n{\"a\": 2}\n```\n";

        assertThatThrownBy(() -> SdocBuiltinParser.parse(PATH, raw))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining(PATH)
                .hasMessageContaining("重复的 json content 代码块");
    }

    @Test
    @DisplayName("Given 重复的 json layouts 代码块 When 解析 Then 抛错且信息含文件路径")
    void should_throw_with_path_when_layouts_block_duplicated() {
        var raw =
                header(baseHeader(1))
                        + "\n```json layouts\n{\"a\": {}}\n```\n\n```json layouts\n{\"b\": {}}\n```\n";

        assertThatThrownBy(() -> SdocBuiltinParser.parse(PATH, raw))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining(PATH)
                .hasMessageContaining("重复的 json layouts 代码块");
    }

    @Test
    @DisplayName("Given json content 代码块不是合法 JSON When 解析 Then 抛错且信息含文件路径")
    void should_throw_with_path_when_json_invalid() {
        var raw = header(baseHeader(1)) + "\n```json content\n{\"a\": 1,,}\n```\n";

        assertThatThrownBy(() -> SdocBuiltinParser.parse(PATH, raw))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining(PATH)
                .hasMessageContaining("不是合法 JSON");
    }

    @Test
    @DisplayName("Given json layouts 代码块不是对象 When 解析 Then 抛错且信息含文件路径")
    void should_throw_with_path_when_layouts_not_object() {
        var raw = header(baseHeader(1)) + "\n```json layouts\n[1, 2]\n```\n";

        assertThatThrownBy(() -> SdocBuiltinParser.parse(PATH, raw))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining(PATH)
                .hasMessageContaining("json layouts 须为对象");
    }

    @Test
    @DisplayName("Given 缺 YAML 文件头或文件头未闭合 When 解析 Then 抛错且信息含文件路径")
    void should_throw_with_path_when_header_missing_or_unclosed() {
        assertThatThrownBy(() -> SdocBuiltinParser.parse(PATH, "# 无文件头\n"))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining(PATH)
                .hasMessageContaining("缺少 YAML 文件头");
        assertThatThrownBy(() -> SdocBuiltinParser.parse(PATH, "---\n" + baseHeader(1)))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining(PATH)
                .hasMessageContaining("YAML 文件头未闭合");
    }

    @Test
    @DisplayName("Given YAML 文件头不是对象 When 解析 Then 抛错且信息含文件路径")
    void should_throw_with_path_when_header_not_map() {
        assertThatThrownBy(() -> SdocBuiltinParser.parse(PATH, "---\n- a\n- b\n---\n"))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining(PATH)
                .hasMessageContaining("YAML 文件头不是对象");
    }

    // ==================== 仓库真实文件冒烟 ====================

    @Test
    @DisplayName("Given 仓库中的保存状态组件 When 解析 Then 身份、元数据与内容层正确，无视图层")
    void should_parse_real_save_status_widget() throws IOException {
        var doc =
                SdocBuiltinParser.parse(
                        "widgets/save-status.md", read("sdoc/builtin/widgets/save-status.md"));

        assertThat(doc.uid()).isEqualTo(UUID.fromString("0193f000-0000-7000-8000-00000000e014"));
        assertThat(doc.shortCode()).isEqualTo("w-save-status");
        assertThat(doc.kind()).isEqualTo("widget");
        assertThat(doc.typeName()).isEqualTo("组件");
        assertThat(doc.revision()).isEqualTo(1);
        assertThat(doc.meta()).containsEntry("title", "保存状态").containsEntry("defaultView", "text");
        assertThat(doc.content()).asInstanceOf(MAP).containsEntry("key", "sense.save-status");
        assertThat(doc.layouts()).isNull();
    }

    @Test
    @DisplayName("Given 仓库中的分页视图定义 When 解析 Then 内容层为视图定义 JSON")
    void should_parse_real_paged_view() throws IOException {
        var doc = SdocBuiltinParser.parse("views/paged.md", read("sdoc/builtin/views/paged.md"));

        assertThat(doc.shortCode()).isEqualTo("v-paged");
        assertThat(doc.typeName()).isEqualTo("视图");
        assertThat(doc.content())
                .asInstanceOf(MAP)
                .containsEntry("key", "paged")
                .containsEntry("timeline", true);
        assertThat(((Map<?, ?>) doc.content()).get("widgets")).asInstanceOf(LIST).hasSize(8);
    }

    @Test
    @DisplayName("Given 仓库中全部内置文档（不含 samples） When 逐个解析 Then 均合法且 uid、短码不重复")
    void should_parse_all_builtin_documents() throws IOException {
        // 准备参数：与 SdocBuiltinLoader 相同的扫描位置
        var resources =
                new PathMatchingResourcePatternResolver()
                        .getResources("classpath*:sdoc/builtin/**/*.md");
        var uids = new HashSet<UUID>();
        var shortCodes = new HashSet<String>();
        var parsed = 0;

        // 调用 + 断言
        for (var resource : resources) {
            var url = resource.getURL().toString();
            var path = url.substring(url.lastIndexOf("/sdoc/builtin/") + "/sdoc/builtin/".length());
            if (path.startsWith("samples/")) {
                continue;
            }
            var doc =
                    SdocBuiltinParser.parse(
                            path, resource.getContentAsString(StandardCharsets.UTF_8));
            assertThat(uids.add(doc.uid())).as("uid 重复：%s", path).isTrue();
            assertThat(shortCodes.add(doc.shortCode())).as("短码重复：%s", path).isTrue();
            parsed++;
        }
        assertThat(parsed).isPositive();
    }

    // ==================== 辅助 ====================

    private static String baseHeader(int revision) {
        return """
                uid: %s
                shortCode: w-demo
                kind: widget
                title: 演示
                revision: %d
                """
                .formatted(UID, revision);
    }

    private static String header(String yaml) {
        return "---\n" + yaml + "---\n";
    }

    private static String read(String classpath) throws IOException {
        return new ClassPathResource(classpath).getContentAsString(StandardCharsets.UTF_8);
    }
}
