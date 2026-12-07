package com.xuejiai.aaf.module.knowledge.controller;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.io.ByteArrayInputStream;
import java.time.LocalDateTime;
import java.util.UUID;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.security.access.prepost.PreAuthorize;

import com.xuejiai.aaf.framework.logging.OperationLog;
import com.xuejiai.aaf.framework.logging.OperationType;
import com.xuejiai.aaf.module.knowledge.service.KnowledgeBaseService;
import com.xuejiai.aaf.module.knowledge.vo.KnowledgeGraphVO.GraphProjectionStatusVO;

import jakarta.servlet.http.HttpServletRequest;

class KnowledgeBaseControllerTest {

    private static final String ADMIN_ONLY = "hasAnyRole('ORG_ADMIN', 'ADMIN', 'SUPER_ADMIN')";

    @Test
    @DisplayName("Given 图投影运维接口 When 检查方法权限 Then 仅允许管理员角色")
    void should_restrict_graph_projection_operations_to_admin_roles() throws Exception {
        var statusMethod =
                KnowledgeBaseController.class.getMethod("graphProjectionStatus", Long.class);
        var rebuildMethod =
                KnowledgeBaseController.class.getMethod(
                        "rebuildGraphProjection", Long.class, String.class);

        assertThat(statusMethod.getAnnotation(PreAuthorize.class).value()).isEqualTo(ADMIN_ONLY);
        assertThat(rebuildMethod.getAnnotation(PreAuthorize.class).value()).isEqualTo(ADMIN_ONLY);
    }

    @Test
    @DisplayName("Given 管理员查询图投影状态 When 调用控制器 Then 返回服务状态")
    void should_return_graph_projection_status() {
        var service = mock(KnowledgeBaseService.class);
        var controller = new KnowledgeBaseController(service, mock(HttpServletRequest.class));
        var status = status("READY", true, "request-1");
        when(service.getGraphProjectionStatus(9L)).thenReturn(status);

        var result = controller.graphProjectionStatus(9L);

        assertThat(result.data()).isSameAs(status);
        verify(service).getGraphProjectionStatus(9L);
    }

    @Test
    @DisplayName("Given 幂等键 When 请求重建图投影 Then 委托服务且记录运维审计")
    void should_delegate_rebuild_with_request_key_and_audit() throws Exception {
        var service = mock(KnowledgeBaseService.class);
        var controller = new KnowledgeBaseController(service, mock(HttpServletRequest.class));
        var status = status("READY", true, "request-2");
        when(service.rebuildGraphProjection(9L, "request-2")).thenReturn(status);

        var result = controller.rebuildGraphProjection(9L, "request-2");
        var method =
                KnowledgeBaseController.class.getMethod(
                        "rebuildGraphProjection", Long.class, String.class);
        var audit = method.getAnnotation(OperationLog.class);

        assertThat(result.data()).isSameAs(status);
        assertThat(audit.module()).isEqualTo("知识库");
        assertThat(audit.type()).isEqualTo(OperationType.OTHER);
        assertThat(audit.bizNo()).isEqualTo("#{p0}");
        verify(service).rebuildGraphProjection(9L, "request-2");
    }

    @Test
    @DisplayName("Given glb 文档原文件 When 读取 content Then 流式返回模型 MIME 且禁止 MIME 嗅探")
    void should_stream_model_content_with_nosniff() throws Exception {
        var service = mock(KnowledgeBaseService.class);
        var controller = new KnowledgeBaseController(service, mock(HttpServletRequest.class));
        var input = new ByteArrayInputStream(new byte[] {1, 2});
        when(service.openModelContent(9L, 11L))
                .thenReturn(
                        new KnowledgeBaseService.DocumentContent(
                                input, "model/gltf-binary", 2L, "机器人.glb"));

        var response = controller.documentContent(9L, 11L);

        assertThat(response.getHeaders().getContentType())
                .isEqualTo(MediaType.parseMediaType("model/gltf-binary"));
        assertThat(response.getHeaders().getFirst("X-Content-Type-Options")).isEqualTo("nosniff");
        assertThat(response.getHeaders().getContentLength()).isEqualTo(2L);
        assertThat(
                        ContentDisposition.parse(
                                        response.getHeaders()
                                                .getFirst(HttpHeaders.CONTENT_DISPOSITION))
                                .isInline())
                .isTrue();
        assertThat(response.getBody().getInputStream()).isSameAs(input);
    }

    private GraphProjectionStatusVO status(String state, boolean ready, String requestKey) {
        return new GraphProjectionStatusVO(
                UUID.randomUUID(),
                "NEO4J",
                7,
                7,
                ready ? 7 : 0,
                state,
                requestKey,
                null,
                LocalDateTime.of(2026, 8, 2, 11, 30),
                ready);
    }
}
