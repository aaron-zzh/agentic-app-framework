package com.xuejiai.aaf.framework.engine.document;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Types;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

import lombok.RequiredArgsConstructor;

/**
 * 文档引擎的 PostgreSQL 访问（真理层与同步投影层）。
 *
 * <p>沿用知识库引擎 {@code TrustedKnowledgeStore} 的 JdbcTemplate 方式：表中有
 * BYTEA[]、JSONB、数组与部分索引，且版本、对象、投影都按整行写入， 不经 JPA 实体。事务由调用方（{@link DocVersionWriter}、{@link
 * DocGraphProjector}）控制。
 */
@Component
@RequiredArgsConstructor
public class DocStore {

    /** 当前投影逻辑版本；投影逻辑升级时加一，低于它的文档需重建。 */
    public static final int PROJECTOR_VERSION = 1;

    private static final String HEAD_SELECT =
            """
            SELECT d.id, d.uid, d.short_code, d.kind, t.uid AS type_uid, s.doc ->> 'typeName' AS type_name,
                   n.title, d.builtin, d.visibility, d.status, d.org_id, d.workspace_id, d.owner_id,
                   d.head_version_id, v.version_no, d.builtin_revision
            FROM sdoc_doc d
            LEFT JOIN sdoc_doc t ON t.id = d.type_id
            LEFT JOIN sdoc_version v ON v.id = d.head_version_id
            LEFT JOIN sdoc_snapshot s ON s.doc_id = d.id
            LEFT JOIN sdoc_node n ON n.doc_id = d.id AND n.unit_key = ''
            WHERE d.deleted = FALSE
            """;

    private static final String VERSION_SELECT =
            """
            SELECT id, version_no, encode(root_hash, 'hex') AS root_hash, source, author_type, author_id, create_time
            FROM sdoc_version
            """;

    private final JdbcTemplate jdbcTemplate;

    // ---------------------------------------------------------------- 读取

    /** 按 uid 或短码查文档头；ref 能解析为 UUID 时按 uid，否则按短码。 */
    public Optional<DocHeadRow> findHead(String ref) {
        var uid = tryParseUid(ref);
        var rows =
                uid != null
                        ? jdbcTemplate.query(HEAD_SELECT + " AND d.uid = ?", this::mapHead, uid)
                        : jdbcTemplate.query(
                                HEAD_SELECT + " AND d.short_code = ?", this::mapHead, ref);
        return rows.stream().findFirst();
    }

    /** 按 uid 批量查文档头；不存在的 uid 不出现在结果中。 */
    public Map<UUID, DocHeadRow> findHeads(Collection<UUID> uids) {
        var result = new LinkedHashMap<UUID, DocHeadRow>();
        if (uids.isEmpty()) {
            return result;
        }
        jdbcTemplate
                .query(HEAD_SELECT + " AND d.uid = ANY(?::uuid[])", this::mapHead, uuidArray(uids))
                .forEach(row -> result.put(row.uid(), row));
        return result;
    }

    /** 一层反查：contains 了该文档的父文档，按父文档短码排序。 */
    public List<DocHeadRow> findContainingParents(UUID childUid) {
        return jdbcTemplate.query(
                HEAD_SELECT
                        + """
                         AND d.id IN (SELECT l.doc_id FROM sdoc_link l
                                      WHERE l.link_type = 'contains' AND l.to_doc_uid = ?)
                        ORDER BY d.short_code
                        """,
                this::mapHead,
                childUid);
    }

    /** 当前快照 JSON 文本。 */
    public Optional<String> findSnapshotJson(long docId) {
        return jdbcTemplate
                .queryForList(
                        "SELECT doc::text FROM sdoc_snapshot WHERE doc_id = ?", String.class, docId)
                .stream()
                .findFirst();
    }

    /** 当前 contains 关系，按顺序。 */
    public List<DocContainsLink> findContainsLinks(long docId) {
        return jdbcTemplate.query(
                """
                SELECT uid, to_doc_uid, sort_key, mode, pinned_version_no FROM sdoc_link
                WHERE doc_id = ? AND link_type = 'contains' ORDER BY sort_key
                """,
                (rs, rowNum) ->
                        new DocContainsLink(
                                rs.getObject("uid", UUID.class),
                                rs.getObject("to_doc_uid", UUID.class),
                                Integer.parseInt(rs.getString("sort_key")),
                                rs.getString("mode"),
                                rs.getObject("pinned_version_no", Integer.class)),
                docId);
    }

