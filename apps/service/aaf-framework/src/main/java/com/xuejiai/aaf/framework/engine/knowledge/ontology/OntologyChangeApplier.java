package com.xuejiai.aaf.framework.engine.knowledge.ontology;

import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

import com.xuejiai.aaf.framework.engine.knowledge.graph.ExtractionContract;
import com.xuejiai.aaf.framework.engine.knowledge.ontology.OntologyStore.EntityTypeRow;
import com.xuejiai.aaf.framework.engine.knowledge.ontology.OntologyStore.RelationTypeDraft;
import com.xuejiai.aaf.framework.engine.knowledge.ontology.OntologyStore.RelationTypeRow;

/**
 * 结构性变更提案的纯函数应用器：在项表当前状态（锁内读取的实体类型与关系类型行）上校验一条变更，产出按顺序执行的项表操作；以及提案的过期判定。
 *
 * <table>
 *   <caption>执行语义</caption>
 *   <tr><th>变更</th><th>实体类型</th><th>关系类型</th></tr>
 *   <tr><td>MERGE</td><td>源 MERGED 并重定向到目标；源名称登记为目标同义词，源同义词改指向目标；源的子类型改挂到目标；约束中的源改为目标</td>
 *       <td>同左；源的反向名称登记为目标的反向同义词</td></tr>
 *   <tr><td>RENAME</td><td>只改名称与定义</td><td>同左，可改反向名称</td></tr>
 *   <tr><td>DELETE</td><td>源 DELETED 并重定向到父类型或 OTHER；子类型改挂到源的父类型；约束中的源改为重定向目标；OTHER 不可删</td>
 *       <td>源 DELETED，事实由回填转为未归类</td></tr>
 *   <tr><td>REPARENT</td><td>改父类型（目标为空表示改为根类型），整棵子树深度随之重算；不成环、不超过 3 层、OTHER 不作父类型</td><td>不适用</td></tr>
 *   <tr><td>CHANGE_CONSTRAINT</td><td>不适用</td><td>替换主客体类型约束、客体种类、对称性与反向名称；载荷中未给出的字段保持原值</td></tr>
 * </table>
 *
 * <p>校验失败抛 {@link IllegalArgumentException}，不产生任何操作。
 */
public final class OntologyChangeApplier {

    public static final String MERGE = "MERGE";
    public static final String RENAME = "RENAME";
    public static final String DELETE = "DELETE";
    public static final String REPARENT = "REPARENT";
    public static final String CHANGE_CONSTRAINT = "CHANGE_CONSTRAINT";

    public static final Set<String> CHANGE_TYPES =
            Set.of(MERGE, RENAME, DELETE, REPARENT, CHANGE_CONSTRAINT);

    private OntologyChangeApplier() {}

    /**
     * 一条待应用的变更。
     *
     * @param targetItemId MERGE 的目标项、REPARENT 的新父类型（为空表示改为根类型）；其余变更必须为空
     * @param payload RENAME 的 {@code name} / {@code definition} / {@code inverseName}；CHANGE_CONSTRAINT 的
     *     {@code subjectTypeCodes} / {@code objectTypeCodes} / {@code allowsEntityObject} / {@code
     *     allowsLiteralObject} / {@code symmetric} / {@code inverseName}
     */
    public record Change(
            String changeType,
            String targetKind,
            UUID sourceItemId,
            UUID targetItemId,
            Map<String, Object> payload) {
        public Change {
            payload =
                    payload == null
                            ? Map.of()
                            : Collections.unmodifiableMap(new HashMap<>(payload));
        }
    }

    /** 项表操作；由提案服务按顺序交给 {@link OntologyStore} 执行。 */
    public sealed interface Operation
            permits RetireEntityType,
                    MoveEntityType,
                    RenameEntityType,
                    RetireRelationType,
                    RenameRelationType,
                    ReplaceConstraints,
                    RepointSynonyms,
                    AddSynonym {}

    public record RetireEntityType(UUID id, String status, UUID redirectToId) implements Operation {}

    public record MoveEntityType(UUID id, UUID parentId, int depth) implements Operation {}

    public record RenameEntityType(UUID id, String displayName, String definition)
            implements Operation {}

    public record RetireRelationType(UUID id, String status, UUID redirectToId)
            implements Operation {}

