package com.xuejiai.aaf.module.knowledge;

import static com.xuejiai.aaf.common.exception.ExceptionUtil.exception;

import java.util.List;
import java.util.Set;

import org.springframework.data.domain.Sort;

import com.xuejiai.aaf.common.exception.GlobalErrorCode;
import com.xuejiai.aaf.common.model.BaseEntity;
import com.xuejiai.aaf.framework.crud.definition.CrudCapabilityDefinition;
import com.xuejiai.aaf.framework.crud.definition.CrudMutationDefinition;
import com.xuejiai.aaf.framework.crud.definition.CrudOperation;
import com.xuejiai.aaf.framework.crud.definition.CrudQueryDefinition;
import com.xuejiai.aaf.framework.crud.definition.CrudResourceDefinition;
import com.xuejiai.aaf.framework.crud.definition.CrudResourceDescriptor;
import com.xuejiai.aaf.framework.crud.definition.CrudResourceExposure;
import com.xuejiai.aaf.framework.crud.definition.CrudResourceTypeContract;
import com.xuejiai.aaf.framework.crud.definition.CrudViewDefinition;
import com.xuejiai.aaf.framework.crud.definition.PersonalScope;
import com.xuejiai.aaf.framework.crud.definition.ResourceKey;
import com.xuejiai.aaf.framework.crud.definition.TenantScope;
import com.xuejiai.aaf.framework.crud.filter.CrudFilterField;
import com.xuejiai.aaf.framework.crud.filter.CrudFilterOperator;
import com.xuejiai.aaf.framework.crud.filter.CrudFilterSchema;
import com.xuejiai.aaf.module.knowledge.controller.KnowledgeEntityRowController;
import com.xuejiai.aaf.module.knowledge.controller.KnowledgeEntityTypeController;
import com.xuejiai.aaf.module.knowledge.controller.KnowledgeFactRowController;
import com.xuejiai.aaf.module.knowledge.controller.KnowledgeOntologyBackfillController;
import com.xuejiai.aaf.module.knowledge.controller.KnowledgeOntologyCandidateController;
import com.xuejiai.aaf.module.knowledge.controller.KnowledgeOntologyProposalController;
import com.xuejiai.aaf.module.knowledge.controller.KnowledgeOntologyVersionController;
import com.xuejiai.aaf.module.knowledge.controller.KnowledgeRelationTypeController;
import com.xuejiai.aaf.module.knowledge.domain.KnowledgeEntityRow;
import com.xuejiai.aaf.module.knowledge.domain.KnowledgeEntityType;
import com.xuejiai.aaf.module.knowledge.domain.KnowledgeFactRow;
import com.xuejiai.aaf.module.knowledge.domain.KnowledgeOntologyBackfill;
import com.xuejiai.aaf.module.knowledge.domain.KnowledgeOntologyCandidate;
import com.xuejiai.aaf.module.knowledge.domain.KnowledgeOntologyProposal;
import com.xuejiai.aaf.module.knowledge.domain.KnowledgeOntologyVersion;
import com.xuejiai.aaf.module.knowledge.domain.KnowledgeRelationType;

/**
 * 知识库本体后台的 CRUD 资源定义（AAF-122 #12215；实体、事实只读列表为后续增量）。
 *
 * <ul>
 *   <li>权限命名空间复用 {@code system:knowledge-base}，不新增权限码；读取与选择器由 Service 固定走 ADMIN_MAINTENANCE。
 *   <li>租户范围与知识库一致（{@link TenantScope#ORG_SHARED_WORKSPACE_OPTIONAL}），org_id / workspace_id
 *       由所属知识库填充（实体、事实经只读视图取自知识库）。
 *   <li>只暴露 HTTP 与 EntityDef，不作为跨资源引用目标，避免绕过维护模式读取；实体类型、关系类型开放选择器，仅供后台关系筛选。
 *   <li>提案可创建、可保存审核意见；其余资源只读，状态变更走动作端点。
 * </ul>
 */
public final class KnowledgeOntologyResources {

    public static final String PERMISSION_NAMESPACE = "system:knowledge-base";

    private static final List<CrudOperation> READ_ONLY =
            List.of(CrudOperation.PAGE, CrudOperation.QUERY, CrudOperation.GET, CrudOperation.META);

    /** 只读且提供选择器：作为后台关系筛选的目标，选择器同样只走维护模式。 */
    private static final List<CrudOperation> READ_ONLY_WITH_OPTIONS =
            List.of(
                    CrudOperation.PAGE,
                    CrudOperation.QUERY,
                    CrudOperation.GET,
                    CrudOperation.OPTIONS,
                    CrudOperation.META);

    private static final List<CrudOperation> PROPOSAL_OPERATIONS =
            List.of(
                    CrudOperation.PAGE,
                    CrudOperation.QUERY,
                    CrudOperation.GET,
                    CrudOperation.META,
                    CrudOperation.CREATE,
                    CrudOperation.UPDATE);