    /** 版本列表，新版本在前。 */
    public List<DocVersionRow> findVersions(long docId, int limit, int offset) {
        return jdbcTemplate.query(
                VERSION_SELECT + " WHERE doc_id = ? ORDER BY version_no DESC LIMIT ? OFFSET ?",
                DocStore::mapVersion,
                docId,
                limit,
                offset);
    }

    /** 版本数。 */
    public int countVersions(long docId) {
        var count =
                jdbcTemplate.queryForObject(
                        "SELECT count(*) FROM sdoc_version WHERE doc_id = ?", Integer.class, docId);
        return count == null ? 0 : count;
    }

    /** 按版本号取一个版本。 */
    public Optional<DocVersionRow> findVersion(long docId, int versionNo) {
        return jdbcTemplate
                .query(
                        VERSION_SELECT + " WHERE doc_id = ? AND version_no = ?",
                        DocStore::mapVersion,
                        docId,
                        versionNo)
                .stream()
                .findFirst();
    }

    /**
     * 版本对象：根对象及其全部后代（递归 CTE 沿 children），按十六进制哈希。对象不可变，同一哈希只返回一行。
     *
     * @return 哈希 → 对象（body 为 JSON 文本）
     */
    public Map<String, DocStoredObject> findObjectTree(String rootHash) {
        var result = new LinkedHashMap<String, DocStoredObject>();
        jdbcTemplate.query(
                """
                WITH RECURSIVE tree(hash) AS (
                    SELECT decode(?, 'hex')
                    UNION
                    SELECT c.child FROM tree
                    JOIN sdoc_object o ON o.hash = tree.hash
                    CROSS JOIN LATERAL unnest(o.children) AS c(child))
                SELECT encode(o.hash, 'hex') AS hash, o.kind, o.body::text AS body,
                       ARRAY(SELECT encode(x, 'hex') FROM unnest(o.children) WITH ORDINALITY AS t(x, n) ORDER BY n)
                           AS children
                FROM sdoc_object o JOIN tree ON tree.hash = o.hash
                """,
                rs -> {
                    var children = (String[]) rs.getArray("children").getArray();
                    var hash = rs.getString("hash");
                    result.put(
                            hash,
                            new DocStoredObject(
                                    hash,
                                    rs.getString("kind"),
                                    rs.getString("body"),
                                    List.of(children)));
                },
                rootHash);
        return result;
    }

    private static DocVersionRow mapVersion(ResultSet rs, int rowNum) throws SQLException {
        return new DocVersionRow(
                rs.getLong("id"),
                rs.getInt("version_no"),
                rs.getString("root_hash"),
                rs.getString("source"),
                rs.getString("author_type"),
                rs.getObject("author_id", Long.class),
                rs.getTimestamp("create_time").toInstant());
    }

    /** 文档头（按内部 id），供投影器读取当前版本。 */
    public Optional<DocHeadRow> findHeadById(long docId) {
        return jdbcTemplate.query(HEAD_SELECT + " AND d.id = ?", this::mapHead, docId).stream()
                .findFirst();
    }

    /** 按内部 id 取 uid，含已软删除的文档：图投影删除节点时用。 */
    public Optional<UUID> findUidIncludingDeleted(long docId) {
        return jdbcTemplate
                .queryForList("SELECT uid FROM sdoc_doc WHERE id = ?", UUID.class, docId)
                .stream()
                .findFirst();
    }

    /** 按类型名找类型文档：kind = type 且内容 typeName 为该名；有多份时内置优先、id 小者优先。 */
    public Optional<Long> findTypeDocId(String typeName) {
        return jdbcTemplate
                .queryForList(
                        """
                        SELECT d.id FROM sdoc_doc d JOIN sdoc_snapshot s ON s.doc_id = d.id
                        WHERE d.deleted = FALSE AND d.kind = 'type'
                          AND s.doc -> 'content' ->> 'typeName' = ?
                        ORDER BY d.builtin DESC, d.id
                        LIMIT 1
                        """,
                        Long.class,
                        typeName)
                .stream()
                .findFirst();
    }

    // ---------------------------------------------------------------- 真理层写入

