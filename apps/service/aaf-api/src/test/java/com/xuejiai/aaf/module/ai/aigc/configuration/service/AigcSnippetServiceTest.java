package com.xuejiai.aaf.module.ai.aigc.configuration.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.when;

import java.util.Optional;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.InjectMocks;
import org.mockito.Mock;

import com.xuejiai.aaf.framework.security.OperatorContext;
import com.xuejiai.aaf.module.ai.aigc.configuration.domain.AigcSnippet;
import com.xuejiai.aaf.module.ai.aigc.configuration.repository.AigcSnippetRepository;
import com.xuejiai.aaf.module.ai.aigc.media.api.AigcMediaApi;
import com.xuejiai.aaf.test.BaseMockitoUnitTest;

class AigcSnippetServiceTest extends BaseMockitoUnitTest {

    @Mock private AigcSnippetRepository repository;
    @Mock private AigcMediaApi mediaApi;
    @Mock private OperatorContext operatorContext;
    @InjectMocks private AigcSnippetService service;

    @Test
    @DisplayName("Given 平台内置风格片段 When 转换为响应 Then 携带内置编码且不绑定项目类型")
    void should_expose_builtin_code_when_builtin_snippet() {
        // 准备参数
        var snippet = new AigcSnippet();
        snippet.setId(1L);
        snippet.setName("暗黑科技紫");
        snippet.setCategory("风格");
        snippet.setBuiltinCode("promo-dark-tech-purple");
        snippet.setIsPublic(true);

        // mock 方法
        when(operatorContext.currentOwnerId()).thenReturn(Optional.of(9L));

        // 调用
        var vo = service.toVO(snippet);

        // 断言
        assertThat(vo.builtin()).isTrue();
        assertThat(vo.builtinCode()).isEqualTo("promo-dark-tech-purple");
        assertThat(vo.projectTypeCode()).isNull();
        assertThat(vo.ownedByCurrentUser()).isFalse();
    }

    @Test
    @DisplayName("Given 用户自建片段 When 转换为响应 Then 内置编码为空")
    void should_return_null_builtin_code_when_user_snippet() {
        // 准备参数
        var snippet = new AigcSnippet();
        snippet.setId(2L);
        snippet.setOwnerId(9L);

        // mock 方法
        when(operatorContext.currentOwnerId()).thenReturn(Optional.of(9L));

        // 调用
        var vo = service.toVO(snippet);

        // 断言
        assertThat(vo.builtin()).isFalse();
        assertThat(vo.builtinCode()).isNull();
        assertThat(vo.ownedByCurrentUser()).isTrue();
    }
}