    public static final CrudResourceDefinition<KnowledgeOntologyVersion> VERSION =
            define(
                    "knowledge.knowledge-ontology-version",
                    "本体版本",
                    "/api/knowledge/ontology-versions",
                    CrudResourceTypeContract.fromCrudController(
                            KnowledgeOntologyVersionController.class,
                            KnowledgeOntologyVersion.class),
                    READ_ONLY,
                    Set.of(
                            "id",
                            "knowledgeBaseId",
                            "versionNo",
                            "status",
                            "triggerType",
                            "snapshotDigest",
                            "createTime",
                            "supersededAt",
                            "knowledgeBase"),
                    Set.of("id", "versionNo", "status", "createTime"));

    public static final CrudResourceDefinition<KnowledgeEntityType> ENTITY_TYPE =
            define(
                    "knowledge.knowledge-entity-type",
                    "实体类型",
                    "/api/knowledge/entity-types",
                    CrudResourceTypeContract.fromCrudController(
                            KnowledgeEntityTypeController.class, KnowledgeEntityType.class),
                    READ_ONLY_WITH_OPTIONS,
                    Set.of(
                            "id",
                            "knowledgeBaseId",
                            "code",
                            "displayName",
                            "parentCode",
                            "depth",
                            "source",
                            "status",
                            "redirectToCode",
                            "changedVersionNo",
                            "knowledgeBase"),
                    Set.of("id", "code", "status", "changedVersionNo"));

    public static final CrudResourceDefinition<KnowledgeRelationType> RELATION_TYPE =
            define(
                    "knowledge.knowledge-relation-type",
                    "关系类型",
                    "/api/knowledge/relation-types",
                    CrudResourceTypeContract.fromCrudController(
                            KnowledgeRelationTypeController.class, KnowledgeRelationType.class),
                    READ_ONLY_WITH_OPTIONS,
                    Set.of(
                            "id",
                            "knowledgeBaseId",
                            "code",
                            "displayName",
                            "subjectTypeCodes",
                            "objectTypeCodes",
                            "symmetric",
                            "source",
                            "status",
                            "redirectToCode",
                            "changedVersionNo",
                            "knowledgeBase"),
                    Set.of("id", "code", "status", "changedVersionNo"));

    public static final CrudResourceDefinition<KnowledgeOntologyCandidate> CANDIDATE =
            define(
                    "knowledge.knowledge-ontology-candidate",
                    "本体候选",
                    "/api/knowledge/ontology-candidates",
                    CrudResourceTypeContract.fromCrudController(
                            KnowledgeOntologyCandidateController.class,
                            KnowledgeOntologyCandidate.class),
                    READ_ONLY,
                    Set.of(
                            "id",
                            "knowledgeBaseId",
                            "kind",
                            "displayName",
                            "codeSuggestion",
                            "status",
                            "targetCode",
                            "suspectTargetCode",
                            "blockedReason",
                            "occurrenceCount",
                            "documentCount",
                            "updateTime",
                            "knowledgeBase"),
                    Set.of("id", "status", "kind", "updateTime"));

    public static final CrudResourceDefinition<KnowledgeOntologyProposal> PROPOSAL =
            define(
                    "knowledge.knowledge-ontology-proposal",
                    "本体变更提案",
                    "/api/knowledge/ontology-proposals",
                    CrudResourceTypeContract.fromCrudController(
                            KnowledgeOntologyProposalController.class,
                            KnowledgeOntologyProposal.class),
                    PROPOSAL_OPERATIONS,
                    Set.of(
                            "id",
                            "knowledgeBaseId",
                            "changeType",
                            "targetKind",
                            "sourceCode",
                            "targetCode",
                            "status",
                            "origin",
                            "baseVersionNo",
                            "reviewComment",
                            "createTime",
                            "knowledgeBase"),
                    Set.of("id", "status", "changeType", "baseVersionNo"));

    public static final CrudResourceDefinition<KnowledgeOntologyBackfill> BACKFILL =
            define(
                    "knowledge.knowledge-ontology-backfill",
                    "本体回填",
                    "/api/knowledge/ontology-backfills",
                    CrudResourceTypeContract.fromCrudController(
                            KnowledgeOntologyBackfillController.class,
                            KnowledgeOntologyBackfill.class),
                    READ_ONLY,
                    Set.of(
                            "id",
                            "knowledgeBaseId",
                            "targetVersionNo",
                            "triggerKey",
                            "status",
                            "attempt",
                            "errorMessage",
                            "startedAt",
                            "finishedAt",
                            "createTime",
                            "knowledgeBase"),
                    Set.of("id", "status", "attempt", "finishedAt"));

