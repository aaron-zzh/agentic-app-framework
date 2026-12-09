package com.xuejiai.aaf.framework.engine.knowledge.community;

import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;
import java.util.UUID;

import org.neo4j.driver.Driver;
import org.neo4j.driver.Session;
import org.neo4j.driver.Value;
import org.neo4j.driver.exceptions.ClientException;
import org.neo4j.driver.exceptions.ServiceUnavailableException;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

import com.xuejiai.aaf.framework.engine.knowledge.community.CommunityContracts.CommunityRunResult;
import com.xuejiai.aaf.framework.engine.knowledge.community.CommunityContracts.CommunityRunResult.Outcome;
import com.xuejiai.aaf.framework.engine.knowledge.community.KnowledgeCommunityStore.BuildTarget;
import com.xuejiai.aaf.framework.engine.knowledge.community.KnowledgeCommunityStore.CommunityChunkRow;
import com.xuejiai.aaf.framework.engine.knowledge.community.KnowledgeCommunityStore.CommunityKey;
import com.xuejiai.aaf.framework.engine.knowledge.community.KnowledgeCommunityStore.EntityCommunityRow;
import com.xuejiai.aaf.framework.engine.knowledge.community.KnowledgeCommunityStore.FactEvidence;
import com.xuejiai.aaf.framework.engine.knowledge.community.KnowledgeCommunityStore.MembershipRow;
import com.xuejiai.aaf.framework.engine.knowledge.trusted.TrustedKnowledgeStore;
import com.xuejiai.aaf.framework.engine.lease.DistributedLeasePort;
import com.xuejiai.aaf.framework.engine.lease.DistributedLeasePort.Lease;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;

/**
 * 社区计算与发布：在 Neo4j 已归类事实投影上用 GDS Leiden 聚类，结果写回 PostgreSQL 并按代际整体发布。
 *
 * <p>调用方须已取得 {@code knowledge-community:{kbId}} 租约并负责续租；本类在认领、写入与发布前调用 {@link
 * DistributedLeasePort#requireCurrent}，代际内写入另以 {@code lease_owner = fencingToken} 为条件。失败时代际置
 * FAILED、保留待重算标记，按连续失败次数指数退避；GDS 不可用只记一次 WARN，恢复后重置。
 */
@Slf4j
@Service
@RequiredArgsConstructor
@EnableConfigurationProperties(KnowledgeCommunityProperties.class)
public class KnowledgeCommunityBuilder {

    /** 保留最近 2 个已发布代际（当前 + 上一个）的映射数据。 */
    static final int RETAINED_GENERATIONS = 2;

    /** 成员少于 2 的底层社区、子社区少于 2 的上层社区不建立：单点无聚合意义，只增加摘要成本。 */
    static final int MIN_COMMUNITY_SIZE = 2;

    private static final int MAX_LEVELS = 3;
    private static final long RANDOM_SEED = 42L;

    private final Driver driver;
    private final TrustedKnowledgeStore trustedStore;
    private final KnowledgeCommunityStore store;
    private final KnowledgeCommunitySummarizer summarizer;
    private final DistributedLeasePort leasePort;
    private final TransactionTemplate transactionTemplate;
    private final KnowledgeCommunityProperties properties;

    private volatile boolean gdsUnavailableLogged;