    public record RenameRelationType(
            UUID id, String displayName, String definition, String inverseDisplayName)
            implements Operation {}

    public record ReplaceConstraints(UUID id, RelationTypeDraft draft) implements Operation {}

    public record RepointSynonyms(String targetKind, UUID fromTargetId, UUID toTargetId)
            implements Operation {}

    public record AddSynonym(
            String targetKind,
            UUID targetId,
            String normalizedText,
            String rawText,
            boolean inverse)
            implements Operation {}

    /** 应用结果：涉及项编码（目标为空时 targetCode 为 null）与有序操作。 */
    public record Plan(String sourceCode, String targetCode, List<Operation> operations) {
        public Plan {
            operations = List.copyOf(operations);
        }
    }

    // ------------------------------------------------------------------ 应用

    public static Plan apply(
            List<EntityTypeRow> entityRows, List<RelationTypeRow> relationRows, Change change) {
        Objects.requireNonNull(change, "change");
        if (!CHANGE_TYPES.contains(change.changeType())) {
            throw invalid("非法的变更类型: " + change.changeType());
        }
        if (change.sourceItemId() == null) {
            throw invalid("缺少涉及项");
        }
        var model = new Model(entityRows, relationRows);
        if (OntologyStore.ENTITY_TYPE.equals(change.targetKind())) {
            return applyEntity(model, change);
        }
        if (OntologyStore.RELATION_TYPE.equals(change.targetKind())) {
            return applyRelation(model, change);
        }
        throw invalid("非法的对象类型: " + change.targetKind());
    }

    private static Plan applyEntity(Model model, Change change) {
        var source = model.activeEntity(change.sourceItemId(), "涉及项");
        return switch (change.changeType()) {
            case MERGE -> mergeEntity(model, source, change);
            case DELETE -> deleteEntity(model, source, change);
            case REPARENT -> reparentEntity(model, source, change);
            case RENAME -> renameEntity(source, change);
            case CHANGE_CONSTRAINT -> throw invalid("实体类型不支持修改约束");
            default -> throw invalid("非法的变更类型: " + change.changeType());
        };
    }

    private static Plan applyRelation(Model model, Change change) {
        var source = model.activeRelation(change.sourceItemId(), "涉及项");
        return switch (change.changeType()) {
            case MERGE -> mergeRelation(model, source, change);
            case DELETE -> {
                requireNoTarget(change);
                yield new Plan(
                        source.code(),
                        null,
                        List.of(
                                new RetireRelationType(
                                        source.id(), OntologyStore.DELETED, null)));
            }
            case RENAME -> renameRelation(source, change);
            case CHANGE_CONSTRAINT -> changeConstraint(model, source, change);
            case REPARENT -> throw invalid("关系类型不支持调整父类型");
            default -> throw invalid("非法的变更类型: " + change.changeType());
        };
    }

    // ------------------------------------------------------------------ 实体类型

    private static Plan mergeEntity(Model model, EntityTypeRow source, Change change) {
        if (change.targetItemId() == null) {
            throw invalid("合并缺少目标项");
        }
        var target = model.activeEntity(change.targetItemId(), "目标项");
        if (target.id().equals(source.id())) {
            throw invalid("不能合并到自身: " + source.code());
        }
        requireUnprotected(source, "受保护类型不能合并");
        var parents = model.activeParents();
        parents.remove(source.code());
        parents.replaceAll(
                (child, parent) -> source.code().equals(parent) ? target.code() : parent);
        var operations = new ArrayList<Operation>(moves(model, parents));
        operations.add(new RetireEntityType(source.id(), OntologyStore.MERGED, target.id()));
        operations.addAll(redirectConstraints(model, source.id(), target.id()));
        operations.add(
                new RepointSynonyms(OntologyStore.ENTITY_TYPE, source.id(), target.id()));
        synonym(
                        OntologyStore.ENTITY_TYPE,
                        target.id(),
                        target.displayName(),
                        null,
                        source.displayName(),
                        false)
                .ifPresent(operations::add);
        return new Plan(source.code(), target.code(), operations);
    }

