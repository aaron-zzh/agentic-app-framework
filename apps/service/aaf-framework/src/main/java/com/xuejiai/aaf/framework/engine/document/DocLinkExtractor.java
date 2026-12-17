package com.xuejiai.aaf.framework.engine.document;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

import com.xuejiai.aaf.common.exception.BusinessException;
import com.xuejiai.aaf.common.exception.GlobalErrorCode;

import lombok.RequiredArgsConstructor;

/**
 * 从文档抽取当前关系，并在 PostgreSQL 中判定包含环与逻辑深度。
 *
 * <p>本步只抽取元数据 {@code contains}；refers、uses、uses_widget、about、mentions 等随后续任务补齐。
 */
@Component
@RequiredArgsConstructor
public class DocLinkExtractor {

    /**
     * 包含关系的逻辑深度上限：按包含边计，经过本文档的最长包含链（向上 + 向下）至多 5 条边， 即最上层文档之下至多再嵌套 5 层子文档（领域模型「组合约束」：逻辑嵌套深度不超过 5）。
     */
    public static final int MAX_CONTAINS_DEPTH = 5;

    static final String LINK_CONTAINS = "contains";

    private final JdbcTemplate jdbcTemplate;

    /**
     * 抽取 contains：每项可为子文档 uid 字符串（软链接），或 {@code {doc, version}}（有 version 为硬链接）；同一子文档只保留第一次出现；
     * 指向自身视为环。
     */
    public List<DocContainsLink> extractContains(UUID docUid, Object contains) {
        if (!(contains instanceof List<?> items)) {
            return List.of();
        }
        var seen = new LinkedHashSet<UUID>();
        var links = new ArrayList<DocContainsLink>(items.size());
        for (var item : items) {
            UUID child;
            Integer pinned = null;
            if (item instanceof String s) {
                child = parseUid(s);
            } else if (item instanceof Map<?, ?> ref && ref.get("doc") instanceof String s) {
                child = parseUid(s);
                if (ref.get("version") instanceof Number n) {
                    pinned = n.intValue();
                }
            } else {
                throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "contains 项格式非法: " + item);
            }
            if (child.equals(docUid)) {
                throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "文档不能包含自身");
            }
            if (!seen.add(child)) {
                continue;
            }
            links.add(
                    new DocContainsLink(
                            linkUid(docUid, child),
                            child,
                            links.size(),
                            pinned == null ? "SOFT" : "HARD",
                            pinned));
        }
        return links;
    }

    /**
     * 本文档的 contains 关系写入 sdoc_link 后（同一事务内）调用：沿 contains 向下找回到本文档的路径即为环；向上的最长链加向下的最长链超过上限即为过深。
     *
     * <p>递归带路径数组防环，并以上限 + 1 截断，查询量与深度上限成正比；子文档尚未入库时不参与判定。
     */
    public void checkContainment(long docId) {
        var down =
                jdbcTemplate.queryForMap(
                        """
                        WITH RECURSIVE down (doc_id, depth, path, cyclic) AS (
                            SELECT ?::bigint, 0, ARRAY[?::bigint], FALSE
                            UNION ALL
                            SELECT child.id, down.depth + 1, down.path || child.id, child.id = ANY(down.path)
                            FROM down
                            JOIN sdoc_link l ON l.doc_id = down.doc_id AND l.link_type = 'contains'
                            JOIN sdoc_doc child ON child.uid = l.to_doc_uid AND child.deleted = FALSE
                            WHERE NOT down.cyclic AND down.depth <= ?
                        )
                        SELECT COALESCE(MAX(depth), 0) AS max_depth, COALESCE(BOOL_OR(cyclic), FALSE) AS cyclic
                        FROM down
                        """,
                        docId,
                        docId,
                        MAX_CONTAINS_DEPTH);
        if (Boolean.TRUE.equals(down.get("cyclic"))) {
            throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "包含关系成环");
        }
        var up =
                jdbcTemplate.queryForObject(
                        """
                        WITH RECURSIVE up (doc_id, depth, path) AS (
                            SELECT ?::bigint, 0, ARRAY[?::bigint]
                            UNION ALL
                            SELECT l.doc_id, up.depth + 1, up.path || l.doc_id
                            FROM up
                            JOIN sdoc_doc cur ON cur.id = up.doc_id
                            JOIN sdoc_link l ON l.to_doc_uid = cur.uid AND l.link_type = 'contains'
                            JOIN sdoc_doc parent ON parent.id = l.doc_id AND parent.deleted = FALSE
                            WHERE NOT (l.doc_id = ANY(up.path)) AND up.depth <= ?
                        )
                        SELECT COALESCE(MAX(depth), 0) FROM up
                        """,
                        Integer.class,
                        docId,
                        docId,
                        MAX_CONTAINS_DEPTH);
        var downDepth = ((Number) down.get("max_depth")).intValue();
        var upDepth = up == null ? 0 : up;
        var total = downDepth + upDepth;
        if (total > MAX_CONTAINS_DEPTH) {
            throw new BusinessException(
                    GlobalErrorCode.BAD_REQUEST,
                    "包含层级超过 "
                            + MAX_CONTAINS_DEPTH
                            + " 层（上 "
                            + upDepth
                            + " 层，下 "
                            + downDepth
                            + " 层）");
        }
    }

    /** 关系 uid 由内容派生：同一父子对在任何环境、任何版本中都相同（名字型 UUID）。 */
    static UUID linkUid(UUID docUid, UUID childUid) {
        return UUID.nameUUIDFromBytes(
                (LINK_CONTAINS + "|" + docUid + "|" + childUid).getBytes(StandardCharsets.UTF_8));
    }

    private static UUID parseUid(String value) {
        try {
            return UUID.fromString(value.trim());
        } catch (IllegalArgumentException e) {
            throw new BusinessException(
                    GlobalErrorCode.BAD_REQUEST, "contains 中的文档 uid 非法: " + value);
        }
    }
}