    public CommunityRunResult build(Long knowledgeBaseId, Lease lease) {
        var target = store.buildTarget(knowledgeBaseId).orElse(null);
        if (target == null || !target.communityEnabled()) {
            return CommunityRunResult.skipped(knowledgeBaseId, Outcome.SKIPPED_DISABLED);
        }
        if (target.ownerId() == null || target.ownerId() <= 0) {
            log.warn("知识库缺少拥有者，无法计费，跳过社区计算，knowledgeBaseId={}", knowledgeBaseId);
            return CommunityRunResult.skipped(knowledgeBaseId, Outcome.SKIPPED_NO_PAYER);
        }
        if (inBackoff(knowledgeBaseId)) {
            return CommunityRunResult.skipped(knowledgeBaseId, Outcome.SKIPPED_BACKOFF);
        }
        if (!trustedStore.isProjectionReady(target.stableId(), "NEO4J")) {
            return CommunityRunResult.skipped(
                    knowledgeBaseId, Outcome.SKIPPED_PROJECTION_NOT_READY);
        }
        var entityIds = trustedStore.currentEntityIds(target.stableId());
        if (entityIds.size() < properties.minEntities()) {
            return CommunityRunResult.skipped(knowledgeBaseId, Outcome.SKIPPED_TOO_SMALL);
        }

        leasePort.requireCurrent(lease);
        var fencingToken = lease.fencingToken();
        long generationId =
                transactionTemplate.execute(
                        status -> {
                            store.abandonBuilding(knowledgeBaseId);
                            return store.claimGeneration(knowledgeBaseId, fencingToken);
                        });
        try {
            var assignments = cluster(target, generationId);
            var levels = plan(assignments, entityIds);
            var factEvidence = store.currentFactEvidence(knowledgeBaseId);
            var communityCount = levels.stream().mapToInt(List::size).sum();

            leasePort.requireCurrent(lease);
            var created =
                    transactionTemplate.execute(
                            status ->
                                    writeGeneration(
                                            generationId, fencingToken, levels, factEvidence));

            // 自底向上确定摘要版本、补齐向量并回填 membership.summary_id，之后才发布
            var summaries = summarizer.summarize(target, generationId, lease, levels, factEvidence);

            transactionTemplate.executeWithoutResult(
                    status -> {
                        leasePort.requireCurrent(lease);
                        store.publish(
                                knowledgeBaseId,
                                generationId,
                                fencingToken,
                                levels.size(),
                                communityCount,
                                target.staleAt());
                        store.cleanup(knowledgeBaseId, RETAINED_GENERATIONS);
                    });
            log.info(
                    "社区代际已发布，knowledgeBaseId={}, generationId={}, levels={}, communities={},"
                            + " created={}",
                    knowledgeBaseId,
                    generationId,
                    levels.size(),
                    communityCount,
                    created);
            return new CommunityRunResult(
                    knowledgeBaseId,
                    generationId,
                    Outcome.PUBLISHED,
                    levels.size(),
                    communityCount,
                    summaries.summarized(),
                    summaries.reused(),
                    null);
        } catch (RuntimeException failure) {
            var error = failure.getMessage() == null ? failure.toString() : failure.getMessage();
            try {
                store.fail(generationId, fencingToken, error);
            } catch (RuntimeException markFailure) {
                log.warn(
                        "社区代际置 FAILED 失败，knowledgeBaseId={}, generationId={}",
                        knowledgeBaseId,
                        generationId,
                        markFailure);
            }
            if (isGdsUnavailable(failure)) {
                if (!gdsUnavailableLogged) {
                    gdsUnavailableLogged = true;
                    log.warn("Neo4j 或 GDS 不可用，社区计算失败，恢复前不再重复告警：{}", error);
                }
            } else {
                log.warn(
                        "社区计算失败，保留待重算标记，knowledgeBaseId={}, generationId={}",
                        knowledgeBaseId,
                        generationId,
                        failure);
            }
            return new CommunityRunResult(
                    knowledgeBaseId, generationId, Outcome.FAILED, 0, 0, 0, 0, error);
        }
    }

    /** 连续失败 n 次后等待 base × 2^(n-1)，不超过上限。 */
    boolean inBackoff(Long knowledgeBaseId) {
        var failures = store.recentFailures(knowledgeBaseId);
        if (failures.count() == 0 || failures.lastFailedAt() == null) {
            return false;
        }
        var base = properties.failureBackoffBase();
        var max = properties.failureBackoffMax();
        var exponent = Math.min(failures.count() - 1, 30);
        var delay = base.multipliedBy(1L << exponent);
        if (delay.compareTo(max) > 0 || delay.isNegative()) {
            delay = max;
        }
        return Instant.now().isBefore(failures.lastFailedAt().plus(delay));
    }