    private static Plan deleteEntity(Model model, EntityTypeRow source, Change change) {
        requireNoTarget(change);
        requireUnprotected(source, "受保护类型不能删除");
        var parent = source.parentId() == null ? null : model.entityById.get(source.parentId());
        var redirect = parent != null ? parent : model.protectedType();
        var parents = model.activeParents();
        parents.remove(source.code());
        var parentCode = parent == null ? null : parent.code();
        parents.replaceAll(
                (child, current) -> source.code().equals(current) ? parentCode : current);
        var operations = new ArrayList<Operation>(moves(model, parents));
        operations.add(new RetireEntityType(source.id(), OntologyStore.DELETED, redirect.id()));
        operations.addAll(redirectConstraints(model, source.id(), redirect.id()));
        return new Plan(source.code(), null, operations);
    }

    private static Plan reparentEntity(Model model, EntityTypeRow source, Change change) {
        requireUnprotected(source, "受保护类型不能调整父类型");
        var newParent =
                change.targetItemId() == null
                        ? null
                        : model.activeEntity(change.targetItemId(), "新父类型");
        var newParentId = newParent == null ? null : newParent.id();
        if (source.id().equals(newParentId)) {
            throw invalid("不能以自身为父类型: " + source.code());
        }
        if (Objects.equals(source.parentId(), newParentId)) {
            throw invalid("父类型未变化: " + source.code());
        }
        var parents = model.activeParents();
        parents.put(source.code(), newParent == null ? null : newParent.code());
        return new Plan(
                source.code(), newParent == null ? null : newParent.code(), moves(model, parents));
    }

    private static Plan renameEntity(EntityTypeRow source, Change change) {
        requireNoTarget(change);
        var name = text(change.payload(), "name", OntologyRegistrationService.MAX_NAME_LENGTH)
                .orElse(source.displayName());
        var definition =
                text(
                                change.payload(),
                                "definition",
                                OntologyRegistrationService.MAX_DEFINITION_LENGTH)
                        .orElse(source.definition());
        if (name.equals(source.displayName()) && definition.equals(source.definition())) {
            throw invalid("名称与定义均未变化: " + source.code());
        }
        return new Plan(
                source.code(), null, List.of(new RenameEntityType(source.id(), name, definition)));
    }

    /**
     * 按变更后的父类型映射重算层级：校验成环、深度与 OTHER 作父类型，对父类型或深度变化的生效类型产出移动操作。
     *
     * @param parents 变更后生效类型的编码 → 父类型编码（已移除被合并或删除的源）
     */
    private static List<Operation> moves(Model model, Map<String, String> parents) {
        var hierarchy = OntologyHierarchy.of(parents, model.protectedCodes);
        var moves = new ArrayList<MoveEntityType>();
        for (var entry : parents.entrySet()) {
            var row = model.activeEntityByCode.get(entry.getKey());
            var parentId =
                    entry.getValue() == null
                            ? null
                            : model.activeEntityByCode.get(entry.getValue()).id();
            var depth = hierarchy.depth(entry.getKey());
            if (!Objects.equals(row.parentId(), parentId) || row.depth() != depth) {
                moves.add(new MoveEntityType(row.id(), parentId, depth));
            }
        }
        // 父类型先于子类型移动，保证执行顺序与层级一致、结果确定
        moves.sort(
                Comparator.comparingInt(MoveEntityType::depth)
                        .thenComparing(move -> move.id().toString()));
        return List.<Operation>copyOf(moves);
    }

    /** 生效关系类型约束中引用 fromTypeId 的改为 toTypeId，其余设置不变。 */
    private static List<Operation> redirectConstraints(Model model, UUID fromTypeId, UUID toTypeId) {
        var operations = new ArrayList<Operation>();
        for (var row : model.activeRelations()) {
            if (!row.subjectTypeIds().contains(fromTypeId)
                    && !row.objectTypeIds().contains(fromTypeId)) {
                continue;
            }
            operations.add(
                    new ReplaceConstraints(
                            row.id(),
                            new RelationTypeDraft(
                                    row.code(),
                                    row.displayName(),
                                    row.definition(),
                                    row.allowsEntityObject(),
                                    row.allowsLiteralObject(),
                                    row.symmetric(),
                                    row.inverseDisplayName(),
                                    replace(row.subjectTypeIds(), fromTypeId, toTypeId),
                                    replace(row.objectTypeIds(), fromTypeId, toTypeId))));
        }
        return operations;
    }