    /** 锁定文档头并取已有最大版本号；不存在时为空。 */
    public Optional<DocHeadLock> lockHead(UUID uid) {
        return jdbcTemplate
                .query(
                        """
                        SELECT d.id, d.kind, d.head_version_id,
                               (SELECT COALESCE(MAX(v.version_no), 0) FROM sdoc_version v WHERE v.doc_id = d.id) AS max_no
                        FROM sdoc_doc d WHERE d.uid = ? FOR UPDATE
                        """,
                        (rs, rowNum) ->
                                new DocHeadLock(
                                        rs.getLong("id"),
                                        rs.getString("kind"),
                                        rs.getObject("head_version_id", Long.class),
                                        rs.getInt("max_no")),
                        uid)
                .stream()
                .findFirst();
    }

    /** 新建文档头（尚无版本），返回内部 id。 */
    public long insertHead(DocVersionWrite cmd) {
        return jdbcTemplate.queryForObject(
                """
                INSERT INTO sdoc_doc (uid, short_code, kind, type_id, derived_from_id, builtin, builtin_revision, visibility,
                                      org_id, workspace_id, owner_id, create_by, create_by_type, update_by, update_by_type)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                RETURNING id
                """,
                Long.class,
                cmd.uid(),
                cmd.shortCode(),
                cmd.kind(),
                cmd.typeId(),
                cmd.derivedFromId(),
                cmd.builtin(),
                cmd.builtinRevision(),
                cmd.visibility(),
                cmd.orgId(),
                cmd.workspaceId(),
                cmd.ownerId(),
                cmd.authorId(),
                cmd.authorType(),
                cmd.authorId(),
                cmd.authorType());
    }

    /** 追加版本，返回版本 id。 */
    public long insertVersion(
            long docId,
            int versionNo,
            Long parentVersionId,
            String rootHash,
            String schemaVersion,
            DocVersionWrite cmd) {
        return jdbcTemplate.queryForObject(
                """
                INSERT INTO sdoc_version (doc_id, version_no, parent_version_id, root_hash, schema_version,
                                          source, idempotency_key, author_type, author_id)
                VALUES (?, ?, ?, decode(?, 'hex'), ?, ?, ?, ?, ?)
                RETURNING id
                """,
                Long.class,
                docId,
                versionNo,
                parentVersionId,
                rootHash,
                schemaVersion,
                cmd.source(),
                cmd.idempotencyKey(),
                cmd.authorType(),
                cmd.authorId());
    }

    /** 移动当前版本指针；内置文档同时记录 revision。类型在创建后不变，只在原来为空时回填。 */
    public void moveHead(long docId, long versionId, DocVersionWrite cmd) {
        jdbcTemplate.update(
                """
                UPDATE sdoc_doc
                SET head_version_id = ?, builtin_revision = COALESCE(?, builtin_revision),
                    type_id = COALESCE(type_id, ?),
                    version = version + 1, update_by = ?, update_by_type = ?, update_time = CURRENT_TIMESTAMP
                WHERE id = ?
                """,
                versionId,
                cmd.builtinRevision(),
                cmd.typeId(),
                cmd.authorId(),
                cmd.authorType(),
                docId);
    }

    // ---------------------------------------------------------------- 同步投影

    public void upsertSnapshot(long docId, long versionId, String docJson) {
        jdbcTemplate.update(
                """
                INSERT INTO sdoc_snapshot (doc_id, version_id, doc) VALUES (?, ?, ?::jsonb)
                ON CONFLICT (doc_id) DO UPDATE
                SET version_id = EXCLUDED.version_id, doc = EXCLUDED.doc, update_time = CURRENT_TIMESTAMP
                """,
                docId,
                versionId,
                docJson);
    }

