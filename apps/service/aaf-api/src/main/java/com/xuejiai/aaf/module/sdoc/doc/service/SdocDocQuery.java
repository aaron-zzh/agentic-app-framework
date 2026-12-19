package com.xuejiai.aaf.module.sdoc.doc.service;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.springframework.jdbc.core.RowCallbackHandler;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Component;

import com.xuejiai.aaf.framework.org.OrgContext;
import com.xuejiai.aaf.framework.security.OperatorContext;

import lombok.RequiredArgsConstructor;

/**
 * 智能文档读取查询：单篇、列表、父文档、组合树子文档与类型文档共用一条 SQL，读取权限只在这里判定（document-tech.md「权限」简化版）。
 *
 * <p>权限条件写进 SQL：{@code SYSTEM} 人人可读；其余文档须落在当前组织（未归属组织的只看所有者），工作区为空或为当前工作区，再要求本人所有，或可见性为 {@code
 * WORKSPACE} 且未进垃圾箱。
 */
@Component
@RequiredArgsConstructor
public class SdocDocQuery {

    /** 列表单页上限。 */
    public static final int MAX_PAGE_SIZE = 200;

    private static final String SELECT =
            """
            SELECT d.id, d.uid, d.short_code, d.kind, t.uid AS type_uid, s.doc ->> 'typeName' AS type_name,
                   n.title, n.summary, n.icon, n.tags, d.builtin, d.status, v.version_no, d.update_time,
                   COALESCE(u.favorite, FALSE) AS favorite, COALESCE(u.in_inbox, FALSE) AS in_inbox,
                   COALESCE(d.owner_id = CAST(:userId AS BIGINT), FALSE) AS owned,
                   COUNT(*) OVER () AS total
            FROM sdoc_doc d
            JOIN sdoc_version v ON v.id = d.head_version_id
            JOIN sdoc_snapshot s ON s.doc_id = d.id
            LEFT JOIN sdoc_doc t ON t.id = d.type_id
            LEFT JOIN sdoc_node n ON n.doc_id = d.id AND n.unit_key = ''
            LEFT JOIN sdoc_doc_user u
                   ON u.doc_id = d.id AND u.user_id = CAST(:userId AS BIGINT) AND u.deleted = FALSE
            """;

    private static final String CHILDREN_JOIN =
            """
            JOIN sdoc_link cl ON cl.to_doc_uid = d.uid AND cl.link_type = 'contains'
            JOIN sdoc_doc cp ON cp.id = cl.doc_id AND cp.uid = :childrenOf AND cp.deleted = FALSE
            """;

    private static final String READABLE =
            """
             AND (d.visibility = 'SYSTEM'
                  OR (((d.org_id IS NULL AND d.workspace_id IS NULL)
                       OR (d.org_id = CAST(:orgId AS BIGINT)
                           AND (d.workspace_id IS NULL OR d.workspace_id = CAST(:workspaceId AS BIGINT))))
                      AND (d.owner_id = CAST(:userId AS BIGINT)
                           OR (d.visibility = 'WORKSPACE' AND d.status = 'ACTIVE'))))
            """;

    private final NamedParameterJdbcTemplate jdbcTemplate;
    private final OperatorContext operatorContext;

    /**
     * 查询条件；为空的项不参与筛选。按 ref、refs 或 uids 查时所有者可见自己垃圾箱中的文档，其余只查未进垃圾箱的。
     *
     * @param refs uid 或短码的集合，批量取引用的文档
     */
    public record Criteria(
            String ref,
            Collection<String> refs,
            Collection<UUID> uids,
            SdocDocSection section,
            String typeCode,
            String typeDefName,
            UUID childrenOf,
            UUID parentsOf,
            String tag) {

        public static Criteria byRef(String ref) {
            return new Criteria(ref, null, null, null, null, null, null, null, null);
        }

        public static Criteria byUids(Collection<UUID> uids) {
            return new Criteria(null, null, uids, null, null, null, null, null, null);
        }

        /** 定义该类型名的类型文档（kind = type 且内容 typeName 为该名）。 */
        public static Criteria typeDefinition(String typeName) {
            return new Criteria(null, null, null, null, null, typeName, null, null, null);
        }

        public static Criteria parentsOf(UUID childUid) {
            return new Criteria(null, null, null, null, null, null, null, childUid, null);
        }

        private boolean lookup() {
            return ref != null || refs != null || uids != null;
        }
    }