    private static Set<UUID> replace(Set<UUID> ids, UUID from, UUID to) {
        if (!ids.contains(from)) {
            return ids;
        }
        var replaced = new HashSet<>(ids);
        replaced.remove(from);
        replaced.add(to);
        return replaced;
    }

    // ------------------------------------------------------------------ 关系类型

    private static Plan mergeRelation(Model model, RelationTypeRow source, Change change) {
        if (change.targetItemId() == null) {
            throw invalid("合并缺少目标项");
        }
        var target = model.activeRelation(change.targetItemId(), "目标项");
        if (target.id().equals(source.id())) {
            throw invalid("不能合并到自身: " + source.code());
        }
        var operations = new ArrayList<Operation>();
        operations.add(new RetireRelationType(source.id(), OntologyStore.MERGED, target.id()));
        operations.add(
                new RepointSynonyms(OntologyStore.RELATION_TYPE, source.id(), target.id()));
        synonym(
                        OntologyStore.RELATION_TYPE,
                        target.id(),
                        target.displayName(),
                        target.inverseDisplayName(),
                        source.displayName(),
                        false)
                .ifPresent(operations::add);
        if (source.inverseDisplayName() != null) {
            synonym(
                            OntologyStore.RELATION_TYPE,
                            target.id(),
                            target.displayName(),
                            target.inverseDisplayName(),
                            source.inverseDisplayName(),
                            true)
                    .ifPresent(operations::add);
        }
        return new Plan(source.code(), target.code(), operations);
    }

    private static Plan renameRelation(RelationTypeRow source, Change change) {
        requireNoTarget(change);
        var payload = change.payload();
        var name =
                text(payload, "name", OntologyRegistrationService.MAX_NAME_LENGTH)
                        .orElse(source.displayName());
        var definition =
                text(payload, "definition", OntologyRegistrationService.MAX_DEFINITION_LENGTH)
                        .orElse(source.definition());
        var inverse =
                payload.containsKey("inverseName")
                        ? optionalText(payload, "inverseName")
                        : source.inverseDisplayName();
        if (source.symmetric() && inverse != null) {
            throw invalid("对称关系不能设置反向名称: " + source.code());
        }
        if (name.equals(source.displayName())
                && definition.equals(source.definition())
                && Objects.equals(inverse, source.inverseDisplayName())) {
            throw invalid("名称、定义与反向名称均未变化: " + source.code());
        }
        return new Plan(
                source.code(),
                null,
                List.of(new RenameRelationType(source.id(), name, definition, inverse)));
    }

    private static Plan changeConstraint(Model model, RelationTypeRow source, Change change) {
        requireNoTarget(change);
        var payload = change.payload();
        var subjects =
                payload.containsKey("subjectTypeCodes")
                        ? model.activeTypeIds(codes(payload, "subjectTypeCodes"))
                        : source.subjectTypeIds();
        var objects =
                payload.containsKey("objectTypeCodes")
                        ? model.activeTypeIds(codes(payload, "objectTypeCodes"))
                        : source.objectTypeIds();
        var allowsEntity = bool(payload, "allowsEntityObject", source.allowsEntityObject());
        var allowsLiteral = bool(payload, "allowsLiteralObject", source.allowsLiteralObject());
        var symmetric = bool(payload, "symmetric", source.symmetric());
        var inverse =
                payload.containsKey("inverseName")
                        ? optionalText(payload, "inverseName")
                        : source.inverseDisplayName();
        if (!allowsEntity && !allowsLiteral) {
            throw invalid("关系类型必须允许实体或字面量客体: " + source.code());
        }
        if (!allowsEntity && !objects.isEmpty()) {
            throw invalid("不允许实体客体的关系类型不能限定客体类型: " + source.code());
        }
        if (symmetric && inverse != null) {
            throw invalid("对称关系不能设置反向名称，请同时清空 inverseName: " + source.code());
        }
        if (subjects.equals(source.subjectTypeIds())
                && objects.equals(source.objectTypeIds())
                && allowsEntity == source.allowsEntityObject()
                && allowsLiteral == source.allowsLiteralObject()
                && symmetric == source.symmetric()
                && Objects.equals(inverse, source.inverseDisplayName())) {
            throw invalid("约束未变化: " + source.code());
        }
        return new Plan(
                source.code(),
                null,
                List.of(
                        new ReplaceConstraints(
                                source.id(),
                                new RelationTypeDraft(
                                        source.code(),
                                        source.displayName(),
                                        source.definition(),
                                        allowsEntity,
                                        allowsLiteral,
                                        symmetric,
                                        inverse,
                                        subjects,
                                        objects))));
    }

