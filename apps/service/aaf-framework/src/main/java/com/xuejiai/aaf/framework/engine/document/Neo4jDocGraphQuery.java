package com.xuejiai.aaf.framework.engine.document;

import java.util.Map;
import java.util.UUID;

import org.neo4j.driver.Driver;
import org.springframework.stereotype.Component;

import com.xuejiai.aaf.common.exception.BusinessException;
import com.xuejiai.aaf.common.exception.GlobalErrorCode;

import lombok.RequiredArgsConstructor;

/** {@link DocGraphQuery} 的 Neo4j 实现。 */
@Component
@RequiredArgsConstructor
public class Neo4jDocGraphQuery implements DocGraphQuery {

    private final Driver driver;

    @Override
    public DocComposition composition(UUID docUid, int depth) {
        if (depth < 1 || depth > DocLinkExtractor.MAX_CONTAINS_DEPTH) {
            throw new BusinessException(
                    GlobalErrorCode.BAD_REQUEST,
                    "组合树深度须在 1-" + DocLinkExtractor.MAX_CONTAINS_DEPTH + " 之间");
        }
        // 变长关系的上界无法参数化，depth 已校验为 1-5 的整数后拼入
        var cypher =
                """
                MATCH p = (:SdocNode {uid: $uid})-[:CONTAINS*1..%d]->(:SdocNode)
                WITH nodes(p) AS ns, relationships(p) AS rels
                RETURN ns[size(ns) - 1].uid AS uid, ns[size(ns) - 2].uid AS parentUid,
                       size(rels) AS depth, rels[size(rels) - 1].order AS ord
                ORDER BY depth, parentUid, ord
                """
                        .formatted(depth);
        try (var session = driver.session()) {
            var entries =
                    session.run(cypher, Map.of("uid", docUid.toString()))
                            .list(
                                    record ->
                                            new DocComposition.Entry(
                                                    UUID.fromString(record.get("uid").asString()),
                                                    UUID.fromString(
                                                            record.get("parentUid").asString()),
                                                    record.get("depth").asInt(),
                                                    record.get("ord").isNull()
                                                            ? 0
                                                            : record.get("ord").asInt()));
            return new DocComposition(docUid, depth, entries);
        }
    }
}
