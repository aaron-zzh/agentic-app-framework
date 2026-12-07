package com.xuejiai.aaf.framework.engine.knowledge.trusted;

import java.time.Duration;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import org.neo4j.driver.Driver;
import org.neo4j.driver.exceptions.ServiceUnavailableException;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

import com.xuejiai.aaf.framework.engine.knowledge.trusted.KnowledgeSearchContracts.SourceFilters;
import com.xuejiai.aaf.framework.engine.knowledge.trusted.TrustedKnowledgeStore.FactProjection;
import com.xuejiai.aaf.framework.engine.knowledge.trusted.TrustedKnowledgeStore.OutboxEvent;
import com.xuejiai.aaf.framework.messaging.event.SysEventPublisher;
import com.xuejiai.aaf.framework.org.OrgContext;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;

/** Neo4j 只读加速投影；事实修改必须先写 PostgreSQL。 */
@Slf4j
@Service
@RequiredArgsConstructor
public class KnowledgeGraphProjectionService {

    private static final Duration CONNECTIVITY_RETRY_DELAY = Duration.ofMinutes(1);

    /** 图投影完成事件，前端据此刷新知识图谱。 */
    private static final String GRAPH_PROJECTED_EVENT = "knowledge.graph.projected";

    private final Driver driver;
    private final TrustedKnowledgeStore store;
    private final SysEventPublisher eventPublisher;

    private volatile boolean neo4jAvailable;
    private volatile long nextConnectivityProbeNanos;
    private volatile boolean unavailableWarningLogged;

    @Scheduled(fixedDelayString = "${aaf.knowledge.graph.outbox-delay-ms:5000}")
    public void projectPending() {
        if (!isNeo4jAvailable()) {
            return;
        }
        var projectedKnowledgeBaseIds = new LinkedHashSet<Long>();
        for (var event : store.claimOutbox(100)) {
            if (!neo4jAvailable) {
                store.failOutbox(event, "Neo4j 不可用");
                continue;
            }
            try {
                project(event);
                store.completeOutbox(event);
                projectedKnowledgeBaseIds.add(event.knowledgeBaseId());
            } catch (RuntimeException failure) {
                store.failOutbox(event, failure.getMessage());
                if (causedByServiceUnavailable(failure)) {
                    pauseProjection(failure);
                } else {
                    log.warn("知识图投影失败，eventId={}", event.eventId(), failure);
                }
            }
        }
        projectedKnowledgeBaseIds.forEach(
                knowledgeBaseId -> {
                    markCommunityStale(knowledgeBaseId);
                    notifyGraphProjected(knowledgeBaseId);
                });
    }

    /** 图已变化：写社区待重算标记（仅已开启社区的库），由社区调度防抖并确认投影追平后重算。失败不影响投影结果。 */
    private void markCommunityStale(Long knowledgeBaseId) {
        try {
            store.markCommunityStale(knowledgeBaseId);
        } catch (RuntimeException failure) {
            log.warn("写社区待重算标记失败，knowledgeBaseId={}", knowledgeBaseId, failure);
        }
    }

    /**
     * 图投影写入 Neo4j 后通知知识库所有者刷新图谱；文档完成事件早于投影，前端仅靠它拿到的是空图。
     *
     * <p>仅作变化通知，不含业务数据；发布失败不影响投影结果。
     */
    private void notifyGraphProjected(Long knowledgeBaseId) {
        try {
            store.knowledgeBaseOwnerId(knowledgeBaseId)
                    .ifPresent(
                            ownerId ->
                                    OrgContext.runIgnoring(
                                            () ->
                                                    eventPublisher.publish(
                                                            ownerId,
                                                            GRAPH_PROJECTED_EVENT,
                                                            Map.of(
                                                                    "knowledgeBaseId",
                                                                    knowledgeBaseId),
                                                            Map.of())));
        } catch (RuntimeException failure) {
            log.warn("知识图投影完成事件发布失败，knowledgeBaseId={}", knowledgeBaseId, failure);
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
            ensureIndexes();
            neo4jAvailable = true;
            nextConnectivityProbeNanos = 0;
            if (unavailableWarningLogged) {
                log.info("Neo4j 连接已恢复，继续知识图投影");
                unavailableWarningLogged = false;
            }
            return true;
        } catch (RuntimeException failure) {
            pauseProjection(failure);
            return false;
        }
    }

    /** Neo4j 由不可用转为可用时建立类型与关系类型属性索引；幂等，供按类型与关系类型查询。 */
    private void ensureIndexes() {
        try (var session = driver.session()) {
            session.run(
                            "CREATE INDEX knowledge_entity_type_id IF NOT EXISTS"
                                    + " FOR (entity:KnowledgeEntity) ON (entity.typeId)")
                    .consume();
            session.run(
                            "CREATE INDEX knowledge_fact_relation_type_id IF NOT EXISTS"
                                    + " FOR ()-[fact:FACT]-() ON (fact.relationTypeId)")
                    .consume();
        }
    }