    /** 一页结果与符合条件的总数。 */
    public record Page(List<SdocDocRow> rows, int total) {}

    public Page find(Criteria criteria, int limit, int offset) {
        var params = new MapSqlParameterSource();
        params.addValue("userId", operatorContext.currentOwnerId().orElse(null));
        params.addValue("orgId", OrgContext.getCurrentOrgId());
        params.addValue("workspaceId", OrgContext.getCurrentWorkspaceId());
        params.addValue("limit", Math.clamp(limit, 1, MAX_PAGE_SIZE));
        params.addValue("offset", Math.max(offset, 0));

        var sql = new StringBuilder(SELECT);
        if (criteria.childrenOf() != null) {
            sql.append(CHILDREN_JOIN);
            params.addValue("childrenOf", criteria.childrenOf());
        }
        sql.append(" WHERE d.deleted = FALSE").append(READABLE);
        sql.append(statusCondition(criteria));
        appendCriteria(criteria, sql, params);
        sql.append(orderBy(criteria)).append(" LIMIT :limit OFFSET :offset");

        var rows = jdbcTemplate.query(sql.toString(), params, SdocDocQuery::mapRow);
        var total = rows.isEmpty() ? 0 : rows.getFirst().total();
        return new Page(rows, total);
    }

    /** 不分页的便捷查询（单篇、父文档、组合树子文档），至多 {@link #MAX_PAGE_SIZE} 条。 */
    public List<SdocDocRow> findAll(Criteria criteria) {
        return find(criteria, MAX_PAGE_SIZE, 0).rows();
    }

    /**
     * 当前快照 JSON，按内部 id 批量取。不再鉴权：调用方传入的 id 必须来自本类已通过读取权限的结果。
     *
     * @return 内部 id → 快照 JSON 文本；没有快照的 id 不出现
     */
    public Map<Long, String> findSnapshots(Collection<Long> docIds) {
        var result = new HashMap<Long, String>();
        if (docIds.isEmpty()) {
            return result;
        }
        jdbcTemplate.query(
                "SELECT doc_id, doc::text AS doc_json FROM sdoc_snapshot WHERE doc_id IN (:ids)",
                new MapSqlParameterSource("ids", docIds),
                (RowCallbackHandler)
                        rs -> result.put(rs.getLong("doc_id"), rs.getString("doc_json")));
        return result;
    }

    /** 记本人最近打开时间（sdoc_doc_user，每人每文档一行）；未登录时不记。 */
    public void touchOpened(long docId) {
        var userId = operatorContext.currentOwnerId().orElse(null);
        if (userId == null) {
            return;
        }
        var params =
                new MapSqlParameterSource()
                        .addValue("docId", docId)
                        .addValue("userId", userId)
                        .addValue("orgId", OrgContext.getCurrentOrgId())
                        .addValue("workspaceId", OrgContext.getCurrentWorkspaceId());
        jdbcTemplate.update(
                """
                INSERT INTO sdoc_doc_user
                    (doc_id, user_id, last_opened_time, org_id, workspace_id, owner_id, create_by, update_by)
                VALUES (:docId, :userId, CURRENT_TIMESTAMP, CAST(:orgId AS BIGINT),
                        CAST(:workspaceId AS BIGINT), :userId, :userId, :userId)
                ON CONFLICT (doc_id, user_id) DO UPDATE
                SET last_opened_time = CURRENT_TIMESTAMP, update_time = CURRENT_TIMESTAMP,
                    update_by = EXCLUDED.update_by, deleted = FALSE
                """,
                params);
    }