    // ------------------------------------------------------------------ 过期判定

    /**
     * 提案是否已过期（AC-14）：当前版本号大于基线版本号，且源项、目标项或其当前父类型的 {@code changed_version_no} 大于基线版本号。涉及项已不存在也视为过期。
     * 基线落后但涉及项未变时仍可通过。
     */
    public static boolean isStale(
            int baseVersionNo,
            int currentVersionNo,
            List<EntityTypeRow> entityRows,
            List<RelationTypeRow> relationRows,
            Change change) {
        if (currentVersionNo <= baseVersionNo) {
            return false;
        }
        var changed = new ArrayList<Integer>();
        var ids = new ArrayList<UUID>();
        ids.add(change.sourceItemId());
        if (change.targetItemId() != null) {
            ids.add(change.targetItemId());
        }
        if (OntologyStore.ENTITY_TYPE.equals(change.targetKind())) {
            var byId = new HashMap<UUID, EntityTypeRow>();
            entityRows.forEach(row -> byId.put(row.id(), row));
            for (var id : ids) {
                var row = byId.get(id);
                if (row == null) {
                    return true;
                }
                changed.add(row.changedVersionNo());
                var parent = row.parentId() == null ? null : byId.get(row.parentId());
                if (parent != null) {
                    changed.add(parent.changedVersionNo());
                }
            }
        } else {
            var byId = new HashMap<UUID, RelationTypeRow>();
            relationRows.forEach(row -> byId.put(row.id(), row));
            for (var id : ids) {
                var row = byId.get(id);
                if (row == null) {
                    return true;
                }
                changed.add(row.changedVersionNo());
            }
        }
        return changedAfter(changed, baseVersionNo);
    }

    private static boolean changedAfter(Collection<Integer> versionNos, int baseVersionNo) {
        return versionNos.stream().anyMatch(versionNo -> versionNo > baseVersionNo);
    }

    // ------------------------------------------------------------------ 工具

    /** 被合并项的写法登记为目标的同义词；与目标自身名称（及反向名称）相同时不登记。 */
    private static Optional<Operation> synonym(
            String kind,
            UUID targetId,
            String targetName,
            String targetInverseName,
            String raw,
            boolean inverse) {
        var normalized = ExtractionContract.normalizeCandidateName(raw);
        if (normalized == null || normalized.isEmpty()) {
            return Optional.empty();
        }
        var own = inverse ? targetInverseName : targetName;
        if (own != null && normalized.equals(ExtractionContract.normalizeCandidateName(own))) {
            return Optional.empty();
        }
        return Optional.of(new AddSynonym(kind, targetId, normalized, raw.strip(), inverse));
    }

    private static void requireNoTarget(Change change) {
        if (change.targetItemId() != null) {
            throw invalid(change.changeType() + " 不需要目标项");
        }
    }

    private static void requireUnprotected(EntityTypeRow row, String message) {
        if (row.protectedType()) {
            throw invalid(message + ": " + row.code());
        }
    }

    /** 载荷中给出的非空文本；未给出返回 empty，给出但为空或超长即非法。 */
    private static Optional<String> text(Map<String, Object> payload, String key, int maxLength) {
        if (!payload.containsKey(key)) {
            return Optional.empty();
        }
        var value = optionalText(payload, key);
        if (value == null) {
            throw invalid(key + " 不能为空");
        }
        if (value.codePointCount(0, value.length()) > maxLength) {
            throw invalid(key + " 超过 " + maxLength + " 字");
        }
        return Optional.of(value);
    }

    /** 可清空的文本（反向名称）：null 或空白返回 null，长度不超过名称上限。 */
    private static String optionalText(Map<String, Object> payload, String key) {
        var value = payload.get(key);
        if (value == null) {
            return null;
        }
        if (!(value instanceof String text)) {
            throw invalid(key + " 必须是文本");
        }
        var stripped = text.strip();
        if (stripped.isEmpty()) {
            return null;
        }
        if (stripped.codePointCount(0, stripped.length())
                > OntologyRegistrationService.MAX_DEFINITION_LENGTH) {
            throw invalid(key + " 过长");
        }
        if ("inverseName".equals(key)
                && stripped.codePointCount(0, stripped.length())
                        > OntologyRegistrationService.MAX_NAME_LENGTH) {
            throw invalid("inverseName 超过 " + OntologyRegistrationService.MAX_NAME_LENGTH + " 字");
        }
        return stripped;
    }

