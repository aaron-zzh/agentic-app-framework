package com.xuejiai.aaf.framework.engine.knowledge.ontology;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.xuejiai.aaf.common.util.JsonUtils;
import com.xuejiai.aaf.framework.engine.knowledge.graph.ExtractionContract;
import com.xuejiai.aaf.framework.engine.knowledge.ontology.OntologyFragment.EntityTypeDecl;
import com.xuejiai.aaf.framework.engine.knowledge.ontology.OntologyFragment.RelationTypeDecl;
import com.xuejiai.aaf.framework.engine.knowledge.ontology.OntologyStore.EntityTypeRow;
import com.xuejiai.aaf.framework.engine.knowledge.ontology.OntologyStore.OntologyLock;
import com.xuejiai.aaf.framework.engine.knowledge.ontology.OntologyStore.RelationTypeDraft;
import com.xuejiai.aaf.framework.engine.knowledge.ontology.OntologyStore.RelationTypeRow;
import com.xuejiai.aaf.framework.engine.meta.runtime.NonRetryableTaskException;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;

/**
 * 系统本体片段登记：在一个事务内锁本体行，按编码判定片段中的每一项。
 *
 * <ul>
 *   <li>编码不存在：登记为 {@code source = SYSTEM} 的生效项（关系类型写入片段声明的约束）。
 *   <li>同编码 ACTIVE：复用，不改名称、定义、父类型与约束；关系类型要求主客体类型集合、客体种类与对称性全部一致，否则冲突失败。
 *   <li>同编码 MERGED / DELETED：失败，由管理员处理。
 * </ul>
 *
 * <p>全部校验（片段自检、逐项判定、容量）先于任何写入，失败时不部分登记。新登记项会把同 kind 且规范化名称或编码建议相同的 OBSERVING 候选置为
 * MAPPED，只按编码命中时登记候选写法为同义词。有新项时生成一个 {@code SYSTEM_REGISTERED} 版本，全部复用时不生成。不投递 EVOLVE 与回填，不调用向量模型。
 * 失败一律抛 {@link NonRetryableTaskException}。
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class OntologyRegistrationService implements OntologyRegistrationPort {

    static final int MAX_NAME_LENGTH = 32;
    static final int MAX_DEFINITION_LENGTH = 120;
    static final int MAX_SOURCE_LENGTH = 64;

    private static final String SYSTEM = "SYSTEM";
    private static final String OBSERVING = "OBSERVING";

    private final OntologyStore store;
    private final OntologyProperties properties;

    @Override
    @Transactional
    public OntologyRegistrationResult ensure(Long knowledgeBaseId, OntologyFragment fragment) {
        Objects.requireNonNull(knowledgeBaseId, "knowledgeBaseId");
        var lock = store.lock(knowledgeBaseId);
        validateShape(fragment);
        var entityRows = store.findEntityTypes(knowledgeBaseId);
        var relationRows = store.findRelationTypes(knowledgeBaseId);
        var plan = plan(fragment, entityRows, relationRows);
        checkCapacity(plan, entityRows, relationRows);
        if (plan.newEntities().isEmpty() && plan.newRelations().isEmpty()) {
            log.debug(
                    "[OntologyRegistration] 片段已全部登记: knowledgeBaseId={}, source={}",
                    knowledgeBaseId,
                    fragment.source());
            return new OntologyRegistrationResult(
                    lock.currentVersionId(), lock.currentVersionNo(), false, List.of());
        }

        var registered = new ArrayList<Registered>();
        var entityIds = new HashMap<String, UUID>(plan.activeEntityIds());
        var entityDepths = new HashMap<String, Integer>(plan.activeEntityDepths());
        for (var decl : plan.newEntities()) {
            var parentId = decl.parentCode() == null ? null : entityIds.get(decl.parentCode());
            var depth = decl.parentCode() == null ? 1 : entityDepths.get(decl.parentCode()) + 1;
            var id =
                    store.insertEntityType(
                            lock,
                            decl.code(),
                            decl.name().strip(),
                            decl.definition().strip(),
                            parentId,
                            depth,
                            SYSTEM);
            entityIds.put(decl.code(), id);
            entityDepths.put(decl.code(), depth);
            registered.add(new Registered(OntologyStore.ENTITY_TYPE, decl.code(), decl.name(), id));
        }
        for (var decl : plan.newRelations()) {
            var id =
                    store.insertRelationType(
                            lock,
                            new RelationTypeDraft(
                                    decl.code(),
                                    decl.name().strip(),
                                    decl.definition().strip(),
                                    decl.allowsEntityObject(),
                                    decl.allowsLiteralObject(),
                                    decl.symmetric(),
                                    blankToNull(decl.inverseName()),
                                    ids(decl.subjectTypeCodes(), entityIds),
                                    ids(decl.objectTypeCodes(), entityIds)),
                            SYSTEM);
            registered.add(
                    new Registered(OntologyStore.RELATION_TYPE, decl.code(), decl.name(), id));
        }
        var mapped = mapCandidates(knowledgeBaseId, registered);
        var snapshot =
                store.createVersion(
                        lock, "SYSTEM_REGISTERED", null, changeSummary(fragment, registered));
        var codes = registered.stream().map(Registered::code).toList();
        log.info(
                "[OntologyRegistration] 片段登记: knowledgeBaseId={}, source={}, versionNo={}, registered={}, mappedCandidates={}",
                knowledgeBaseId,
                fragment.source(),
                snapshot.versionNo(),
                codes,
                mapped);
        return new OntologyRegistrationResult(
                snapshot.versionId(), snapshot.versionNo(), true, codes);
    }

    // ------------------------------------------------------------------ 片段自检

    /** 只依赖片段本身的校验：编码格式、名称与定义长度、片段内编码唯一、关系客体设置自洽。 */
    static void validateShape(OntologyFragment fragment) {
        if (fragment == null) {
            throw invalid("片段不能为空");
        }
        var source = strip(fragment.source());
        if (source.isEmpty() || source.length() > MAX_SOURCE_LENGTH) {
            throw invalid("source 为空或超过 " + MAX_SOURCE_LENGTH + " 字符");
        }
        if (fragment.entityTypes().isEmpty() && fragment.relationTypes().isEmpty()) {
            throw invalid("片段没有声明任何项");
        }
        var entityCodes = new HashSet<String>();
        for (var decl : fragment.entityTypes()) {
            if (decl == null) {
                throw invalid("实体类型声明不能为空");
            }
            validateItem(decl.code(), decl.name(), decl.definition());
            if (!entityCodes.add(decl.code())) {
                throw invalid("实体类型编码在片段内重复: " + decl.code());
            }
            if (decl.parentCode() != null && decl.parentCode().equals(decl.code())) {
                throw invalid("实体类型不能以自身为父类型: " + decl.code());
            }
        }
        var relationCodes = new HashSet<String>();
        for (var decl : fragment.relationTypes()) {
            if (decl == null) {
                throw invalid("关系类型声明不能为空");
            }
            validateItem(decl.code(), decl.name(), decl.definition());
            if (!relationCodes.add(decl.code())) {
                throw invalid("关系类型编码在片段内重复: " + decl.code());
            }
            if (!decl.allowsEntityObject() && !decl.allowsLiteralObject()) {
                throw invalid("关系类型必须允许实体或字面量客体: " + decl.code());
            }
            if (!decl.allowsEntityObject() && !decl.objectTypeCodes().isEmpty()) {
                throw invalid("不允许实体客体的关系类型不能声明客体类型: " + decl.code());
            }
            var inverse = blankToNull(decl.inverseName());
            if (decl.symmetric() && inverse != null) {
                throw invalid("对称关系不能声明反向名称: " + decl.code());
            }
            if (inverse != null && codePoints(inverse) > MAX_NAME_LENGTH) {
                throw invalid("反向名称超过 " + MAX_NAME_LENGTH + " 字: " + decl.code());
            }
        }
    }

    private static void validateItem(String code, String name, String definition) {
        if (code == null || !ExtractionContract.CODE_PATTERN.matcher(code).matches()) {
            throw invalid("编码格式非法: " + code);
        }
        var trimmedName = strip(name);
        if (trimmedName.isEmpty() || codePoints(trimmedName) > MAX_NAME_LENGTH) {
            throw invalid("名称为空或超过 " + MAX_NAME_LENGTH + " 字: " + code);
        }
        var trimmedDefinition = strip(definition);
        if (trimmedDefinition.isEmpty() || codePoints(trimmedDefinition) > MAX_DEFINITION_LENGTH) {
            throw invalid("定义为空或超过 " + MAX_DEFINITION_LENGTH + " 字: " + code);
        }
    }

    // ------------------------------------------------------------------ 逐项判定

    /**
     * 按编码判定每一项并解析层级：新实体类型按父类型先于子类型排序，父类型必须是生效项或片段内的新项，受保护类型不能作父类型，深度不超过
     * {@link OntologyHierarchy#MAX_DEPTH}；约束引用的类型必须已生效或在片段中声明。
     */
    static Plan plan(
            OntologyFragment fragment,
            List<EntityTypeRow> entityRows,
            List<RelationTypeRow> relationRows) {
        var entityByCode = new HashMap<String, EntityTypeRow>();
        entityRows.forEach(row -> entityByCode.put(row.code(), row));
        var relationByCode = new HashMap<String, RelationTypeRow>();
        relationRows.forEach(row -> relationByCode.put(row.code(), row));

        var activeEntityIds = new HashMap<String, UUID>();
        var activeEntityDepths = new HashMap<String, Integer>();
        var protectedCodes = new HashSet<String>();
        for (var row : entityRows) {
            if (OntologyStore.ACTIVE.equals(row.status())) {
                activeEntityIds.put(row.code(), row.id());
                activeEntityDepths.put(row.code(), row.depth());
                if (row.protectedType()) {
                    protectedCodes.add(row.code());
                }
            }
        }

        var pendingEntities = new LinkedHashMap<String, EntityTypeDecl>();
        for (var decl : fragment.entityTypes()) {
            var existing = entityByCode.get(decl.code());
            if (existing == null) {
                pendingEntities.put(decl.code(), decl);
            } else if (!OntologyStore.ACTIVE.equals(existing.status())) {
                throw conflict(
                        "实体类型 %s 已存在且状态为 %s，请管理员处理"
                                .formatted(decl.code(), existing.status()));
            }
            // 同编码 ACTIVE：复用，父类型不同不视为冲突（D10）
        }
        var newEntities = orderByHierarchy(pendingEntities, activeEntityDepths, protectedCodes);

        var newEntityCodes = new HashSet<String>(pendingEntities.keySet());
        var newRelations = new ArrayList<RelationTypeDecl>();
        for (var decl : fragment.relationTypes()) {
            requireKnownTypes(decl, decl.subjectTypeCodes(), activeEntityIds, newEntityCodes);
            requireKnownTypes(decl, decl.objectTypeCodes(), activeEntityIds, newEntityCodes);
            var existing = relationByCode.get(decl.code());
            if (existing == null) {
                newRelations.add(decl);
                continue;
            }
            if (!OntologyStore.ACTIVE.equals(existing.status())) {
                throw conflict(
                        "关系类型 %s 已存在且状态为 %s，请管理员处理"
                                .formatted(decl.code(), existing.status()));
            }
            var reason = constraintMismatch(decl, existing, activeEntityIds);
            if (reason != null) {
                throw conflict("关系类型 %s 已生效但约束不一致（%s），系统登记不修改已有约束".formatted(decl.code(), reason));
            }
        }
        return new Plan(newEntities, newRelations, activeEntityIds, activeEntityDepths);
    }

    /** 新实体类型按"父类型已可用"的顺序排列，同时校验父类型合法、深度与片段内成环。 */
    private static List<EntityTypeDecl> orderByHierarchy(
            Map<String, EntityTypeDecl> pending,
            Map<String, Integer> activeDepths,
            Set<String> protectedCodes) {
        var depths = new HashMap<String, Integer>(activeDepths);
        var ordered = new ArrayList<EntityTypeDecl>(pending.size());
        var remaining = new LinkedHashMap<String, EntityTypeDecl>(pending);
        while (!remaining.isEmpty()) {
            var progressed = false;
            for (var iterator = remaining.values().iterator(); iterator.hasNext(); ) {
                var decl = iterator.next();
                var parent = decl.parentCode();
                if (parent != null && !depths.containsKey(parent)) {
                    if (!remaining.containsKey(parent)) {
                        throw invalid(
                                "实体类型 %s 的父类型 %s 未生效且未在片段中声明".formatted(decl.code(), parent));
                    }
                    continue;
                }
                if (parent != null && protectedCodes.contains(parent)) {
                    throw invalid("受保护类型 %s 不能作为父类型: %s".formatted(parent, decl.code()));
                }
                var depth = parent == null ? 1 : depths.get(parent) + 1;
                if (depth > OntologyHierarchy.MAX_DEPTH) {
                    throw invalid(
                            "实体类型层级超过 %d 层: %s".formatted(OntologyHierarchy.MAX_DEPTH, decl.code()));
                }
                depths.put(decl.code(), depth);
                ordered.add(decl);
                iterator.remove();
                progressed = true;
            }
            if (!progressed) {
                throw invalid("片段内实体类型父子关系成环: " + remaining.keySet());
            }
        }
        return ordered;
    }

    private static void requireKnownTypes(
            RelationTypeDecl decl,
            Set<String> codes,
            Map<String, UUID> activeEntityIds,
            Set<String> newEntityCodes) {
        for (var code : codes) {
            if (!activeEntityIds.containsKey(code) && !newEntityCodes.contains(code)) {
                throw invalid(
                        "关系类型 %s 的约束引用了未生效且未在片段中声明的实体类型: %s".formatted(decl.code(), code));
            }
        }
    }

    /** 约束一致时返回 null，否则返回不一致项；引用片段内新类型的约束必然与已有约束不一致。 */
    private static String constraintMismatch(
            RelationTypeDecl decl, RelationTypeRow existing, Map<String, UUID> activeEntityIds) {
        if (!sameTypes(decl.subjectTypeCodes(), existing.subjectTypeIds(), activeEntityIds)) {
            return "主体类型";
        }
        if (!sameTypes(decl.objectTypeCodes(), existing.objectTypeIds(), activeEntityIds)) {
            return "客体类型";
        }
        if (decl.allowsEntityObject() != existing.allowsEntityObject()) {
            return "allowsEntityObject";
        }
        if (decl.allowsLiteralObject() != existing.allowsLiteralObject()) {
            return "allowsLiteralObject";
        }
        if (decl.symmetric() != existing.symmetric()) {
            return "symmetric";
        }
        return null;
    }

    private static boolean sameTypes(
            Set<String> codes, Set<UUID> existingIds, Map<String, UUID> activeEntityIds) {
        var declared = new HashSet<UUID>();
        for (var code : codes) {
            var id = activeEntityIds.get(code);
            if (id == null) {
                return false;
            }
            declared.add(id);
        }
        return declared.equals(existingIds);
    }

    // ------------------------------------------------------------------ 容量

    private void checkCapacity(
            Plan plan, List<EntityTypeRow> entityRows, List<RelationTypeRow> relationRows) {
        var activeEntities =
                entityRows.stream().filter(row -> OntologyStore.ACTIVE.equals(row.status())).count();
        var activeRelations =
                relationRows.stream()
                        .filter(row -> OntologyStore.ACTIVE.equals(row.status()))
                        .count();
        if (activeEntities + plan.newEntities().size() > properties.maxActiveEntityTypes()) {
            throw conflict(
                    "登记后生效实体类型数 %d 超过上限 %d"
                            .formatted(
                                    activeEntities + plan.newEntities().size(),
                                    properties.maxActiveEntityTypes()));
        }
        if (activeRelations + plan.newRelations().size() > properties.maxActiveRelationTypes()) {
            throw conflict(
                    "登记后生效关系类型数 %d 超过上限 %d"
                            .formatted(
                                    activeRelations + plan.newRelations().size(),
                                    properties.maxActiveRelationTypes()));
        }
    }

    // ------------------------------------------------------------------ 候选

    /**
     * 同 kind 且规范化名称等于新项名称、或编码建议等于新项编码的 OBSERVING 候选置为 MAPPED；只按编码命中时登记候选写法为同义词（已存在时跳过）。
     *
     * @return 被置为 MAPPED 的候选数
     */
    private int mapCandidates(Long knowledgeBaseId, List<Registered> registered) {
        var observing = new HashMap<String, List<OntologyStore.CandidateRow>>();
        var handled = new HashSet<UUID>();
        var mapped = 0;
        for (var item : registered) {
            var candidates =
                    observing.computeIfAbsent(
                            item.kind(),
                            kind -> store.findCandidates(knowledgeBaseId, kind, OBSERVING));
            var normalizedName = ExtractionContract.normalizeCandidateName(item.name());
            for (var candidate : candidates) {
                var nameHit = normalizedName.equals(candidate.normalizedName());
                var codeHit = item.code().equals(candidate.codeSuggestion());
                if ((!nameHit && !codeHit) || !handled.add(candidate.id())) {
                    continue;
                }
                store.updateCandidateStatus(
                        knowledgeBaseId, candidate.id(), "MAPPED", item.id(), null, null);
                if (!nameHit) {
                    store.insertSynonym(
                            knowledgeBaseId,
                            item.kind(),
                            item.id(),
                            candidate.normalizedName(),
                            candidate.displayName(),
                            false,
                            SYSTEM,
                            null);
                }
                mapped++;
            }
        }
        return mapped;
    }

    // ------------------------------------------------------------------ 工具

    private static String changeSummary(OntologyFragment fragment, List<Registered> registered) {
        var changes = new ArrayList<Map<String, Object>>();
        for (var item : registered) {
            var change = new LinkedHashMap<String, Object>();
            change.put("change", "SYSTEM_REGISTER");
            change.put("source", fragment.source().strip());
            change.put("kind", item.kind());
            change.put("code", item.code());
            change.put("name", item.name().strip());
            change.put("itemId", item.id());
            changes.add(change);
        }
        return JsonUtils.toJsonString(changes);
    }

    private static Set<UUID> ids(Set<String> codes, Map<String, UUID> entityIds) {
        var ids = new HashSet<UUID>();
        for (var code : codes) {
            ids.add(Objects.requireNonNull(entityIds.get(code), "约束类型未登记: " + code));
        }
        return ids;
    }

    private static String blankToNull(String value) {
        var stripped = strip(value);
        return stripped.isEmpty() ? null : stripped;
    }

    private static String strip(String value) {
        return value == null ? "" : value.strip();
    }

    private static int codePoints(String value) {
        return value.codePointCount(0, value.length());
    }

    private static NonRetryableTaskException invalid(String message) {
        return new NonRetryableTaskException("本体片段非法: " + message);
    }

    private static NonRetryableTaskException conflict(String message) {
        return new NonRetryableTaskException("本体片段登记失败: " + message);
    }

    /**
     * 判定结果：待登记的新项（实体类型已按层级排序）与登记前生效实体类型的编码索引。
     */
    record Plan(
            List<EntityTypeDecl> newEntities,
            List<RelationTypeDecl> newRelations,
            Map<String, UUID> activeEntityIds,
            Map<String, Integer> activeEntityDepths) {}

    private record Registered(String kind, String code, String name, UUID id) {}
}
