package com.xuejiai.aaf.module.ai.aigc.work.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.List;
import java.util.Optional;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.springframework.context.ApplicationEventPublisher;

import com.xuejiai.aaf.common.exception.BusinessException;
import com.xuejiai.aaf.framework.security.OperatorContext;
import com.xuejiai.aaf.module.ai.aigc.configuration.api.AigcChannelSpecApi;
import com.xuejiai.aaf.module.ai.aigc.event.service.AigcEventPublisher;
import com.xuejiai.aaf.module.ai.aigc.project.api.AigcDeliverableManifestView;
import com.xuejiai.aaf.module.ai.aigc.project.api.AigcProjectApi;
import com.xuejiai.aaf.module.ai.aigc.project.api.AigcProjectLifecycle;
import com.xuejiai.aaf.module.ai.aigc.project.api.AigcProjectView;
import com.xuejiai.aaf.module.ai.aigc.work.api.AigcWorkCollectCommand;
import com.xuejiai.aaf.module.ai.aigc.work.domain.AigcWork;
import com.xuejiai.aaf.module.ai.aigc.work.domain.AigcWorkPublication;
import com.xuejiai.aaf.module.ai.aigc.work.repository.AigcWorkPublicationRepository;
import com.xuejiai.aaf.module.ai.aigc.work.repository.AigcWorkRepository;
import com.xuejiai.aaf.test.BaseMockitoUnitTest;

class AigcWorkServiceTest extends BaseMockitoUnitTest {

    @Mock private AigcWorkRepository repository;
    @Mock private AigcWorkPublicationRepository publicationRepository;
    @Mock private AigcProjectApi projectApi;
    @Mock private AigcChannelSpecApi channelSpecApi;
    @Mock private OperatorContext operatorContext;
    @Mock private ApplicationEventPublisher eventPublisher;
    @Mock private AigcEventPublisher activityEventService;
    @InjectMocks private AigcWorkService service;

    @Test
    @DisplayName("Given Publication 版本已推进 When 按旧版本变更 Then CAS 拒绝")
    void should_reject_stale_publication_version() {
        // 准备参数
        var publication = publication("FAILED", 3);

        // 调用 + 断言
        assertThatThrownBy(() -> service.requirePublicationVersion(publication, 2))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("Publication 已被其他操作更新");
    }

    @Test
    @DisplayName("Given Work 存在活动 Publication When 判断归档前置 Then 阻断归档")
    void should_block_archive_when_active_publication_exists() {
        // 准备参数
        var pending = publication("PENDING", 1);
        var succeeded = publication("SUCCEEDED", 2);

        // 调用
        var active = AigcWorkService.hasActivePublication(List.of(succeeded, pending));

        // 断言
        assertThat(active).isTrue();
    }

    @Test
    @DisplayName("Given 免审项目已进入 DELIVERING When 收录作品 Then 按可交付清单校验并保存 Work")
    void should_collect_work_when_manifest_deliverable_without_review() {
        // 准备参数
        var project = org.mockito.Mockito.mock(AigcProjectView.class);
        var command = new AigcWorkCollectCommand(1L, 3L, 70L, 6, null, null, "collect-1");

        // mock 方法
        when(operatorContext.currentOwnerId()).thenReturn(Optional.of(9L));
        when(project.lifecycleStage()).thenReturn(AigcProjectLifecycle.DELIVERING);
        when(projectApi.lockForWorkMutation(1L, 9L, 6)).thenReturn(project);
        when(repository.findByProjectIdAndCollectIdempotencyKey(1L, "collect-1"))
                .thenReturn(Optional.empty());
        when(repository.findByDeliverableSetObjectIdAndManifestObjectVersionId(3L, 70L))
                .thenReturn(Optional.empty());
        when(projectApi.requireDeliverableManifest(1L, 3L, 70L))
                .thenReturn(new AigcDeliverableManifestView(1L, 3L, 70L, null, "hash"));

        // 调用
        service.collect(command);

        // 断言
        verify(projectApi).requireDeliverableManifest(1L, 3L, 70L);
        verify(repository).saveAndFlush(any(AigcWork.class));
    }

    private AigcWorkPublication publication(String status, int version) {
        var publication = new AigcWorkPublication();
        publication.setStatus(status);
        publication.setVersion(version);
        return publication;
    }
}
