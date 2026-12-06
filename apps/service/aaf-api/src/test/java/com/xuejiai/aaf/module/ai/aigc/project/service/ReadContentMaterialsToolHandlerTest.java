package com.xuejiai.aaf.module.ai.aigc.project.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.Mock;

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
import com.xuejiai.aaf.module.ai.aigc.brand.api.AigcBrandApi;
import com.xuejiai.aaf.module.ai.aigc.brand.api.AigcBrandProfileVersionView;
import com.xuejiai.aaf.module.ai.aigc.project.api.AigcProjectApi;
import com.xuejiai.aaf.module.ai.aigc.project.repository.AigcProjectDocumentRefRepository;
import com.xuejiai.aaf.module.ai.aigc.project.repository.AigcProjectProfileRefRepository;
import com.xuejiai.aaf.module.document.api.DocumentVersionApi;
import com.xuejiai.aaf.module.document.api.DocumentVersionApi.DocumentVersionView;
import com.xuejiai.aaf.test.BaseMockitoUnitTest;

class ReadContentMaterialsToolHandlerTest extends BaseMockitoUnitTest {

    private static final long USER_ID = 7L;
    private static final long ORG_ID = 9L;
    private static final long WORKSPACE_ID = 11L;

    @Mock private AigcProjectApi projectApi;
    @Mock private AigcBrandApi brandApi;
    @Mock private AigcProjectProfileRefRepository profileRefRepository;
    @Mock private AigcProjectDocumentRefRepository documentRefRepository;
    @Mock private DocumentVersionApi documentVersionApi;

    private ReadContentMaterialsToolHandler handler;

    @BeforeEach
    void setUp() {
        handler =
                new ReadContentMaterialsToolHandler(
                        projectApi,
                        brandApi,
                        profileRefRepository,
                        documentRefRepository,
                        documentVersionApi);
    }

    @Test
    @DisplayName("Given 新建项目阶段只给文档版本 When 读取素材 Then 按用户权限读取固定版本且品牌为空")
    void should_read_pinned_documents_when_only_document_version_ids() {
        // mock 方法
        when(documentVersionApi.requireAccessible(List.of(31L, 32L), USER_ID, ORG_ID, WORKSPACE_ID))
                .thenReturn(List.of(version(31L, 301L, "简报"), version(32L, 302L, "价目")));

        // 调用
        var output = read(Map.of("documentVersionIds", List.of(31, 32L)), null);

        // 断言
        assertThat((List<?>) output.get("brands")).isEmpty();
        assertThat(documentVersionIds(output)).containsExactly(31, 32);
        verifyNoInteractions(brandApi);
        verify(documentVersionApi, never()).findCurrent(any());
    }

    @Test
    @DisplayName("Given 新建项目阶段只给文档 ID When 读取素材 Then 取当前版本并逐个校验访问权")
    void should_check_access_of_current_versions_when_only_document_ids() {
        // mock 方法
        when(documentVersionApi.findCurrent(List.of(301L, 302L)))
                .thenReturn(
                        Map.of(
                                301L, version(41L, 301L, "简报"),
                                302L, version(42L, 302L, "价目")));
        when(documentVersionApi.requireAccessible(List.of(41L, 42L), USER_ID, ORG_ID, WORKSPACE_ID))
                .thenReturn(List.of(version(41L, 301L, "简报"), version(42L, 302L, "价目")));

        // 调用
        var output = read(Map.of("documentIds", List.of(301.0, 302)), null);

        // 断言
        assertThat(documentVersionIds(output)).containsExactly(41, 42);
        verify(documentVersionApi)
                .requireAccessible(List.of(41L, 42L), USER_ID, ORG_ID, WORKSPACE_ID);
    }

    @Test
    @DisplayName("Given 文档 ID 没有当前版本 When 读取素材 Then 报错")
    void should_throw_when_document_has_no_current_version() {
        // mock 方法
        when(documentVersionApi.findCurrent(List.of(301L))).thenReturn(Map.of());

        // 调用 + 断言
        assertThatThrownBy(() -> read(Map.of("documentIds", List.of(301)), null))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("301");
    }

