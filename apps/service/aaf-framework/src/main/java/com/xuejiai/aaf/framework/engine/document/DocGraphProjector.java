package com.xuejiai.aaf.framework.engine.document;

import java.time.Duration;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import org.neo4j.driver.Driver;
import org.neo4j.driver.exceptions.ServiceUnavailableException;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;

/**
 * 文档关系图的 Neo4j 投影：消费 {@code sdoc_outbox}（projector = graph），以文档为单位整体替换，一个 Neo4j 事务。
 *
 * <p>沿用知识库 {@code KnowledgeGraphProjectionService} 的做法：定时轮询 outbox、Neo4j 不可用时暂停并定期探测、失败退避重试；Neo4j
 * 只是可重建的投影，不可用不影响 PostgreSQL 写入与启动。
 *
 * <p>本步投影文档节点（{@code :SdocNode} 加种类标签）与 {@code CONTAINS} 边；DERIVED_FROM、OF_TYPE、单元节点等随后续任务补齐。
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class DocGraphProjector {

    private static final Duration CONNECTIVITY_RETRY_DELAY = Duration.ofMinutes(1);
    private static final int BATCH_SIZE = 100;
    private static final int LEASE_SECONDS = 300;
    private static final int MAX_ATTEMPTS = 8;

    /** 种类 → 标签；标签无法参数化，只用白名单拼入 Cypher。 */
    private static final Map<String, String> KIND_LABELS =
            Map.of(
                    "document", "Document",
                    "template", "Template",
                    "space", "Space",
                    "knowledge", "Knowledge",
                    "annotation", "Annotation",
                    "widget", "Widget",
                    "plugin", "Plugin",
                    "type", "Type");

    private final Driver driver;
    private final DocStore store;

    private volatile boolean neo4jAvailable;
    private volatile long nextConnectivityProbeNanos;
    private volatile boolean unavailableWarningLogged;

    @Scheduled(fixedDelayString = "${aaf.sdoc.graph.outbox-delay-ms:5000}")
    public void projectPending() {
        if (!isNeo4jAvailable()) {
            return;
        }
        for (var event :
                store.claimOutbox(DocVersionWriter.PROJECTOR_GRAPH, BATCH_SIZE, LEASE_SECONDS)) {
            if (!neo4jAvailable) {
                store.failOutbox(event, "Neo4j 不可用", MAX_ATTEMPTS);
                continue;
            }
            try {
                project(event);
                store.completeOutbox(event.id());
            } catch (RuntimeException failure) {
                store.failOutbox(event, failure.getMessage(), MAX_ATTEMPTS);
                if (causedByServiceUnavailable(failure)) {
                    pauseProjection(failure);
                } else {
                    log.warn("文档图投影失败，outboxId={} docId={}", event.id(), event.docId(), failure);
                }
            }
        }
    }

    private void project(DocOutboxEvent event) {
        var head = store.findHeadById(event.docId());
        if (head.isEmpty() || "DELETE".equals(event.eventType())) {
            // 软删除后文档头查不到，按 id 取 uid（不论是否已删除）
            var uid =
                    head.map(DocHeadRow::uid)
                            .or(() -> store.findUidIncludingDeleted(event.docId()))
                            .map(Object::toString)
                            .orElse(null);
            deleteDocument(event.docId(), uid);
            return;
        }
        var doc = head.get();
        if (doc.versionNo() == null) {
            return;
        }
        var uid = doc.uid().toString();
        try (var session = driver.session();
                var tx = session.beginTransaction()) {
            var projected =
                    tx.run(
                                    "MATCH (n:SdocNode {uid: $uid}) RETURN n.projectedVersionNo AS v",
                                    Map.of("uid", uid))
                            .list(record -> record.get("v"));
            if (!projected.isEmpty()
                    && !projected.getFirst().isNull()
                    && projected.getFirst().asInt() >= doc.versionNo()
                    && !"REBUILD".equals(event.eventType())) {
                // 已投影到不小于本次的版本：整体跳过（幂等）
                tx.rollback();
                return;
            }
            var props = new HashMap<String, Object>();
            props.put("uid", uid);
            props.put("shortCode", doc.shortCode());
            props.put("kind", doc.kind());
            props.put("typeUid", doc.typeUid() == null ? null : doc.typeUid().toString());
            props.put("title", doc.title());
            props.put("builtin", doc.builtin());
            props.put("visibility", doc.visibility());
            props.put("workspaceId", doc.workspaceId());
            props.put("versionNo", doc.versionNo());
            var label = KIND_LABELS.get(doc.kind());
            tx.run(
                            """
                            MERGE (n:SdocNode {uid: $uid})
                            SET %s n.shortCode = $shortCode, n.kind = $kind, n.typeUid = $typeUid, n.docUid = $uid,
                                n.title = $title, n.builtin = $builtin, n.visibility = $visibility,
                                n.workspaceId = $workspaceId, n.projectedVersionNo = $versionNo
                            """
                                    .formatted(label == null ? "" : "n:" + label + ","),
                            props)
                    .consume();
            tx.run(
                            "MATCH (:SdocNode {uid: $uid})-[old:CONTAINS]->() DELETE old",
                            Map.of("uid", uid))
                    .consume();
            var children = new ArrayList<Map<String, Object>>();
            for (var link : store.findContainsLinks(event.docId())) {
                var child = new HashMap<String, Object>();
                child.put("uid", link.toDocUid().toString());
                child.put("order", link.order());
                child.put("mode", link.mode());
                child.put("pinnedVersion", link.pinnedVersionNo());
                children.add(child);
            }
            if (!children.isEmpty()) {
                // 子文档尚未投影时先建只有 uid 的占位节点，子文档投影时补齐属性
                tx.run(
                                """
                                MATCH (n:SdocNode {uid: $uid})
                                UNWIND $children AS child
                                MERGE (c:SdocNode {uid: child.uid})
                                CREATE (n)-[:CONTAINS {order: child.order, mode: child.mode,
                                                       pinnedVersion: child.pinnedVersion}]->(c)
                                """,
                                Map.of("uid", uid, "children", children))
                        .consume();
            }
            tx.commit();
        }
        store.upsertProjectionState(
                event.docId(), DocVersionWriter.PROJECTOR_GRAPH, doc.headVersionId());
    }

    /** 文档已删除：删去节点发出的边；仍被其他文档包含时保留为占位节点，否则删除节点。 */
    private void deleteDocument(long docId, String uid) {
        if (uid == null) {
            log.debug("文档已不存在，跳过图投影 docId={}", docId);
            return;
        }
        try (var session = driver.session()) {
            session.run(
                            """
                            MATCH (n:SdocNode {uid: $uid})
                            OPTIONAL MATCH (n)-[old:CONTAINS]->()
                            DELETE old
                            WITH DISTINCT n
                            WHERE NOT EXISTS { ()-->(n) }
                            DELETE n
                            """,
                            Map.of("uid", uid))
                    .consume();
        }
    }

    private boolean isNeo4jAvailable() {
        if (neo4jAvailable) {
            return true;
        }
        var now = System.nanoTime();
        if (now - nextConnectivityProbeNanos < 0) {
            return false;
        }
        try {
            driver.verifyConnectivity();
            ensureSchema();
            neo4jAvailable = true;
            nextConnectivityProbeNanos = 0;
            if (unavailableWarningLogged) {
                log.info("Neo4j 连接已恢复，继续文档图投影");
                unavailableWarningLogged = false;
            }
            return true;
        } catch (RuntimeException failure) {
            pauseProjection(failure);
            return false;
        }
    }

    /** 图约束与索引（document-tech.md「Neo4j 图模型」）；幂等。 */
    private void ensureSchema() {
        try (var session = driver.session()) {
            for (var statement :
                    List.of(
                            "CREATE CONSTRAINT sdoc_node_uid IF NOT EXISTS FOR (n:SdocNode) REQUIRE n.uid IS UNIQUE",
                            "CREATE INDEX sdoc_node_doc IF NOT EXISTS FOR (n:SdocNode) ON (n.docUid)",
                            "CREATE INDEX sdoc_node_type IF NOT EXISTS FOR (n:SdocNode) ON (n.typeUid)",
                            "CREATE INDEX sdoc_node_ws IF NOT EXISTS FOR (n:SdocNode) ON (n.workspaceId)")) {
                session.run(statement).consume();
            }
        }
    }

    private void pauseProjection(RuntimeException failure) {
        neo4jAvailable = false;
        nextConnectivityProbeNanos = System.nanoTime() + CONNECTIVITY_RETRY_DELAY.toNanos();
        if (!unavailableWarningLogged) {
            log.warn(
                    "Neo4j 不可用，文档图投影已暂停，将在 {} 秒后重新探测：{}",
                    CONNECTIVITY_RETRY_DELAY.toSeconds(),
                    failure.getMessage());
            unavailableWarningLogged = true;
        }
    }

    private boolean causedByServiceUnavailable(Throwable failure) {
        var current = failure;
        while (current != null) {
            if (current instanceof ServiceUnavailableException) {
                return true;
            }
            current = current.getCause();
        }
        return false;
    }
}
