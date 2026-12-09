package com.xuejiai.aaf.framework.engine.knowledge.trusted;

import java.sql.Array;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.TreeSet;
import java.util.UUID;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.xuejiai.aaf.common.exception.BusinessException;
import com.xuejiai.aaf.common.exception.GlobalErrorCode;
import com.xuejiai.aaf.framework.engine.knowledge.ontology.OntologySnapshot;
import com.xuejiai.aaf.framework.engine.knowledge.ontology.OntologyStore;

import lombok.RequiredArgsConstructor;

/**
 * 按实体类型与关系类型查询事实（PostgreSQL 真理源，AC-24）。
 *
 * <p>只返回当前断言：时态与代际条件与图投影一致（已记录未失效、有效期覆盖当前时刻、证据属于文档当前发布代际且分块启用）。按事实 ID 键集分页。
 */
@Service
@RequiredArgsConstructor
public class KnowledgeFactQueryService {

    public static final int MAX_LIMIT = 100;
    private static final int MAX_KEYWORD_LENGTH = 200;

    private final JdbcTemplate jdbcTemplate;
    private final OntologyStore ontologyStore;

    /**
     * @param knowledgeBaseId 知识库 stable_id，与现有投影查询一致
     * @param cursor 上一页返回的 nextCursor，首页为 null
     */
    public record FactQuery(
            UUID knowledgeBaseId, OntologyFilter filter, String keyword, int limit, String cursor) {
        public FactQuery {
            Objects.requireNonNull(knowledgeBaseId, "knowledgeBaseId");
            filter = filter == null ? new OntologyFilter(Set.of(), Set.of(), true) : filter;
        }
    }

    /** 实体引用；typeCode 已按当前快照重定向到生效类型。 */
    public record EntityRef(UUID id, String name, String typeCode) {}

    /**
     * @param relationCode 未归类事实为 null；已按当前快照重定向到生效关系
     * @param object 字面值事实为 null
     * @param ontologyVersionNos 当前断言写入时的本体版本号
     */
    public record FactView(
            UUID factId,
            EntityRef subject,
            String relationCode,
            String predicateText,
            EntityRef object,
            String literal,
            double confidence,
            Set<Integer> ontologyVersionNos,
            Set<UUID> evidenceIds) {}

    /**
     * @param nextCursor 没有下一页时为 null
     */
    public record FactPage(int ontologyVersionNo, List<FactView> items, String nextCursor) {}