    @Test
    @DisplayName("Given 新建项目阶段只给品牌版本 When 读取素材 Then 返回单个品牌且项目文档为空")
    void should_read_brand_when_only_brand_version() {
        // mock 方法
        when(brandApi.requireVersion(5L, WORKSPACE_ID)).thenReturn(brand(5L));

        // 调用
        var output = read(Map.of("brandProfileVersionId", 5), null);

        // 断言
        assertThat((List<?>) output.get("brands")).hasSize(1);
        assertThat((List<?>) output.get("projectDocuments")).isEmpty();
        verify(documentVersionApi, never()).findCurrent(any());
    }

    @Test
    @DisplayName("Given 新建项目阶段三个参数都未提供 When 读取素材 Then 报错要求品牌版本或文档")
    void should_throw_when_no_material_argument() {
        // 调用 + 断言
        assertThatThrownBy(() -> read(Map.of("documentIds", List.of()), null))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("需要品牌版本或文档");
        verifyNoInteractions(brandApi, documentVersionApi);
    }

    @Test
    @DisplayName("Given 文档 ID 非正整数 When 读取素材 Then 报错")
    void should_throw_when_document_id_not_positive_integer() {
        // 调用 + 断言
        assertThatThrownBy(() -> read(Map.of("documentVersionIds", List.of(1.5)), null))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> read(Map.of("documentIds", List.of(0)), null))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    @DisplayName("Given 出现未知参数 When 读取素材 Then 报错")
    void should_throw_when_unknown_argument() {
        // 调用 + 断言
        assertThatThrownBy(() -> read(Map.of("workspaceId", 99), null))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("只接受");
        verifyNoInteractions(brandApi, documentVersionApi);
    }

    @Test
    @DisplayName("Given 项目域调用携带参数 When 读取素材 Then 拒绝范围参数")
    void should_throw_when_project_scope_has_arguments() {
        // 调用 + 断言
        assertThatThrownBy(() -> read(Map.of("documentIds", List.of(301)), 21L))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("不接受范围参数");
        verifyNoInteractions(projectApi, documentVersionApi);
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> read(Map<String, Object> arguments, Long projectId) {
        var result = handler.invoke(invocation(arguments, projectId)).block();
        assertThat(result).isNotNull();
        return JsonUtils.parseObject(result.output(), Map.class);
    }

    @SuppressWarnings("unchecked")
    private static List<Object> documentVersionIds(Map<String, Object> output) {
        return ((List<Map<String, Object>>) output.get("projectDocuments"))
                .stream().map(document -> document.get("documentVersionId")).toList();
    }

    private static DocumentVersionView version(Long id, Long documentId, String title) {
        return new DocumentVersionView(
                id,
                documentId,
                1,
                null,
                title,
                "正文",
                "markdown",
                null,
                null,
                null,
                null,
                USER_ID,
                "HUMAN",
                null);
    }

    private static AigcBrandProfileVersionView brand(Long versionId) {
        return new AigcBrandProfileVersionView(
                1L, versionId, 1, "BRAND", "{}", List.of(), List.of(), "品牌", "定位", "客户", "调性", "风格",
                "声明", "禁用");
    }

    private static ToolInvocation invocation(Map<String, Object> arguments, Long projectId) {
        var identity = "execution-1";
        var context =
                new InvocationContext(
                        new TenantId(String.valueOf(ORG_ID)),
                        new UserId(String.valueOf(USER_ID)),
                        WORKSPACE_ID,
                        projectId,
                        new AssistantId("assistant-1"),
                        new ConversationId(identity),
                        new SessionId(identity),
                        new TaskId(identity),
                        new ExecutionId(identity),
                        identity,
                        new RunId(identity),
                        null,
                        new CorrelationId(identity),
                        null,
                        new IdempotencyKey(identity),
                        ControlMode.COLLABORATIVE,
                        null,
                        null,
                        new ToolAuthorizationContext(Map.of()),
                        null,
                        null,
                        0,
                        0,
                        null,
                        null,
                        null,
                        Optional.empty(),
                        Set.of());
        return new ToolInvocation(
                "call-1",
                new ToolRef(
                        ReadContentMaterialsToolHandler.TOOL_NAME,
                        1L,
                        ReadContentMaterialsToolHandler.TOOL_NAME),
                arguments,
                context);
    }
}