    public static final CrudResourceDefinition<KnowledgeEntityRow> ENTITY =
            define(
                    "knowledge.knowledge-entity",
                    "实体",
                    "/api/knowledge/entities",
                    CrudResourceTypeContract.fromCrudController(
                            KnowledgeEntityRowController.class, KnowledgeEntityRow.class),
                    READ_ONLY_WITH_OPTIONS,
                    CrudFilterSchema.of(
                            idFilter("knowledgeBaseId"),
                            idFilter("entityTypeId"),
                            CrudFilterField.text("canonicalName"),
                            CrudFilterField.enumValues(
                                    "reviewStatus", Set.of("RESOLVED", "REVIEW"))),
                    Set.of(
                            "id",
                            "knowledgeBaseId",
                            "canonicalName",
                            "entityTypeId",
                            "entityTypeCode",
                            "entityTypeName",
                            "reviewStatus",
                            "updateTime",
                            "knowledgeBase"),
                    Set.of("id", "canonicalName", "updateTime"));

    public static final CrudResourceDefinition<KnowledgeFactRow> FACT =
            define(
                    "knowledge.knowledge-fact",
                    "事实",
                    "/api/knowledge/facts",
                    CrudResourceTypeContract.fromCrudController(
                            KnowledgeFactRowController.class, KnowledgeFactRow.class),
                    READ_ONLY_WITH_OPTIONS,
                    CrudFilterSchema.of(
                            idFilter("knowledgeBaseId"),
                            idFilter("subjectTypeId"),
                            idFilter("relationTypeId"),
                            CrudFilterField.enumValues(
                                    "classification", Set.of("CLASSIFIED", "UNCLASSIFIED")),
                            CrudFilterField.enumValues("objectKind", Set.of("ENTITY", "LITERAL")),
                            CrudFilterField.text("predicateText"),
                            booleanFilter("isCurrent")),
                    Set.of(
                            "id",
                            "knowledgeBaseId",
                            "subjectName",
                            "subjectTypeId",
                            "subjectTypeName",
                            "relationTypeId",
                            "relationName",
                            "predicateText",
                            "classification",
                            "objectKind",
                            "objectDisplay",
                            "objectTypeName",
                            "confidence",
                            "isCurrent",
                            "createTime",
                            "knowledgeBase"),
                    Set.of("id", "confidence", "createTime"));

    private KnowledgeOntologyResources() {}

    private static <E extends BaseEntity> CrudResourceDefinition<E> define(
            String key,
            String label,
            String apiPath,
            CrudResourceTypeContract<E> types,
            List<CrudOperation> operations,
            Set<String> listFields,
            Set<String> sortableFields) {
        return define(
                key,
                label,
                apiPath,
                types,
                operations,
                CrudFilterSchema.auto(),
                listFields,
                sortableFields);
    }

    private static <E extends BaseEntity> CrudResourceDefinition<E> define(
            String key,
            String label,
            String apiPath,
            CrudResourceTypeContract<E> types,
            List<CrudOperation> operations,
            CrudFilterSchema<E> filterSchema,
            Set<String> listFields,
            Set<String> sortableFields) {
        return new CrudResourceDefinition<>(
                ResourceKey.of(key),
                types,
                new CrudResourceDescriptor(label, apiPath, PERMISSION_NAMESPACE),
                new CrudCapabilityDefinition(operations),
                new CrudQueryDefinition<>(filterSchema, sortableFields, Sort.by("id").descending()),
                CrudMutationDefinition.forTypes(types),
                CrudViewDefinition.forTypes(types).withFieldSet("list", listFields),
                List.of(),
                TenantScope.ORG_SHARED_WORKSPACE_OPTIONAL,
                PersonalScope.none(),
                Set.of(CrudResourceExposure.HTTP, CrudResourceExposure.ENTITY_DEF),
                CrudResourceDefinition.CURRENT_SCHEMA_VERSION);
    }

    /** ID 等值筛选：供后台关系筛选（知识库、实体类型、关系类型）。 */
    private static <E> CrudFilterField<E> idFilter(String name) {
        return new CrudFilterField<>(
                name,
                (builder, filter, context) -> {
                    if (filter.operator() != CrudFilterOperator.EQ || filter.values().size() != 1) {
                        throw exception(GlobalErrorCode.BAD_REQUEST);
                    }
                    try {
                        builder.eqIfPresent(name, Long.valueOf(filter.values().getFirst().trim()));
                    } catch (NumberFormatException e) {
                        throw exception(GlobalErrorCode.BAD_REQUEST);
                    }
                },
                List.of(CrudFilterOperator.EQ),
                List.of());
    }

    /** 布尔等值筛选：值只接受 true / false（如事实是否当前有效）。 */
    private static <E> CrudFilterField<E> booleanFilter(String name) {
        return new CrudFilterField<>(
                name,
                (builder, filter, context) -> {
                    if (filter.operator() != CrudFilterOperator.EQ || filter.values().size() != 1) {
                        throw exception(GlobalErrorCode.BAD_REQUEST);
                    }
                    var value = filter.values().getFirst().trim();
                    if (!"true".equals(value) && !"false".equals(value)) {
                        throw exception(GlobalErrorCode.BAD_REQUEST);
                    }
                    builder.eqIfPresent(name, Boolean.valueOf(value));
                },
                List.of(CrudFilterOperator.EQ),
                List.of());
    }
}