    /** 调用方需先通过现有知识库授权（KnowledgeAccessScopeAdapter）取得可读知识库集合。 */
    @Transactional(readOnly = true)
    public FactPage query(FactQuery query) {
        if (query.limit() < 1 || query.limit() > MAX_LIMIT) {
            throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "limit 须在 1 到 100 之间");
        }
        var keyword = normalizeKeyword(query.keyword());
        var cursor = parseCursor(query.cursor());
        var knowledgeBaseId = internalId(query.knowledgeBaseId());
        var snapshot = ontologyStore.currentSnapshot(knowledgeBaseId);
        var resolved = query.filter().resolve(snapshot);
        if (resolved.matchesNothing()) {
            return new FactPage(snapshot.versionNo(), List.of(), null);
        }
        var pattern = keyword == null ? null : "%" + escapeLike(keyword) + "%";
        var rows =
                jdbcTemplate.query(
                        """
                        SELECT f.id, s.id, s.canonical_name, st.code, r.code, f.predicate_text,
                               o.id, o.canonical_name, ot.code, f.object_literal, f.confidence,
                               array_agg(DISTINCT v.version_no), array_agg(DISTINCT e.id)
                        FROM ai_knowledge_fact f
                        JOIN ai_knowledge_base b ON b.id = f.knowledge_base_id AND b.deleted = false
                        JOIN ai_knowledge_entity s ON s.id = f.subject_entity_id
                        JOIN ai_knowledge_entity_type st ON st.stable_id = s.entity_type_id
                        LEFT JOIN ai_knowledge_relation_type r ON r.stable_id = f.relation_type_id
                        LEFT JOIN ai_knowledge_entity o ON o.id = f.object_entity_id
                        LEFT JOIN ai_knowledge_entity_type ot ON ot.stable_id = o.entity_type_id
                        JOIN ai_knowledge_fact_evidence assertion ON assertion.fact_id = f.id
                        JOIN ai_knowledge_ontology_version v
                          ON v.stable_id = assertion.ontology_version_id
                        JOIN ai_knowledge_evidence e ON e.id = assertion.evidence_id
                        JOIN ai_knowledge_document d ON d.active_run_id = e.run_id AND d.deleted = false
                        JOIN ai_knowledge_chunk ec ON ec.stable_id = e.focus_chunk_id AND ec.enabled
                        WHERE b.stable_id = ?
                          AND assertion.recorded_at IS NOT NULL
                          AND assertion.expired_at IS NULL
                          AND (assertion.valid_at IS NULL
                               OR assertion.valid_at <= CURRENT_TIMESTAMP)
                          AND (assertion.invalid_at IS NULL
                               OR assertion.invalid_at > CURRENT_TIMESTAMP)
                          AND (NOT ? OR st.code = ANY(CAST(? AS text[]))
                               OR ot.code = ANY(CAST(? AS text[])))
                          AND (NOT ? OR r.code = ANY(CAST(? AS text[])))
                          AND (CAST(? AS text) IS NULL
                               OR s.canonical_name ILIKE CAST(? AS text)
                               OR o.canonical_name ILIKE CAST(? AS text)
                               OR f.predicate_text ILIKE CAST(? AS text)
                               OR f.object_literal ILIKE CAST(? AS text))
                          AND (CAST(? AS uuid) IS NULL OR f.id > CAST(? AS uuid))
                        GROUP BY f.id, s.id, st.id, r.id, o.id, ot.id
                        ORDER BY f.id
                        LIMIT ?
                        """,
                        (rs, rowNum) -> mapFact(rs, snapshot),
                        query.knowledgeBaseId(),
                        resolved.entityFiltered(),
                        textArray(resolved.entityTypeCodes()),
                        textArray(resolved.entityTypeCodes()),
                        resolved.relationFiltered(),
                        textArray(resolved.relationTypeCodes()),
                        pattern,
                        pattern,
                        pattern,
                        pattern,
                        pattern,
                        cursor,
                        cursor,
                        query.limit() + 1);
        var hasMore = rows.size() > query.limit();
        var items = hasMore ? List.copyOf(rows.subList(0, query.limit())) : rows;
        var nextCursor = hasMore ? items.getLast().factId().toString() : null;
        return new FactPage(snapshot.versionNo(), items, nextCursor);
    }

    private Long internalId(UUID stableId) {
        var ids =
                jdbcTemplate.query(
                        "SELECT id FROM ai_knowledge_base WHERE stable_id = ? AND deleted = false",
                        (rs, rowNum) -> rs.getLong(1),
                        stableId);
        if (ids.isEmpty()) {
            throw new BusinessException(GlobalErrorCode.NOT_FOUND, "知识库不存在");
        }
        return ids.getFirst();
    }

    private static FactView mapFact(ResultSet rs, OntologySnapshot snapshot) throws SQLException {
        var subject =
                new EntityRef(
                        rs.getObject(2, UUID.class),
                        rs.getString(3),
                        currentEntityTypeCode(snapshot, rs.getString(4)));
        var objectId = rs.getObject(7, UUID.class);
        var object =
                objectId == null
                        ? null
                        : new EntityRef(
                                objectId,
                                rs.getString(8),
                                currentEntityTypeCode(snapshot, rs.getString(9)));
        var relationCode = rs.getString(5);
        return new FactView(
                rs.getObject(1, UUID.class),
                subject,
                relationCode == null
                        ? null
                        : snapshot.relationTypeRedirects().getOrDefault(relationCode, relationCode),
                rs.getString(6),
                object,
                rs.getString(10),
                rs.getDouble(11),
                integerSet(rs.getArray(12)),
                uuidSet(rs.getArray(13)));
    }

    private static String currentEntityTypeCode(OntologySnapshot snapshot, String code) {
        return snapshot.entityTypeRedirects().getOrDefault(code, code);
    }

    private static String normalizeKeyword(String keyword) {
        if (keyword == null || keyword.isBlank()) {
            return null;
        }
        var trimmed = keyword.strip();
        if (trimmed.length() > MAX_KEYWORD_LENGTH) {
            throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "关键词不能超过 200 字");
        }
        return trimmed;
    }

    private static UUID parseCursor(String cursor) {
        if (cursor == null || cursor.isBlank()) {
            return null;
        }
        try {
            return UUID.fromString(cursor.strip());
        } catch (IllegalArgumentException invalid) {
            throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "分页游标非法");
        }
    }

    /** ILIKE 默认以反斜杠转义：关键词中的通配符按字面匹配。 */
    private static String escapeLike(String value) {
        return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_");
    }

    private static String textArray(Set<String> values) {
        if (values.isEmpty()) {
            return "{}";
        }
        var items = new ArrayList<String>();
        values.forEach(value -> items.add(value.replace("\\", "\\\\").replace("\"", "\\\"")));
        return "{\"" + String.join("\",\"", items) + "\"}";
    }

    private static Set<Integer> integerSet(Array array) throws SQLException {
        var values = new TreeSet<Integer>();
        if (array != null) {
            for (var item : (Object[]) array.getArray()) {
                if (item instanceof Number number) {
                    values.add(number.intValue());
                }
            }
        }
        return Collections.unmodifiableSortedSet(values);
    }

    private static Set<UUID> uuidSet(Array array) throws SQLException {
        var values = new TreeSet<UUID>();
        if (array != null) {
            for (var item : (Object[]) array.getArray()) {
                if (item instanceof UUID id) {
                    values.add(id);
                } else if (item != null) {
                    values.add(UUID.fromString(item.toString()));
                }
            }
        }
        return Collections.unmodifiableSortedSet(values);
    }
}