    private static boolean bool(Map<String, Object> payload, String key, boolean current) {
        if (!payload.containsKey(key)) {
            return current;
        }
        if (!(payload.get(key) instanceof Boolean value)) {
            throw invalid(key + " 必须是布尔值");
        }
        return value;
    }

    private static Set<String> codes(Map<String, Object> payload, String key) {
        var value = payload.get(key);
        if (value == null) {
            return Set.of();
        }
        if (!(value instanceof Collection<?> items)) {
            throw invalid(key + " 必须是编码数组");
        }
        var codes = new HashSet<String>();
        for (var item : items) {
            if (!(item instanceof String code) || code.isBlank()) {
                throw invalid(key + " 含非法编码");
            }
            codes.add(code.strip());
        }
        return codes;
    }

    private static IllegalArgumentException invalid(String message) {
        return new IllegalArgumentException(message);
    }

    /** 锁内项表状态的索引。 */
    private static final class Model {
        private final Map<UUID, EntityTypeRow> entityById = new HashMap<>();
        private final Map<String, EntityTypeRow> activeEntityByCode = new HashMap<>();
        private final Map<UUID, RelationTypeRow> relationById = new HashMap<>();
        private final Set<String> protectedCodes = new HashSet<>();

        private Model(List<EntityTypeRow> entityRows, List<RelationTypeRow> relationRows) {
            for (var row : entityRows) {
                entityById.put(row.id(), row);
                if (OntologyStore.ACTIVE.equals(row.status())) {
                    activeEntityByCode.put(row.code(), row);
                    if (row.protectedType()) {
                        protectedCodes.add(row.code());
                    }
                }
            }
            relationRows.forEach(row -> relationById.put(row.id(), row));
        }

        private EntityTypeRow activeEntity(UUID id, String role) {
            var row = entityById.get(id);
            if (row == null) {
                throw invalid(role + "实体类型不存在: " + id);
            }
            if (!OntologyStore.ACTIVE.equals(row.status())) {
                throw invalid(role + "实体类型未生效: " + row.code() + "（" + row.status() + "）");
            }
            return row;
        }

        private RelationTypeRow activeRelation(UUID id, String role) {
            var row = relationById.get(id);
            if (row == null) {
                throw invalid(role + "关系类型不存在: " + id);
            }
            if (!OntologyStore.ACTIVE.equals(row.status())) {
                throw invalid(role + "关系类型未生效: " + row.code() + "（" + row.status() + "）");
            }
            return row;
        }

        private List<RelationTypeRow> activeRelations() {
            return relationById.values().stream()
                    .filter(row -> OntologyStore.ACTIVE.equals(row.status()))
                    .sorted(Comparator.comparing(RelationTypeRow::code))
                    .toList();
        }

        /** 生效类型的编码 → 父类型编码（可变副本）。 */
        private Map<String, String> activeParents() {
            var parents = new HashMap<String, String>();
            for (var row : activeEntityByCode.values()) {
                var parent = row.parentId() == null ? null : entityById.get(row.parentId());
                parents.put(row.code(), parent == null ? null : parent.code());
            }
            return parents;
        }

        /** 删除无父类型的实体类型时的重定向目标（OTHER）。 */
        private EntityTypeRow protectedType() {
            var other = activeEntityByCode.get("OTHER");
            if (other != null && other.protectedType()) {
                return other;
            }
            return activeEntityByCode.values().stream()
                    .filter(EntityTypeRow::protectedType)
                    .min(Comparator.comparing(EntityTypeRow::code))
                    .orElseThrow(() -> new IllegalStateException("知识库缺少受保护的 OTHER 类型"));
        }

        private Set<UUID> activeTypeIds(Set<String> codes) {
            var ids = new HashSet<UUID>();
            for (var code : codes) {
                var row = activeEntityByCode.get(code);
                if (row == null) {
                    throw invalid("约束引用的实体类型未生效: " + code);
                }
                ids.add(row.id());
            }
            return ids;
        }
    }
}