    /** 写文档行（unit_key 为空串）。 */
    public void upsertDocNode(long docId, long versionId, DocNodeRow node) {
        jdbcTemplate.update(
                """
                INSERT INTO sdoc_node (doc_id, unit_key, version_id, kind, type_id, def_key, depth, title, summary, icon,
                                       tags, fields, visibility, status, builtin, org_id, workspace_id, owner_id, update_time)
                VALUES (?, '', ?, ?, ?, ?, 0, ?, ?, ?, ?::varchar(64)[], ?::jsonb, ?, 'ACTIVE', ?, ?, ?, ?, CURRENT_TIMESTAMP)
                ON CONFLICT (doc_id, unit_key) DO UPDATE
                SET version_id = EXCLUDED.version_id, kind = EXCLUDED.kind, type_id = EXCLUDED.type_id,
                    def_key = EXCLUDED.def_key, title = EXCLUDED.title, summary = EXCLUDED.summary,
                    icon = EXCLUDED.icon, tags = EXCLUDED.tags, fields = EXCLUDED.fields,
                    visibility = EXCLUDED.visibility, status = EXCLUDED.status, builtin = EXCLUDED.builtin,
                    org_id = EXCLUDED.org_id, workspace_id = EXCLUDED.workspace_id, owner_id = EXCLUDED.owner_id,
                    update_time = EXCLUDED.update_time
                """,
                docId,
                versionId,
                node.kind(),
                node.typeId(),
                node.defKey(),
                node.title(),
                node.summary(),
                node.icon(),
                textArrayLiteral(node.tags()),
                node.fieldsJson(),
                node.visibility(),
                node.builtin(),
                node.orgId(),
                node.workspaceId(),
                node.ownerId());
    }

    /** 按文档整体替换 contains 关系。 */
    public void replaceContainsLinks(long docId, List<DocContainsLink> links, Long workspaceId) {
        jdbcTemplate.update(
                "DELETE FROM sdoc_link WHERE doc_id = ? AND link_type = 'contains'", docId);
        if (links.isEmpty()) {
            return;
        }
        jdbcTemplate.batchUpdate(
                """
                INSERT INTO sdoc_link (uid, doc_id, link_type, from_unit, to_doc_uid, sort_key, mode,
                                       pinned_version_no, workspace_id)
                VALUES (?, ?, 'contains', '', ?, ?, ?, ?, ?)
                """,
                links,
                200,
                (ps, link) -> {
                    ps.setObject(1, link.uid());
                    ps.setLong(2, docId);
                    ps.setObject(3, link.toDocUid());
                    ps.setString(4, "%06d".formatted(link.order()));
                    ps.setString(5, link.mode());
                    if (link.pinnedVersionNo() == null) {
                        ps.setNull(6, Types.INTEGER);
                    } else {
                        ps.setInt(6, link.pinnedVersionNo());
                    }
                    if (workspaceId == null) {
                        ps.setNull(7, Types.BIGINT);
                    } else {
                        ps.setLong(7, workspaceId);
                    }
                });
    }

    public void upsertProjectionState(long docId, String projector, long versionId) {
        jdbcTemplate.update(
                """
                INSERT INTO sdoc_projection_state (doc_id, projector, projector_version, version_id)
                VALUES (?, ?, ?, ?)
                ON CONFLICT (doc_id, projector) DO UPDATE
                SET projector_version = EXCLUDED.projector_version, version_id = EXCLUDED.version_id,
                    update_time = CURRENT_TIMESTAMP
                """,
                docId,
                projector,
                PROJECTOR_VERSION,
                versionId);
    }

    // ---------------------------------------------------------------- outbox

    public void insertOutbox(long docId, Long versionId, String projector, String eventType) {
        jdbcTemplate.update(
                "INSERT INTO sdoc_outbox (doc_id, version_id, projector, event_type) VALUES (?, ?, ?, ?)",
                docId,
                versionId,
                projector,
                eventType);
    }

    /** 领取待处理事件：PENDING 到期，或 PROCESSING 租约到期（处理节点中途退出）。领取时把可领取时间推后作为租约，避免多节点重复处理。 */
    public List<DocOutboxEvent> claimOutbox(String projector, int limit, int leaseSeconds) {
        return jdbcTemplate.query(
                """
                UPDATE sdoc_outbox o
                SET status = 'PROCESSING', attempts = attempts + 1,
                    available_time = CURRENT_TIMESTAMP + (? * INTERVAL '1 second')
                FROM (
                    SELECT id FROM sdoc_outbox
                    WHERE projector = ? AND status IN ('PENDING', 'PROCESSING') AND available_time <= CURRENT_TIMESTAMP
                    ORDER BY id
                    FOR UPDATE SKIP LOCKED
                    LIMIT ?
                ) picked
                WHERE o.id = picked.id
                RETURNING o.id, o.doc_id, o.version_id, o.event_type, o.attempts
                """,
                (rs, rowNum) ->
                        new DocOutboxEvent(
                                rs.getLong("id"),
                                rs.getLong("doc_id"),
                                rs.getObject("version_id", Long.class),
                                rs.getString("event_type"),
                                rs.getInt("attempts")),
                leaseSeconds,
                projector,
                limit);
    }

