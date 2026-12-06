package com.xuejiai.aaf.module.ai.aigc.project.service;

import static org.assertj.core.api.Assertions.assertThatCode;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.springframework.context.ApplicationEventPublisher;

import com.xuejiai.aaf.framework.intelligent.assistant.model.ArtifactCompletionContract.CompletionSignal;
import com.xuejiai.aaf.module.ai.aigc.configuration.api.AigcBlueprintProcessPolicy;
import com.xuejiai.aaf.module.ai.aigc.configuration.api.AigcProjectInitializationSpec;
import com.xuejiai.aaf.module.ai.aigc.project.api.AigcBlueprintSourceType;
import com.xuejiai.aaf.module.ai.aigc.project.api.AigcObjectVersionCandidateCommand;
import com.xuejiai.aaf.module.ai.aigc.project.api.AigcObjectVersionView;
import com.xuejiai.aaf.module.ai.aigc.project.api.AigcProjectBlueprintSnapshotPayload;
import com.xuejiai.aaf.module.ai.aigc.project.api.AigcProjectSpecification;
import com.xuejiai.aaf.module.ai.aigc.project.domain.AigcProject;
import com.xuejiai.aaf.module.ai.aigc.project.domain.AigcProjectConfigSnapshot;
import com.xuejiai.aaf.module.ai.aigc.project.domain.AigcProjectObject;
import com.xuejiai.aaf.module.ai.aigc.project.event.AigcExecutionCandidateProducedEvent;
import com.xuejiai.aaf.module.ai.aigc.project.event.AigcProjectCandidateRegisteredEvent;
import com.xuejiai.aaf.module.ai.aigc.project.repository.AigcProjectConfigSnapshotRepository;
import com.xuejiai.aaf.module.ai.aigc.project.repository.AigcProjectObjectRepository;
import com.xuejiai.aaf.module.ai.aigc.project.repository.AigcProjectRepository;
import com.xuejiai.aaf.test.BaseMockitoUnitTest;

class AigcExecutionCandidateProducedListenerTest extends BaseMockitoUnitTest {

    @Mock private AigcProjectService projectService;
    @Mock private AigcProjectDeliveryService deliveryService;
    @Mock private AigcProjectRepository projectRepository;
    @Mock private AigcProjectObjectRepository objectRepository;
    @Mock private AigcProjectConfigSnapshotRepository snapshotRepository;
    @Mock private ApplicationEventPublisher eventPublisher;
    @InjectMocks private AigcExecutionCandidateProducedListener listener;

    @Test
    @DisplayName("Given 槽位未设采用确认门 When 登记两张图候选 Then 默认采用首个候选")
    void should_auto_adopt_first_candidate_when_slot_has_no_adopt_gate() {
        // mock 方法
        stubCandidates();
        stubPolicy("page", List.of("pagePlan.adopt", "project.archive"));

        // 调用
        listener.onCandidateProduced(event());

        // 断言
        verify(projectService, times(2)).appendCandidate(any());
        verify(deliveryService).autoAdoptDefault(1L, 2L, 91L);
        verify(eventPublisher).publishEvent(any(AigcProjectCandidateRegisteredEvent.class));
        verify(eventPublisher).publishEvent(any(CompletionSignal.class));
    }

    @Test
    @DisplayName("Given 槽位设有采用确认门 When 登记候选 Then 不默认采用")
    void should_skip_auto_adopt_when_slot_has_adopt_gate() {
        // mock 方法
        stubCandidates();
        stubPolicy("pagePlan", List.of("pagePlan.adopt", "project.archive"));

        // 调用
        listener.onCandidateProduced(event());

        // 断言
        verify(projectService, times(2)).appendCandidate(any());
        verify(deliveryService, never()).autoAdoptDefault(anyLong(), anyLong(), anyLong());
        verify(eventPublisher).publishEvent(any(AigcProjectCandidateRegisteredEvent.class));
    }

    @Test
    @DisplayName("Given 用户自建对象无 templateKey When 登记候选 Then 不默认采用")
    void should_skip_auto_adopt_when_object_has_no_template_key() {
        // mock 方法
        stubCandidates();
        var object = new AigcProjectObject();
        object.setId(2L);
        object.setProjectId(1L);
        when(objectRepository.findById(2L)).thenReturn(Optional.of(object));

        // 调用
        listener.onCandidateProduced(event());

        // 断言
        verify(deliveryService, never()).autoAdoptDefault(anyLong(), anyLong(), anyLong());
        verify(projectRepository, never()).findById(anyLong());
    }

    @Test
    @DisplayName("Given 默认采用抛异常 When 登记候选 Then 候选登记与事件发布不受影响")
    void should_not_fail_registration_when_auto_adopt_throws() {
        // mock 方法
        stubCandidates();
        stubPolicy("page", List.of());
        when(deliveryService.autoAdoptDefault(1L, 2L, 91L))
                .thenThrow(new IllegalStateException("锁超时"));

        // 调用 + 断言
        assertThatCode(() -> listener.onCandidateProduced(event())).doesNotThrowAnyException();
        verify(projectService, times(2)).appendCandidate(any());
        verify(eventPublisher).publishEvent(any(AigcProjectCandidateRegisteredEvent.class));
        verify(eventPublisher).publishEvent(any(CompletionSignal.class));
    }

    private void stubCandidates() {
        when(projectService.appendCandidate(any(AigcObjectVersionCandidateCommand.class)))
                .thenReturn(new AigcObjectVersionView(91L, 2L, 1, "candidate", 7L))
                .thenReturn(new AigcObjectVersionView(92L, 2L, 2, "candidate", 7L));
    }

    private void stubPolicy(String templateKey, List<String> confirmationGateKeys) {
        var object = new AigcProjectObject();
        object.setId(2L);
        object.setProjectId(1L);
        object.setBlueprintTemplateKey(templateKey);
        var project = new AigcProject();
        project.setId(1L);
        project.setConfigSnapshotId(5L);
        var snapshot = new AigcProjectConfigSnapshot();
        snapshot.setProjectId(1L);
        snapshot.setSnapshot(snapshotPayload(confirmationGateKeys));
        when(objectRepository.findById(2L)).thenReturn(Optional.of(object));
        when(projectRepository.findById(1L)).thenReturn(Optional.of(project));
        when(snapshotRepository.findById(5L)).thenReturn(Optional.of(snapshot));
    }

    private AigcExecutionCandidateProducedEvent event() {
        return new AigcExecutionCandidateProducedEvent(
                UUID.randomUUID(),
                7L,
                8L,
                9L,
                7L,
                1L,
                2L,
                List.of(),
                List.of(501L, 502L),
                Instant.now());
    }

    private AigcProjectBlueprintSnapshotPayload snapshotPayload(List<String> confirmationGateKeys) {
        return new AigcProjectBlueprintSnapshotPayload(
                AigcBlueprintSourceType.CATALOG,
                "blueprint:1@1.0.0",
                new AigcProjectSpecification(
                        "service_promo",
                        "1.0.0",
                        "standard",
                        List.of(),
                        List.of(),
                        null,
                        null,
                        null,
                        List.of(),
                        List.of(),
                        List.of(),
                        List.of(),
                        null,
                        List.of(),
                        null,
                        null,
                        null,
                        List.of()),
                AigcProjectInitializationSpec.empty(),
                List.of(),
                List.of(),
                List.of(),
                List.of(),
                List.of(),
                List.of(),
                new AigcBlueprintProcessPolicy(true, "OPTIONAL", List.of(), confirmationGateKeys),
                2);
    }
}