    private static String statusCondition(Criteria criteria) {
        if (criteria.section() == SdocDocSection.TRASH) {
            return " AND d.status = 'TRASHED' AND d.owner_id = CAST(:userId AS BIGINT)";
        }
        if (criteria.lookup()) {
            return " AND (d.status = 'ACTIVE' OR d.owner_id = CAST(:userId AS BIGINT))";
        }
        return " AND d.status = 'ACTIVE'";
    }

    private static void appendCriteria(
            Criteria criteria, StringBuilder sql, MapSqlParameterSource params) {
        if (criteria.ref() != null) {
            var uid = tryParseUid(criteria.ref());
            if (uid != null) {
                sql.append(" AND d.uid = :refUid");
                params.addValue("refUid", uid);
            } else {
                sql.append(" AND d.short_code = :refCode");
                params.addValue("refCode", criteria.ref());
            }
        }
        if (criteria.uids() != null) {
            sql.append(" AND d.uid IN (:uids)");
            params.addValue(
                    "uids", criteria.uids().isEmpty() ? List.of(new UUID(0, 0)) : criteria.uids());
        }
        if (criteria.refs() != null) {
            var refUids = new ArrayList<UUID>();
            var refCodes = new ArrayList<String>();
            for (var ref : criteria.refs()) {
                var uid = tryParseUid(ref);
                if (uid != null) {
                    refUids.add(uid);
                } else {
                    refCodes.add(ref);
                }
            }
            // IN () 不合法，空集用占位值
            sql.append(" AND (d.uid IN (:refUids) OR d.short_code IN (:refCodes))");
            params.addValue("refUids", refUids.isEmpty() ? List.of(new UUID(0, 0)) : refUids);
            params.addValue("refCodes", refCodes.isEmpty() ? List.of("") : refCodes);
        }
        if (criteria.typeDefName() != null) {
            sql.append(" AND d.kind = 'type' AND s.doc -> 'content' ->> 'typeName' = :typeDefName");
            params.addValue("typeDefName", criteria.typeDefName());
        }
        if (criteria.typeCode() != null) {
            sql.append(" AND d.type_id IN (").append(typeSet("typeCode")).append(')');
            params.addValue("typeCode", criteria.typeCode());
        }
        if (criteria.parentsOf() != null) {
            sql.append(
                    " AND d.id IN (SELECT l.doc_id FROM sdoc_link l"
                            + " WHERE l.link_type = 'contains' AND l.to_doc_uid = :parentsOf)");
            params.addValue("parentsOf", criteria.parentsOf());
        }
        if (criteria.tag() != null) {
            sql.append(" AND :tag = ANY(n.tags)");
            params.addValue("tag", criteria.tag());
        }
        if (criteria.section() != null) {
            appendSection(criteria.section(), sql, params);
        }
    }

    /**
     * 分区语义：spaces 为空间；mine 为本人所有的非内置文档（种类不限），按更新时间排序；recent 为本人打开过或本人所有的普通文档，按最近打开排序；tags
     * 为带标签的普通文档；目录（类型「目录」及子类型）是查询，不算普通文档； favorites、inbox 取本人文档状态；trash 为本人垃圾箱；apps
     * 为应用类型（含子类型）的文档；system 为应用以外的内置文档。
     */
    private static void appendSection(
            SdocDocSection section, StringBuilder sql, MapSqlParameterSource params) {
        switch (section) {
            case SPACES -> sql.append(" AND d.kind = 'space'");
            case MINE ->
                    sql.append(" AND d.builtin = FALSE AND d.owner_id = CAST(:userId AS BIGINT)");
            case RECENT -> {
                appendPlainDocument(sql, params);
                sql.append(
                        " AND (u.last_opened_time IS NOT NULL"
                                + " OR (d.builtin = FALSE AND d.owner_id = CAST(:userId AS BIGINT)))");
            }
            case TAGS -> {
                appendPlainDocument(sql, params);
                sql.append(" AND cardinality(n.tags) > 0");
            }
            case FAVORITES -> sql.append(" AND u.favorite = TRUE");
            case INBOX -> sql.append(" AND u.in_inbox = TRUE");
            case TRASH -> {
                // 状态与所有者条件见 statusCondition
            }
            case APPS -> {
                sql.append(" AND d.type_id IN (").append(typeSet("appType")).append(')');
                params.addValue("appType", SdocDocSection.APP_TYPE_CODE);
            }
            case SYSTEM -> {
                sql.append(" AND d.builtin = TRUE AND (d.type_id IS NULL OR d.type_id NOT IN (")
                        .append(typeSet("appType"))
                        .append("))");
                params.addValue("appType", SdocDocSection.APP_TYPE_CODE);
            }
        }
    }

