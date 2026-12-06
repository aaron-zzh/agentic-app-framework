package com.xuejiai.aaf.module.ai.aigc.configuration.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.List;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;

import com.xuejiai.aaf.module.ai.aigc.configuration.domain.AigcSnippet;
import com.xuejiai.aaf.module.ai.aigc.configuration.repository.AigcSnippetRepository;
import com.xuejiai.aaf.module.system.org.event.OrganizationCreatedEvent;
import com.xuejiai.aaf.test.BaseMockitoUnitTest;

class AigcSnippetProvisioningListenerTest extends BaseMockitoUnitTest {

    @Mock private AigcSnippetRepository repository;
    @InjectMocks private AigcSnippetProvisioningListener listener;

    @Test
    @DisplayName("Given 组织已有部分内置片段 When 初始化内置片段 Then 只创建未存在的组织级公开只读片段")
    void should_provision_only_missing_builtin_snippets() {
        // 组织 10 已有 cinematic-lighting；组织 11 一条都没有，作为全量内置片段的基准，避免写死片段数量
        when(repository.existsByOrgIdAndBuiltinCodeAndDeletedFalse(10L, "cinematic-lighting"))
                .thenReturn(true);

        listener.provision(new OrganizationCreatedEvent(10L));
        listener.provision(new OrganizationCreatedEvent(11L));

        @SuppressWarnings("unchecked")
        var captor = ArgumentCaptor.forClass((Class<List<AigcSnippet>>) (Class<?>) List.class);
        verify(repository, times(2)).saveAll(captor.capture());
        var partial = captor.getAllValues().get(0);
        var full = captor.getAllValues().get(1);

        var fullCodes = full.stream().map(AigcSnippet::getBuiltinCode).toList();
        assertThat(fullCodes).doesNotHaveDuplicates().contains("cinematic-lighting");
        assertThat(partial)
                .allSatisfy(
                        snippet -> {
                            assertThat(snippet.getOrgId()).isEqualTo(10L);
                            assertThat(snippet.getWorkspaceId()).isNull();
                            assertThat(snippet.getOwnerId()).isNull();
                            assertThat(snippet.getIsPublic()).isTrue();
                            assertThat(snippet.getBuiltinCode()).isNotBlank();
                        })
                .extracting(AigcSnippet::getBuiltinCode)
                .containsExactlyElementsOf(
                        fullCodes.stream()
                                .filter(code -> !"cinematic-lighting".equals(code))
                                .toList());
    }

    @Test
    @DisplayName("Given 新组织 When 初始化内置片段 Then 宣传页风格不绑定项目类型供视觉类模板共享")
    void should_provision_promo_styles_without_project_type() {
        // 调用
        listener.provision(new OrganizationCreatedEvent(12L));

        // 断言
        @SuppressWarnings("unchecked")
        var captor = ArgumentCaptor.forClass((Class<List<AigcSnippet>>) (Class<?>) List.class);
        verify(repository).saveAll(captor.capture());
        assertThat(captor.getValue())
                .filteredOn(snippet -> snippet.getBuiltinCode().startsWith("promo-"))
                .hasSize(4)
                .allSatisfy(
                        snippet -> {
                            assertThat(snippet.getCategory()).isEqualTo("风格");
                            assertThat(snippet.getProjectTypeCode()).isNull();
                        });
    }
}