    /** GDS 投影内存图并运行 Leiden，{@code finally} 释放内存图；返回实体 id → 各层 GDS 社区 id（下标 0 为最细层）。 */
    private Map<UUID, List<Long>> cluster(BuildTarget target, long generationId) {
        var graphName = "aaf-community-%d-%d".formatted(target.id(), generationId);
        var knowledgeBaseId = target.stableId().toString();
        try (var session = driver.session()) {
            try {
                // 无向图：同一实体对的多条事实（不论方向）合并为一条边，权重为事实数
                session.run(
                                """
                                MATCH (source:KnowledgeEntity {knowledgeBaseId: $knowledgeBaseId})
                                      -[fact:FACT]->
                                      (target:KnowledgeEntity {knowledgeBaseId: $knowledgeBaseId})
                                WHERE source <> target
                                WITH CASE WHEN elementId(source) < elementId(target)
                                          THEN source ELSE target END AS sourceNode,
                                     CASE WHEN elementId(source) < elementId(target)
                                          THEN target ELSE source END AS targetNode,
                                     fact
                                WITH sourceNode, targetNode, toFloat(count(fact)) AS weight
                                WITH gds.graph.project(
                                         $graphName, sourceNode, targetNode,
                                         {relationshipProperties: {weight: weight}},
                                         {undirectedRelationshipTypes: ['*']}) AS graph
                                RETURN graph.nodeCount AS nodeCount
                                """,
                                Map.of("knowledgeBaseId", knowledgeBaseId, "graphName", graphName))
                        .consume();
                var assignments = new HashMap<UUID, List<Long>>();
                session.run(
                                """
                                CALL gds.leiden.stream($graphName, {
                                    relationshipWeightProperty: 'weight',
                                    includeIntermediateCommunities: true,
                                    maxLevels: $maxLevels,
                                    randomSeed: $randomSeed,
                                    concurrency: 1
                                })
                                YIELD nodeId, communityId, intermediateCommunityIds
                                RETURN gds.util.asNode(nodeId).id AS entityId,
                                       communityId, intermediateCommunityIds
                                """,
                                Map.of(
                                        "graphName",
                                        graphName,
                                        "maxLevels",
                                        MAX_LEVELS,
                                        "randomSeed",
                                        RANDOM_SEED))
                        .forEachRemaining(
                                record -> {
                                    var intermediate = record.get("intermediateCommunityIds");
                                    var levels =
                                            intermediate.isNull() || intermediate.size() == 0
                                                    ? List.of(record.get("communityId").asLong())
                                                    : intermediate.asList(Value::asLong);
                                    assignments.put(
                                            UUID.fromString(record.get("entityId").asString()),
                                            levels);
                                });
                if (gdsUnavailableLogged) {
                    gdsUnavailableLogged = false;
                    log.info("Neo4j GDS 已恢复，继续社区计算");
                }
                return assignments;
            } finally {
                dropGraph(session, graphName);
            }
        }
    }

    private void dropGraph(Session session, String graphName) {
        try {
            session.run(
                            "CALL gds.graph.drop($graphName, false) YIELD graphName RETURN graphName",
                            Map.of("graphName", graphName))
                    .consume();
        } catch (RuntimeException failure) {
            log.debug("释放 GDS 内存图失败，graphName={}：{}", graphName, failure.getMessage());
        }
    }