    /** 普通文档：种类为 document，且不是目录。 */
    private static void appendPlainDocument(StringBuilder sql, MapSqlParameterSource params) {
        sql.append(" AND d.kind = 'document' AND (d.type_id IS NULL OR d.type_id NOT IN (")
                .append(typeSet("dirType"))
                .append("))");
        params.addValue("dirType", SdocDocSection.DIR_TYPE_CODE);
    }

    /** 某类型及其全部子类型（子类型的 extends 为父类型名，可多层）的文档 id。 */
    private static String typeSet(String param) {
        return """
               WITH RECURSIVE sub(id, name) AS (
                   SELECT td.id, ts.doc -> 'content' ->> 'typeName'
                   FROM sdoc_doc td JOIN sdoc_snapshot ts ON ts.doc_id = td.id
                   WHERE td.deleted = FALSE AND td.kind = 'type' AND td.short_code = :%s
                   UNION
                   SELECT td.id, ts.doc -> 'content' ->> 'typeName'
                   FROM sdoc_doc td JOIN sdoc_snapshot ts ON ts.doc_id = td.id
                   JOIN sub ON ts.doc -> 'content' ->> 'extends' = sub.name
                   WHERE td.deleted = FALSE AND td.kind = 'type')
               SELECT id FROM sub"""
                .formatted(param);
    }

    private static String orderBy(Criteria criteria) {
        if (criteria.childrenOf() != null) {
            return " ORDER BY cl.sort_key";
        }
        var section = criteria.section();
        if (section == SdocDocSection.RECENT || section == SdocDocSection.TAGS) {
            return " ORDER BY COALESCE(u.last_opened_time, d.update_time) DESC, d.id DESC";
        }
        if (section == SdocDocSection.TRASH) {
            return " ORDER BY d.trashed_time DESC NULLS LAST, d.id DESC";
        }
        if (section == SdocDocSection.MINE) {
            return " ORDER BY d.update_time DESC, d.id DESC";
        }
        return " ORDER BY d.short_code";
    }

    private static SdocDocRow mapRow(ResultSet rs, int rowNum) throws SQLException {
        Timestamp updated = rs.getTimestamp("update_time");
        var tags = rs.getArray("tags");
        return new SdocDocRow(
                rs.getLong("id"),
                rs.getObject("uid", UUID.class),
                rs.getString("short_code"),
                rs.getString("kind"),
                rs.getObject("type_uid", UUID.class),
                rs.getString("type_name"),
                rs.getString("title"),
                rs.getString("summary"),
                rs.getString("icon"),
                tags == null ? List.of() : Arrays.asList((String[]) tags.getArray()),
                rs.getBoolean("builtin"),
                rs.getString("status"),
                rs.getInt("version_no"),
                updated == null ? null : updated.toInstant(),
                rs.getBoolean("favorite"),
                rs.getBoolean("in_inbox"),
                rs.getBoolean("owned"),
                rs.getInt("total"));
    }

    private static UUID tryParseUid(String ref) {
        try {
            return UUID.fromString(ref);
        } catch (IllegalArgumentException e) {
            return null;
        }
    }
}
