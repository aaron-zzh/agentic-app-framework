package com.xuejiai.aaf.module.ai.aigc.project.service;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import com.xuejiai.aaf.common.util.JsonUtils;
import com.xuejiai.aaf.framework.intelligent.assistant.model.ArtifactCompletionContract.CompletionSignal;
import com.xuejiai.aaf.module.ai.aigc.configuration.api.AigcConfirmationGateKeys;
import com.xuejiai.aaf.module.ai.aigc.project.api.AigcObjectVersionCandidateCommand;
import com.xuejiai.aaf.module.ai.aigc.project.event.AigcExecutionCandidateProducedEvent;
import com.xuejiai.aaf.module.ai.aigc.project.event.AigcProjectCandidateRegisteredEvent;
import com.xuejiai.aaf.module.ai.aigc.project.repository.AigcProjectConfigSnapshotRepository;
import com.xuejiai.aaf.module.ai.aigc.project.repository.AigcProjectObjectRepository;
import com.xuejiai.aaf.module.ai.aigc.project.repository.AigcProjectRepository;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;

/** 将执行产出的候选登记为 Project 聚合内部 ObjectVersion，并按蓝图确认门推导是否默认采用首个候选。 */
@Slf4j
@Component
@RequiredArgsConstructor
public class AigcExecutionCandidateProducedListener {

    private final AigcProjectService projectService;
    private final AigcProjectDeliveryService deliveryService;
    private final AigcProjectRepository projectRepository;
    private final AigcProjectObjectRepository objectRepository;
    private final AigcProjectConfigSnapshotRepository snapshotRepository;
    private final ApplicationEventPublisher eventPublisher;

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT, fallbackExecution = true)
    public void onCandidateProduced(AigcExecutionCandidateProducedEvent event) {
        var versionIds = new ArrayList<Long>();
        for (var candidate : event.objectCandidates()) {
            var version =
                    projectService.appendCandidate(
                            new AigcObjectVersionCandidateCommand(
                                    event.projectId(),
                                    event.projectObjectId(),
                                    event.executionRunId(),
                                    event.executionSubmissionId(),
                                    event.executionReservationId(),
                                    event.rootExecutionRunId(),
                                    candidate.contentJson(),
                                    candidate.documentVersionId(),
                                    candidate.mediaVersionIds()));
            versionIds.add(version.id());
        }
        // 未显式分组的媒体产出逐张登记为独立候选，多张时由用户在候选间选择采用
        if (event.objectCandidates().isEmpty()) {
            for (var mediaVersionId : event.mediaVersionIds()) {
                var version =
                        projectService.appendCandidate(
                                new AigcObjectVersionCandidateCommand(
                                        event.projectId(),
                                        event.projectObjectId(),
                                        event.executionRunId(),
                                        event.executionSubmissionId(),
                                        event.executionReservationId(),
                                        event.rootExecutionRunId(),
                                        JsonUtils.toJsonString(
                                                Map.of(
                                                        "kind",
                                                        "MEDIA_VERSION",
                                                        "mediaVersionIds",
                                                        List.of(mediaVersionId))),
                                        null,
                                        List.of(mediaVersionId)));
                versionIds.add(version.id());
            }
        }
        eventPublisher.publishEvent(
                new AigcProjectCandidateRegisteredEvent(
                        event.eventId(),
                        event.executionRunId(),
                        event.projectId(),
                        versionIds,
                        Instant.now()));
        eventPublisher.publishEvent(new CompletionSignal(event.executionRunId()));
        scheduleAutoAdopt(event, versionIds);
    }

    /** 候选登记事务提交后再尝试默认采用：注册在上方事件之后，run 终态回填先于默认采用执行； 默认采用使用独立事务，失败只记日志，不影响候选登记与 run 终态。 */
    private void scheduleAutoAdopt(
            AigcExecutionCandidateProducedEvent event, List<Long> versionIds) {
        if (versionIds.isEmpty()) {
            return;
        }
        var firstVersionId = versionIds.getFirst();
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(
                    new TransactionSynchronization() {
                        @Override
                        public void afterCommit() {
                            autoAdoptFirstCandidate(event, firstVersionId);
                        }
                    });
            return;
        }
        autoAdoptFirstCandidate(event, firstVersionId);
    }

    private void autoAdoptFirstCandidate(
            AigcExecutionCandidateProducedEvent event, Long firstVersionId) {
        try {
            if (!autoAdoptEnabled(event)) {
                return;
            }
            deliveryService.autoAdoptDefault(
                    event.projectId(), event.projectObjectId(), firstVersionId);
        } catch (RuntimeException e) {
            log.warn(
                    "按蓝图策略默认采用候选失败: projectId={}, objectId={}, versionId={}, runId={}",
                    event.projectId(),
                    event.projectObjectId(),
                    firstVersionId,
                    event.executionRunId(),
                    e);
        }
    }

    /** 蓝图槽位对象尚无采用版本，且冻结快照未设 {@code <templateKey>.adopt} 确认门时才默认采用；用户自建对象不自动采用。 */
    private boolean autoAdoptEnabled(AigcExecutionCandidateProducedEvent event) {
        if (event.projectObjectId() == null) {
            return false;
        }
        var object = objectRepository.findById(event.projectObjectId()).orElse(null);
        if (object == null
                || !event.projectId().equals(object.getProjectId())
                || object.getAdoptedVersionId() != null
                || object.getBlueprintTemplateKey() == null
                || object.getBlueprintTemplateKey().isBlank()) {
            return false;
        }
        var project = projectRepository.findById(event.projectId()).orElse(null);
        if (project == null || project.getConfigSnapshotId() == null) {
            return false;
        }
        var policy =
                snapshotRepository
                        .findById(project.getConfigSnapshotId())
                        .filter(snapshot -> event.projectId().equals(snapshot.getProjectId()))
                        .map(snapshot -> snapshot.getSnapshot().processPolicy())
                        .orElse(null);
        return policy != null
                && !policy.confirmationGateKeys()
                        .contains(
                                AigcConfirmationGateKeys.adoptGate(
                                        object.getBlueprintTemplateKey()));
    }
}