    /**
     * 由 Leiden 结果构建社区树：底层按最细层分组；上层把下一层社区按成员多数所在的 GDS 社区归组，成员为子社区并集，保证层级严格嵌套。只保留 PostgreSQL
     * 当前实体，忽略投影残留节点。
     */
    static List<List<PlannedCommunity>> plan(
            Map<UUID, List<Long>> assignments, Set<UUID> entityIds) {
        var current = new HashMap<UUID, List<Long>>();
        assignments.forEach(
                (entityId, levels) -> {
                    if (entityIds.contains(entityId) && !levels.isEmpty()) {
                        current.put(entityId, levels);
                    }
                });
        var levelCount = current.values().stream().mapToInt(List::size).max().orElse(0);
        var result = new ArrayList<List<PlannedCommunity>>();
        if (levelCount == 0) {
            return result;
        }

        var bottomGroups = new TreeMap<Long, TreeSet<UUID>>();
        current.forEach(
                (entityId, levels) ->
                        bottomGroups
                                .computeIfAbsent(gdsId(levels, 0), key -> new TreeSet<>())
                                .add(entityId));
        var level = new ArrayList<PlannedCommunity>();
        for (var members : bottomGroups.values()) {
            if (members.size() >= MIN_COMMUNITY_SIZE) {
                level.add(PlannedCommunity.bottom(members));
            }
        }
        if (level.isEmpty()) {
            return result;
        }
        result.add(level);

        for (var depth = 1; depth < levelCount; depth++) {
            var groups = new TreeMap<Long, List<PlannedCommunity>>();
            for (var child : level) {
                groups.computeIfAbsent(majority(child, current, depth), key -> new ArrayList<>())
                        .add(child);
            }
            var next = new ArrayList<PlannedCommunity>();
            for (var children : groups.values()) {
                if (children.size() >= MIN_COMMUNITY_SIZE) {
                    next.add(PlannedCommunity.upper(depth, children));
                }
            }
            if (next.isEmpty()) {
                break;
            }
            result.add(next);
            level = next;
        }
        return result;
    }

    private static long majority(PlannedCommunity child, Map<UUID, List<Long>> current, int depth) {
        var counts = new TreeMap<Long, Integer>();
        child.members.forEach(
                entityId -> counts.merge(gdsId(current.get(entityId), depth), 1, Integer::sum));
        var best = counts.firstKey();
        for (var entry : counts.entrySet()) {
            if (entry.getValue() > counts.get(best)) {
                best = entry.getKey();
            }
        }
        return best;
    }

    private static long gdsId(List<Long> levels, int depth) {
        return levels.get(Math.min(depth, levels.size() - 1));
    }

    /** 写入社区身份、代际内社区、实体归属与底层社区分块映射；返回新建的社区身份数。 */
    private int writeGeneration(
            long generationId,
            long fencingToken,
            List<List<PlannedCommunity>> levels,
            List<FactEvidence> factEvidence) {
        if (levels.isEmpty()) {
            return 0;
        }
        var evidenceByEntity = new HashMap<UUID, List<FactEvidence>>();
        for (var row : factEvidence) {
            evidenceByEntity.computeIfAbsent(row.subjectId(), key -> new ArrayList<>()).add(row);
            if (row.objectId() != null && !row.objectId().equals(row.subjectId())) {
                evidenceByEntity.computeIfAbsent(row.objectId(), key -> new ArrayList<>()).add(row);
            }
        }
        for (var community : levels.getFirst()) {
            community.summaryInputDigest = bottomDigest(community, evidenceByEntity);
        }
        for (var depth = 1; depth < levels.size(); depth++) {
            for (var community : levels.get(depth)) {
                community.summaryInputDigest =
                        sha256Lines(
                                community.children.stream()
                                        .map(child -> child.summaryInputDigest)
                                        .toList());
            }
        }

        var all = levels.stream().flatMap(List::stream).toList();
        var identities =
                store.upsertCommunities(
                        generationId,
                        fencingToken,
                        all.stream()
                                .map(
                                        community ->
                                                new CommunityKey(
                                                        community.level,
                                                        community.memberHash,
                                                        community.members.size()))
                                .toList());
        var idByKey = new HashMap<String, Long>();
        var created = 0;
        for (var identity : identities) {
            idByKey.put(identity.level() + ":" + identity.memberHash(), identity.id());
            if (identity.created()) {
                created++;
            }
        }
        all.forEach(
                community ->
                        community.communityId =
                                idByKey.get(community.level + ":" + community.memberHash));

        var memberships = new ArrayList<MembershipRow>(all.size());
        var entityCommunities = new ArrayList<EntityCommunityRow>();
        for (var community : all) {
            memberships.add(
                    new MembershipRow(
                            community.communityId,
                            community.parent == null ? null : community.parent.communityId));
            for (var entityId : community.members) {
                entityCommunities.add(
                        new EntityCommunityRow(entityId, community.level, community.communityId));
            }
        }
        var chunks = new ArrayList<CommunityChunkRow>();
        for (var community : levels.getFirst()) {
            var seen = new LinkedHashSet<UUID>();
            for (var entityId : community.members) {
                for (var row : evidenceByEntity.getOrDefault(entityId, List.of())) {
                    if (seen.add(row.chunkId())) {
                        chunks.add(
                                new CommunityChunkRow(
                                        community.communityId, row.chunkId(), row.documentId()));
                    }
                }
            }
        }
        store.insertMemberships(generationId, fencingToken, memberships);
        store.insertEntityCommunities(generationId, fencingToken, entityCommunities);
        store.insertCommunityChunks(generationId, fencingToken, chunks);
        return created;
    }

