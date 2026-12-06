package com.xuejiai.aaf.module.ai.aigc.project.api;

import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Set;

public interface AigcProjectApi {

    AigcProjectMaterializeView materialize(AigcProjectMaterializeCommand command);

    AigcProjectView requireProject(Long projectId);

    AigcProjectConversationContext conversationContext(Long projectId);

    AigcProjectView lockForCreativeMutation(Long projectId, Long userId);

    AigcProjectView lockForCreativeMutation(
            Long projectId, Long userId, Integer expectedProjectVersion);

    AigcProjectView lockForWorkMutation(
            Long projectId, Long userId, Integer expectedProjectVersion);

    AigcProjectExecutionReservationView requireBoundExecution(
            Long reservationId, Long executionSubmissionId, Long rootExecutionRunId);

    void markCoverExecutionStarted(Long projectId, Long executionRunId);

    void markCoverGenerationFailed(Long projectId);

    void markCoverExecutionTerminal(
            Long projectId, Long executionRunId, AigcProjectCoverStatus status);

    Set<Long> findLinkedDocumentIds(Long ownerId, Long orgId, Long workspaceId, Long projectId);

    List<DocumentProjectReference> findDocumentProjects(
            Long ownerId, Long orgId, Long workspaceId, Collection<Long> documentIds);

    void lockForGeneratedResource(Long projectId, Long userId);

    void lockForCoverMutation(Long projectId, Long userId);

    boolean applyGeneratedCover(
            Long projectId,
            Long mediaVersionId,
            Long expectedCoverMediaVersionId,
            Long executionRunId);

    AigcProjectGraphView getGraph(Long projectId);

    /** 读取冻结快照中该对象所属模板上指定动作的默认输入参数；未声明时返回空。 */
    Map<String, Object> actionInputPreset(Long projectId, Long objectId, String actionKey);

    /** 冻结快照中声明的动作 → 其目标槽位的对象类型，按快照动作顺序；平台级动作（如项目封面）不在其中。 */
    Map<String, List<String>> declaredActionObjectTypes(Long projectId);

    /** 以 derives 关系派生出该对象的上游文档对象中，已采用版本的正文；上游未采用时不返回。 */
    List<String> adoptedSourceDocumentContents(Long projectId, Long objectId);

    AigcProjectObjectView appendObject(AigcProjectObjectCommand command);

    AigcProjectObjectView moveObject(AigcProjectObjectMoveCommand command);

    List<AigcObjectReadiness> readiness(Long projectId, AigcGenerationScope scope);

    AigcProjectProgressSnapshot progress(Long projectId);

    AigcObjectVersionView recordTextCandidate(AigcTextCandidateCommand command);

    AigcObjectVersionView recordDocumentCandidate(AigcDocumentCandidateCommand command);

    AigcProjectExecutionReservationView reserveExecution(
            AigcProjectExecutionReservationCommand command);

    AigcProjectExecutionReservationView bindExecution(
            AigcProjectExecutionReservationBindCommand command);

    AigcProjectExecutionReservationView releaseExecution(
            AigcProjectExecutionReservationReleaseCommand command);

    AigcProjectObjectView updateObjectContract(AigcProjectObjectContractCommand command);

    AigcProjectObjectView removeObject(AigcProjectObjectRemoveCommand command);

    AigcProjectMediaRefView attachMedia(AigcProjectMediaRefCommand command);

    void detachMedia(Long projectId, Long projectMediaRefId, Integer expectedProjectVersion);

    AigcObjectVersionView appendCandidate(AigcObjectVersionCandidateCommand command);

    AigcObjectVersionView requireObjectVersion(Long projectId, Long objectId, Long objectVersionId);

    AigcProjectMediaRefView requireAdoptedMediaVersion(
            Long projectId, Long objectId, Long mediaVersionId);

    AigcObjectVersionComparisonView compareObjectVersions(
            Long projectId, Long objectId, Long leftObjectVersionId, Long rightObjectVersionId);

    AigcObjectVersionView adoptVersion(AigcObjectVersionAdoptCommand command);

    AigcObjectVersionView rejectVersion(AigcObjectVersionRejectCommand command);

    AigcDeliverableSetCompletionView evaluateDeliverableSet(
            AigcDeliverableSetEvaluateCommand command);

    AigcObjectVersionView freezeDeliverableSetManifest(
            AigcDeliverableSetManifestFreezeCommand command);

    AigcReviewView submitReview(AigcReviewSubmitCommand command);

    AigcReviewView approveReview(AigcReviewDecisionCommand command);

    AigcReviewView returnReview(AigcReviewDecisionCommand command);

    List<AigcReviewView> reviews(Long projectId);

    /** 当前清单可收录：需审核时要求已批准 Review，免审时只校验清单为当前且证据未变化。 */
    AigcDeliverableManifestView requireDeliverableManifest(
            Long projectId, Long deliverableSetObjectId, Long manifestObjectVersionId);

    AigcCompletionEvaluationView completionEvidence(Long projectId);

    AigcProjectView complete(AigcProjectLifecycleCommand command);

    AigcProjectView archive(AigcProjectLifecycleCommand command);

    /** 切换项目协作模式；只影响尚未提交的新动作，不修改活跃 Task 与已提交 Run。 */
    AigcProjectView switchGenerationMode(AigcProjectGenerationModeCommand command);

    record DocumentProjectReference(Long documentId, Long projectId, String projectName) {}
}