    private void pauseProjection(RuntimeException failure) {
        neo4jAvailable = false;
        nextConnectivityProbeNanos = System.nanoTime() + CONNECTIVITY_RETRY_DELAY.toNanos();
        if (!unavailableWarningLogged) {
            log.warn(
                    "Neo4j 不可用，知识图投影已暂停，将在 {} 秒后重新探测：{}",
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

    /**
     * 直接命中事实优先；有剩余额度时扩展其端点的相邻事实，形成最多二跳的证据候选。
     *
     * <p>只按实体名命中：短 predicate（如"是""包括"）几乎出现在任何查询中，单独命中会引入大量无关边；单字实体名同理。predicate
     * 仅在实体已命中时参与排序。截断前按主客体都命中、predicate 命中、命中实体名总长度排序，相关性高的事实优先保留。
     */
    public Set<String> searchFactKeys(
            String query, Set<UUID> authorizedKnowledgeBaseIds, SourceFilters filters, int limit) {
        if (authorizedKnowledgeBaseIds.isEmpty() || limit <= 0) {
            return Set.of();
        }
        var directCypher =
                """
                MATCH (subject:KnowledgeEntity)-[fact:FACT]->(object:KnowledgeEntity)
                WHERE subject.knowledgeBaseId IN $knowledgeBaseIds
                  AND object.knowledgeBaseId IN $knowledgeBaseIds
                  AND (size($sourceTypes) = 0 OR any(value IN fact.sourceTypes WHERE value IN $sourceTypes))
                  AND (size($sourceKeys) = 0 OR any(value IN fact.sourceKeys WHERE value IN $sourceKeys))
                  AND (size($documentIds) = 0 OR any(value IN fact.documentIds WHERE value IN $documentIds))
                WITH subject, fact, object,
                     size(subject.name) >= 2 AND toLower($query) CONTAINS toLower(subject.name) AS subjectHit,
                     size(object.name) >= 2 AND toLower($query) CONTAINS toLower(object.name) AS objectHit
                WHERE subjectHit OR objectHit
                WITH fact,
                     CASE WHEN subjectHit AND objectHit THEN 1 ELSE 0 END AS bothHit,
                     CASE WHEN size(fact.predicate) >= 2
                               AND toLower($query) CONTAINS toLower(fact.predicate)
                          THEN 1 ELSE 0 END AS predicateHit,
                     CASE WHEN subjectHit THEN size(subject.name) ELSE 0 END
                       + CASE WHEN objectHit THEN size(object.name) ELSE 0 END AS matchedLength
                RETURN DISTINCT fact.factKey AS factKey, bothHit, predicateHit, matchedLength
                ORDER BY bothHit DESC, predicateHit DESC, matchedLength DESC, factKey
                LIMIT $limit
                """;
        var knowledgeBaseIds =
                authorizedKnowledgeBaseIds.stream().map(UUID::toString).sorted().toList();
        var sourceTypes = filters.sourceTypes().stream().sorted().toList();
        var sourceKeys = filters.sourceKeys().stream().sorted().toList();
        var documentIds = filters.documentIds().stream().map(UUID::toString).sorted().toList();
        try (var session = driver.session()) {
            var directFactKeys =
                    session.run(
                                    directCypher,
                                    Map.of(
                                            "knowledgeBaseIds",
                                            knowledgeBaseIds,
                                            "query",
                                            query,
                                            "sourceTypes",
                                            sourceTypes,
                                            "sourceKeys",
                                            sourceKeys,
                                            "documentIds",
                                            documentIds,
                                            "limit",
                                            limit))
                            .list(record -> record.get("factKey").asString());
            if (directFactKeys.isEmpty() || directFactKeys.size() >= limit) {
                return Set.copyOf(directFactKeys);
            }

            var relatedCypher =
                    """
                    MATCH (source:KnowledgeEntity)-[direct:FACT]->(target:KnowledgeEntity)
                    WHERE direct.factKey IN $directFactKeys
                      AND source.knowledgeBaseId IN $knowledgeBaseIds
                      AND target.knowledgeBaseId IN $knowledgeBaseIds
                    WITH collect(DISTINCT source) + collect(DISTINCT target) AS anchors
                    UNWIND anchors AS anchor
                    MATCH (anchor)-[related:FACT]-(neighbor:KnowledgeEntity)
                    WHERE anchor.knowledgeBaseId IN $knowledgeBaseIds
                      AND neighbor.knowledgeBaseId IN $knowledgeBaseIds
                      AND NOT (related.factKey IN $directFactKeys)
                      AND (size($sourceTypes) = 0 OR any(value IN related.sourceTypes WHERE value IN $sourceTypes))
                      AND (size($sourceKeys) = 0 OR any(value IN related.sourceKeys WHERE value IN $sourceKeys))
                      AND (size($documentIds) = 0 OR any(value IN related.documentIds WHERE value IN $documentIds))
                    RETURN DISTINCT related.factKey AS factKey, related.confidence AS confidence
                    ORDER BY confidence DESC, factKey
                    LIMIT $limit
                    """;
            var remaining = limit - directFactKeys.size();
            var relatedFactKeys =
                    session.run(
                                    relatedCypher,
                                    Map.of(
                                            "knowledgeBaseIds",
                                            knowledgeBaseIds,
                                            "directFactKeys",
                                            directFactKeys,
                                            "sourceTypes",
                                            sourceTypes,
                                            "sourceKeys",
                                            sourceKeys,
                                            "documentIds",
                                            documentIds,
                                            "limit",
                                            remaining))
                            .list(record -> record.get("factKey").asString());
            var result = new LinkedHashSet<String>(directFactKeys.size() + relatedFactKeys.size());
            result.addAll(directFactKeys);
            result.addAll(relatedFactKeys);
            return Set.copyOf(result);
        }
    }

    public void rebuild(UUID knowledgeBaseId, String requestKey) {
        var rebuild = store.beginGraphRebuild(knowledgeBaseId, requestKey);
        if (!rebuild.execute()) {
            return;
        }
        try {
            try (var session = driver.session()) {
                session.run(
                                "MATCH (entity:KnowledgeEntity {knowledgeBaseId: $knowledgeBaseId}) DETACH DELETE entity",
                                Map.of("knowledgeBaseId", knowledgeBaseId.toString()))
                        .consume();
            }
            for (var factId : store.currentFactIds(knowledgeBaseId)) {
                store.currentFactProjection(factId).ifPresent(this::projectFact);
            }
            var expectedFacts = Set.copyOf(store.currentFactIds(knowledgeBaseId));
            var expectedEntities = store.currentEntityIds(knowledgeBaseId);
            var actualFacts = projectedFactIds(knowledgeBaseId);
            var actualEntities = projectedEntityIds(knowledgeBaseId);
            var matched =
                    expectedFacts.equals(actualFacts) && expectedEntities.equals(actualEntities);
            if (!store.completeGraphRebuild(
                    rebuild, matched, matched ? null : "Neo4j 与 PostgreSQL 当前实体/事实集合不一致")) {
                log.warn(
                        "知识图投影重建未收敛，knowledgeBaseId={}, requestKey={}",
                        knowledgeBaseId,
                        requestKey);
                return;
            }
            markCommunityStale(rebuild.snapshot().knowledgeBaseId());
            log.info("知识图投影重建完成，knowledgeBaseId={}, requestKey={}", knowledgeBaseId, requestKey);
        } catch (RuntimeException failure) {
            store.completeGraphRebuild(rebuild, false, failure.getMessage());
            throw failure;
        }
    }

    private Set<UUID> projectedFactIds(UUID knowledgeBaseId) {
        try (var session = driver.session()) {
            return Set.copyOf(
                    session.run(
                                    """
                                    MATCH (:KnowledgeEntity {knowledgeBaseId: $knowledgeBaseId})
                                          -[fact:FACT]->
                                          (:KnowledgeEntity {knowledgeBaseId: $knowledgeBaseId})
                                    RETURN DISTINCT fact.id AS id ORDER BY id
                                    """,
                                    Map.of("knowledgeBaseId", knowledgeBaseId.toString()))
                            .list(record -> UUID.fromString(record.get("id").asString())));
        }
    }

    private Set<UUID> projectedEntityIds(UUID knowledgeBaseId) {
        try (var session = driver.session()) {
            return Set.copyOf(
                    session.run(
                                    """
                                    MATCH (entity:KnowledgeEntity {knowledgeBaseId: $knowledgeBaseId})
                                    RETURN DISTINCT entity.id AS id ORDER BY id
                                    """,
                                    Map.of("knowledgeBaseId", knowledgeBaseId.toString()))
                            .list(record -> UUID.fromString(record.get("id").asString())));
        }
    }

    private void project(OutboxEvent event) {
        switch (event.eventType()) {
            // 事实仍有启用的当前证据则刷新；否则（如证据所在分块被停用）从图中删除
            case "FACT_UPSERT" ->
                    store.currentFactProjection(event.aggregateId())
                            .ifPresentOrElse(
                                    this::projectFact,
                                    () -> deleteFacts(List.of(event.aggregateId())));
            case "DOCUMENT_REVOKED" -> deleteRun(event.runId());
            default -> throw new IllegalArgumentException("未知知识图投影事件: " + event.eventType());
        }
    }

    private void projectFact(FactProjection fact) {
        // 事实键变化（如回填改写关系类型或端点）后，同一事实 id 的旧边先删除再 MERGE
        var cypher =
                """
                OPTIONAL MATCH ()-[stale:FACT {id: $factId}]->()
                WHERE stale.factKey <> $factKey
                DELETE stale
                WITH count(*) AS ignored
                MERGE (subject:KnowledgeEntity {id: $subjectId})
                SET subject.knowledgeBaseId = $knowledgeBaseId,
                    subject.name = $subjectName,
                    subject.type = $subjectType,
                    subject.typeId = $subjectTypeId,
                    subject.typeName = $subjectTypeName,
                    subject.description = $subjectDescription
                MERGE (object:KnowledgeEntity {id: $objectId})
                SET object.knowledgeBaseId = $knowledgeBaseId,
                    object.name = $objectName,
                    object.type = $objectType,
                    object.typeId = $objectTypeId,
                    object.typeName = $objectTypeName,
                    object.description = $objectDescription
                MERGE (subject)-[relation:FACT {factKey: $factKey}]->(object)
                SET relation.id = $factId,
                    relation.predicate = $predicate,
                    relation.relationCode = $relationCode,
                    relation.relationTypeId = $relationTypeId,
                    relation.confidence = $confidence,
                    relation.evidenceIds = $evidenceIds,
                    relation.sourceTypes = $sourceTypes,
                    relation.sourceKeys = $sourceKeys,
                    relation.documentIds = $documentIds
                """;
        try (var session = driver.session()) {
            session.run(
                            cypher,
                            Map.ofEntries(
                                    Map.entry("subjectId", fact.subject().id().toString()),
                                    Map.entry("objectId", fact.object().id().toString()),
                                    Map.entry("knowledgeBaseId", fact.knowledgeBaseId().toString()),
                                    Map.entry("subjectName", fact.subject().name()),
                                    Map.entry("subjectType", fact.subject().type()),
                                    Map.entry("subjectTypeId", fact.subject().typeId().toString()),
                                    Map.entry("subjectTypeName", fact.subject().typeName()),
                                    Map.entry(
                                            "subjectDescription",
                                            text(fact.subject().description())),
                                    Map.entry("objectName", fact.object().name()),
                                    Map.entry("objectType", fact.object().type()),
                                    Map.entry("objectTypeId", fact.object().typeId().toString()),
                                    Map.entry("objectTypeName", fact.object().typeName()),
                                    Map.entry(
                                            "objectDescription", text(fact.object().description())),
                                    Map.entry("factKey", fact.factKey()),
                                    Map.entry("factId", fact.factId().toString()),
                                    Map.entry("predicate", fact.predicate()),
                                    Map.entry("relationCode", fact.relationCode()),
                                    Map.entry("relationTypeId", fact.relationTypeId().toString()),
                                    Map.entry("confidence", fact.confidence()),
                                    Map.entry(
                                            "evidenceIds",
                                            fact.evidenceIds().stream()
                                                    .map(UUID::toString)
                                                    .sorted()
                                                    .toList()),
                                    Map.entry(
                                            "sourceTypes",
                                            fact.sourceTypes().stream().sorted().toList()),
                                    Map.entry(
                                            "sourceKeys",
                                            fact.sourceKeys().stream().sorted().toList()),
                                    Map.entry(
                                            "documentIds",
                                            fact.documentIds().stream()
                                                    .map(UUID::toString)
                                                    .sorted()
                                                    .toList())))
                    .consume();
        }
    }

    private void deleteRun(UUID runId) {
        if (runId == null) {
            return;
        }
        deleteFacts(store.currentFactIdsForRunExclusion(runId));
    }

    /** 删除指定事实边，并清理不再有任何关系的实体节点。 */
    private void deleteFacts(List<UUID> factIds) {
        try (var session = driver.session()) {
            session.run(
                            """
                            MATCH ()-[relation:FACT]->()
                            WHERE relation.id IN $factIds
                            DELETE relation
                            """,
                            Map.of("factIds", factIds.stream().map(UUID::toString).toList()))
                    .consume();
            session.run("MATCH (entity:KnowledgeEntity) WHERE NOT (entity)--() DELETE entity")
                    .consume();
        }
    }

    private String text(String value) {
        return value == null ? "" : value;
    }
}