    /** 底层输入摘要：任一端为成员实体的当前有效事实的 fact_key 与 evidence id，排序后 sha256。 */
    private static String bottomDigest(
            PlannedCommunity community, Map<UUID, List<FactEvidence>> evidenceByEntity) {
        var lines = new TreeSet<String>();
        for (var entityId : community.members) {
            for (var row : evidenceByEntity.getOrDefault(entityId, List.of())) {
                lines.add(row.factKey() + "|" + row.evidenceId());
            }
        }
        return sha256Lines(List.copyOf(lines));
    }

    private static String sha256Lines(List<String> values) {
        return TrustedKnowledgeStore.sha256(String.join("\n", values.stream().sorted().toList()));
    }

    private static boolean isGdsUnavailable(Throwable failure) {
        for (var current = failure; current != null; current = current.getCause()) {
            if (current instanceof ServiceUnavailableException) {
                return true;
            }
            if (current instanceof ClientException client) {
                var message = client.getMessage() == null ? "" : client.getMessage();
                if ("Neo.ClientError.Procedure.ProcedureNotFound".equals(client.code())
                        || (message.contains("gds.")
                                && (message.contains("Unknown function")
                                        || message.contains("no procedure")))) {
                    return true;
                }
            }
        }
        return false;
    }

    /** 计划中的社区：层级、成员、子社区与父社区；写入阶段补充身份 id 与输入摘要。 */
    static final class PlannedCommunity {
        final int level;
        final TreeSet<UUID> members;
        final List<PlannedCommunity> children;
        final String memberHash;
        PlannedCommunity parent;
        Long communityId;
        String summaryInputDigest;

        private PlannedCommunity(
                int level,
                TreeSet<UUID> members,
                List<PlannedCommunity> children,
                String memberHash) {
            this.level = level;
            this.members = members;
            this.children = children;
            this.memberHash = memberHash;
        }

        /** 底层 member_hash：成员实体 id 排序后 sha256。 */
        static PlannedCommunity bottom(TreeSet<UUID> members) {
            return new PlannedCommunity(
                    0,
                    members,
                    List.of(),
                    sha256Lines(members.stream().map(UUID::toString).toList()));
        }

        /** 上层 member_hash：子社区 member_hash 排序后 sha256。 */
        static PlannedCommunity upper(int level, List<PlannedCommunity> children) {
            var members = new TreeSet<UUID>();
            children.forEach(child -> members.addAll(child.members));
            var community =
                    new PlannedCommunity(
                            level,
                            members,
                            List.copyOf(children),
                            sha256Lines(children.stream().map(child -> child.memberHash).toList()));
            children.forEach(child -> child.parent = community);
            return community;
        }
    }
}