    public void completeOutbox(long eventId) {
        jdbcTemplate.update(
                """
                UPDATE sdoc_outbox SET status = 'DONE', last_error = NULL, processed_time = CURRENT_TIMESTAMP
                WHERE id = ? AND status = 'PROCESSING'
                """,
                eventId);
    }

    /** 失败退避：1、2、4……分钟，最长 60 分钟；超过最大次数标记 DEAD。 */
    public void failOutbox(DocOutboxEvent event, String error, int maxAttempts) {
        var dead = event.attempts() >= maxAttempts;
        jdbcTemplate.update(
                """
                UPDATE sdoc_outbox
                SET status = ?, last_error = ?, available_time = CURRENT_TIMESTAMP + (? * INTERVAL '1 minute')
                WHERE id = ? AND status = 'PROCESSING'
                """,
                dead ? "DEAD" : "PENDING",
                truncate(error),
                Math.min(60, 1 << Math.min(event.attempts() - 1, 6)),
                event.id());
    }

    // ---------------------------------------------------------------- 工具

    private DocHeadRow mapHead(ResultSet rs, int rowNum) throws SQLException {
        return new DocHeadRow(
                rs.getLong("id"),
                rs.getObject("uid", UUID.class),
                rs.getString("short_code"),
                rs.getString("kind"),
                rs.getObject("type_uid", UUID.class),
                rs.getString("type_name"),
                rs.getString("title"),
                rs.getBoolean("builtin"),
                rs.getString("visibility"),
                rs.getString("status"),
                rs.getObject("org_id", Long.class),
                rs.getObject("workspace_id", Long.class),
                rs.getObject("owner_id", Long.class),
                rs.getObject("head_version_id", Long.class),
                rs.getObject("version_no", Integer.class),
                rs.getObject("builtin_revision", Integer.class));
    }

    private static UUID tryParseUid(String ref) {
        try {
            return UUID.fromString(ref);
        } catch (IllegalArgumentException e) {
            return null;
        }
    }

    private static String uuidArray(Collection<UUID> uids) {
        var joined = new StringBuilder("{");
        for (var uid : uids) {
            if (joined.length() > 1) {
                joined.append(',');
            }
            joined.append(uid);
        }
        return joined.append('}').toString();
    }

    /** PostgreSQL 数组字面量：每个元素加双引号，转义反斜杠与双引号。 */
    static String textArrayLiteral(List<String> values) {
        var out = new StringBuilder("{");
        for (var i = 0; i < values.size(); i++) {
            if (i > 0) {
                out.append(',');
            }
            out.append('"')
                    .append(values.get(i).replace("\\", "\\\\").replace("\"", "\\\""))
                    .append('"');
        }
        return out.append('}').toString();
    }

    private static String truncate(String value) {
        if (value == null) {
            return null;
        }
        return value.length() <= 1000 ? value : value.substring(0, 1000);
    }

    /**
     * 锁定后的文档头。
     *
     * @param id 内部 id
     * @param kind 种类
     * @param headVersionId 当前版本 id
     * @param maxVersionNo 已有最大版本号，无版本为 0
     */
    public record DocHeadLock(long id, String kind, Long headVersionId, int maxVersionNo) {}

    /**
     * 节点投影的文档行。
     *
     * @param kind 种类
     * @param typeId 业务类型
     * @param defKey 定义文档的键
     * @param title 标题
     * @param summary 摘要
     * @param icon 图标
     * @param tags 标签
     * @param fieldsJson 字段值 JSON
     * @param visibility 可见性
     * @param builtin 是否内置
     * @param orgId 组织
     * @param workspaceId 工作区
     * @param ownerId 所有者
     */
    public record DocNodeRow(
            String kind,
            Long typeId,
            String defKey,
            String title,
            String summary,
            String icon,
            List<String> tags,
            String fieldsJson,
            String visibility,
            boolean builtin,
            Long orgId,
            Long workspaceId,
            Long ownerId) {}
}
