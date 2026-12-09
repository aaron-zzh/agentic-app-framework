package com.xuejiai.aaf.framework.engine.knowledge.rag;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.EnumSet;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Executors;

import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Service;

import com.xuejiai.aaf.framework.engine.knowledge.community.CommunityContracts.CommunityContext;
import com.xuejiai.aaf.framework.engine.knowledge.community.CommunityContracts.CommunitySearchMode;
import com.xuejiai.aaf.framework.engine.knowledge.community.CommunityContracts.CommunityStatus;
import com.xuejiai.aaf.framework.engine.knowledge.community.KnowledgeCommunityRetriever;
import com.xuejiai.aaf.framework.engine.knowledge.search.SearchRequest;
import com.xuejiai.aaf.framework.engine.knowledge.search.SimilaritySearchService;
import com.xuejiai.aaf.framework.engine.knowledge.trusted.KnowledgeAccessScopePort;
import com.xuejiai.aaf.framework.engine.knowledge.trusted.KnowledgeGraphProjectionService;
import com.xuejiai.aaf.framework.engine.knowledge.trusted.KnowledgeSearchContracts.AuthorizedKnowledgeBase;
import com.xuejiai.aaf.framework.engine.knowledge.trusted.KnowledgeSearchContracts.AuthorizedQuery;
import com.xuejiai.aaf.framework.engine.knowledge.trusted.KnowledgeSearchContracts.Channel;
import com.xuejiai.aaf.framework.engine.knowledge.trusted.KnowledgeSearchContracts.Hit;
import com.xuejiai.aaf.framework.engine.knowledge.trusted.KnowledgeSearchContracts.Response;
import com.xuejiai.aaf.framework.engine.knowledge.trusted.KnowledgeSearchContracts.SourceFilters;
import com.xuejiai.aaf.framework.engine.knowledge.trusted.TrustedKnowledgeStore;
import com.xuejiai.aaf.framework.intelligent.ai.rerank.RerankService;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;

/**
 * 授权多库向量、全文和图检索：weighted RRF 融合召回，再经重排模型精排。
 *
 * <p>社区按各知识库服务端配置接入：DRIFT 召回前匹配社区、精排后对成员分块加权；LOCAL 为最终命中附加所属底层社区。
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class HybridSearchService {

    private static final int RRF_K = 60;
    private static final int OVERSAMPLE = 3;

    /** 每个通道每个知识库至少召回的候选数，为精排提供足够的候选池。 */
    private static final int MIN_RECALL_PER_CHANNEL = 30;

    /** 交给重排模型的融合候选上限。 */
    private static final int RERANK_POOL = 40;

    private final KnowledgeAccessScopePort accessScopePort;
    private final SimilaritySearchService similaritySearchService;
    private final TrustedKnowledgeStore truthStore;
    private final KnowledgeGraphProjectionService graphProjectionService;
    private final KnowledgeCommunityRetriever communityRetriever;

    /** 重排服务为可选 Bean：未配置百炼 key 时不存在，检索保持融合排序。 */
    private final ObjectProvider<RerankService> rerankServiceProvider;

    public Response search(AuthorizedQuery query) {
        var startedAt = System.nanoTime();
        var scope = accessScopePort.resolve(query);
        var authorizedAt = System.nanoTime();
        if (scope.knowledgeBases().isEmpty()) {
            log.info(
                    "知识检索耗时: baseCount=0, authMs={}, totalMs={}, hitCount=0",
                    millisBetween(startedAt, authorizedAt),
                    millisBetween(startedAt, authorizedAt));
            return new Response(List.of(), Set.of(), Set.of(), List.of(), Map.of());
        }
        var sourceFilters = SourceFilters.from(query.sourceFilters());
        var communityPlan = planCommunities(scope.knowledgeBases().values(), sourceFilters);
        var driftCommunities = matchDrift(query, communityPlan);
        var degraded = ConcurrentHashMap.<Channel>newKeySet();
        // 各库并行检索，同一通道取各库中最慢的一次，即该通道对总耗时的贡献
        var channelMillis = new ConcurrentHashMap<Channel, Long>();
        var byBase = new LinkedHashMap<UUID, List<Candidate>>();
        try (var executor = Executors.newVirtualThreadPerTaskExecutor()) {
            var futures = new LinkedHashMap<UUID, java.util.concurrent.Future<List<Candidate>>>();
            scope.knowledgeBases()
                    .forEach(
                            (baseId, base) ->
                                    futures.put(
                                            baseId,
                                            executor.submit(
                                                    () ->
                                                            searchBase(
                                                                    query,
                                                                    base,
                                                                    degraded,
                                                                    channelMillis))));
            for (var entry : futures.entrySet()) {
                byBase.put(entry.getKey(), entry.getValue().get());
            }
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException("知识检索被中断", interrupted);
        } catch (java.util.concurrent.ExecutionException failure) {
            throw new IllegalStateException("授权知识库检索失败", failure.getCause());
        }
        var retrievedAt = System.nanoTime();

        var fused = new HashMap<String, Aggregate>();
        for (var entry : byBase.entrySet()) {
            var baseId = entry.getKey();
            var base = scope.knowledgeBases().get(baseId);
            var baseWeight =
                    query.knowledgeBaseWeights().getOrDefault(baseId, base.defaultWeight());
            var byChannel = groupByChannel(entry.getValue());
            for (var channelEntry : byChannel.entrySet()) {
                var channel = channelEntry.getKey();
                var channelWeight = query.channelWeights().weight(channel);
                var ranked = channelEntry.getValue();
                for (var rank = 0; rank < ranked.size(); rank++) {
                    var candidate = ranked.get(rank);
                    var aggregate =
                            fused.computeIfAbsent(
                                    candidate.candidateKey(),
                                    ignored ->
                                            new Aggregate(
                                                    candidate.chunkId(), candidate.content()));
                    aggregate.score += baseWeight * channelWeight / (RRF_K + rank + 1.0);
                    aggregate.channels.add(channel);
                    aggregate.factIds.addAll(candidate.factIds());
                    aggregate.evidenceIds.addAll(candidate.evidenceIds());
                }
            }
        }

        var finalScope = accessScopePort.resolve(query);
        var finalBaseIds = finalScope.knowledgeBases().keySet();
        var ranked =
                fused.entrySet().stream()
                        .sorted(
                                Map.Entry.<String, Aggregate>comparingByValue(
                                                Comparator.comparingDouble(
                                                                (Aggregate item) -> item.score)
                                                        .reversed())
                                        .thenComparing(Map.Entry::getKey))
                        .toList();
        var hits =
                boostDrift(rerank(query, ranked), driftCommunities).stream()
                        .map(
                                entry ->
                                        toHit(
                                                entry.getKey(),
                                                entry.getValue(),
                                                finalBaseIds,
                                                sourceFilters))
                        .flatMap(java.util.Optional::stream)
                        .limit(query.topK())
                        .toList();
        var communities = new ArrayList<CommunityContext>(driftCommunities);
        communities.addAll(localCommunities(communityPlan, hits, fused));
        var finishedAt = System.nanoTime();
        log.info(
                "知识检索耗时: baseCount={}, authMs={}, retrieveMs={}, vectorMs={}, keywordMs={}, graphMs={}, fuseMs={}, totalMs={}, hitCount={}, degraded={}, communityCount={}",
                scope.knowledgeBases().size(),
                millisBetween(startedAt, authorizedAt),
                millisBetween(authorizedAt, retrievedAt),
                channelMillis.getOrDefault(Channel.VECTOR, 0L),
                channelMillis.getOrDefault(Channel.KEYWORD, 0L),
                channelMillis.getOrDefault(Channel.GRAPH, 0L),
                millisBetween(retrievedAt, finishedAt),
                millisBetween(startedAt, finishedAt),
                hits.size(),
                degraded,
                communities.size());
        // 社区上下文与状态都按最终授权范围复核，检索期间被撤权的知识库不回显
        var statuses = new LinkedHashMap<UUID, CommunityStatus>();
        communityPlan
                .statuses()
                .forEach(
                        (baseId, status) -> {
                            if (finalBaseIds.contains(baseId)) {
                                statuses.put(baseId, status);
                            }
                        });
        return new Response(
                hits,
                finalBaseIds,
                Set.copyOf(degraded),
                communities.stream()
                        .filter(community -> finalBaseIds.contains(community.knowledgeBaseId()))
                        .toList(),
                statuses);
    }

    /** 按各知识库服务端配置决定社区用法与状态：NONE 不使用；未开启社区为 DISABLED；请求带来源过滤时全部跳过；没有已发布代际为 NOT_READY。 */
    private CommunityPlan planCommunities(
            java.util.Collection<AuthorizedKnowledgeBase> bases, SourceFilters sourceFilters) {
        var statuses = new LinkedHashMap<UUID, CommunityStatus>();
        var candidates = new LinkedHashMap<UUID, CommunitySearchMode>();
        var filtered = !sourceFilters.toMap().isEmpty();
        for (var base : bases) {
            var baseId = base.knowledgeBaseId();
            if (base.communitySearchMode() == CommunitySearchMode.NONE) {
                statuses.put(baseId, CommunityStatus.NOT_APPLICABLE);
            } else if (!base.communityEnabled()) {
                statuses.put(baseId, CommunityStatus.DISABLED);
            } else if (filtered) {
                statuses.put(baseId, CommunityStatus.SKIPPED_SOURCE_FILTER);
            } else {
                candidates.put(baseId, base.communitySearchMode());
            }
        }
        var plan = new CommunityPlan(statuses, new LinkedHashSet<>(), new LinkedHashSet<>());
        if (candidates.isEmpty()) {
            return plan;
        }
        Set<UUID> published;
        try {
            published = communityRetriever.publishedKnowledgeBases(candidates.keySet());
        } catch (RuntimeException failure) {
            log.warn("社区代际查询失败，本次检索不使用社区: {}", failure.getMessage());
            published = Set.of();
        }
        for (var entry : candidates.entrySet()) {
            var baseId = entry.getKey();
            if (!published.contains(baseId)) {
                statuses.put(baseId, CommunityStatus.NOT_READY);
                continue;
            }
            statuses.put(baseId, CommunityStatus.APPLIED);
            if (entry.getValue() == CommunitySearchMode.LOCAL) {
                plan.localBases().add(baseId);
            } else {
                plan.driftBases().add(baseId);
            }
        }
        return plan;
    }

    /** DRIFT 第一步：召回前按摘要向量匹配社区；查询失败时这些知识库按 NOT_READY 返回，检索本身不受影响。 */
    private List<CommunityContext> matchDrift(AuthorizedQuery query, CommunityPlan plan) {
        if (plan.driftBases().isEmpty()) {
            return List.of();
        }
        try {
            return communityRetriever.matchDrift(
                    plan.driftBases(), query.query(), query.subject().subjectId());
        } catch (RuntimeException failure) {
            log.warn("DRIFT 社区匹配失败，本次检索不加权: {}", failure.getMessage());
            plan.driftBases()
                    .forEach(baseId -> plan.statuses().put(baseId, CommunityStatus.NOT_READY));
            plan.driftBases().clear();
            return List.of();
        }
    }

    /**
     * DRIFT 精排后重新排序：{@code final = 1 / (RRF_K + rank) × (1 + driftBoost)}，rank
     * 为精排名次（未精排时为融合名次），只有属于匹配社区的分块乘以加权。
     *
     * <p>只调整顺序，不过滤候选；命中分数仍为融合分数。
     */
    private List<Map.Entry<String, Aggregate>> boostDrift(
            List<Map.Entry<String, Aggregate>> ordered, List<CommunityContext> driftCommunities) {
        if (driftCommunities.isEmpty() || ordered.isEmpty()) {
            return ordered;
        }
        Set<UUID> members;
        try {
            members =
                    communityRetriever.memberChunks(
                            driftCommunities,
                            ordered.stream().map(entry -> entry.getValue().chunkId).toList());
        } catch (RuntimeException failure) {
            log.warn("DRIFT 社区成员判定失败，保持精排顺序: {}", failure.getMessage());
            return ordered;
        }
        if (members.isEmpty()) {
            return ordered;
        }
        var boost = 1 + communityRetriever.driftBoost();
        var weighted = new ArrayList<Weighted>(ordered.size());
        for (var rank = 0; rank < ordered.size(); rank++) {
            var entry = ordered.get(rank);
            var factor = members.contains(entry.getValue().chunkId) ? boost : 1.0;
            weighted.add(new Weighted(entry, rank, factor / (RRF_K + rank + 1.0)));
        }
        weighted.sort(
                Comparator.comparingDouble(Weighted::score)
                        .reversed()
                        .thenComparingInt(Weighted::rank));
        return weighted.stream().map(Weighted::entry).toList();
    }

    /** LOCAL：最终命中分块所属的底层社区；查询失败时不附加社区，检索本身不受影响。 */
    private List<CommunityContext> localCommunities(
            CommunityPlan plan, List<Hit> hits, Map<String, Aggregate> fused) {
        if (plan.localBases().isEmpty() || hits.isEmpty()) {
            return List.of();
        }
        var chunkScores = new LinkedHashMap<UUID, Double>();
        for (var hit : hits) {
            if (plan.localBases().contains(hit.source().knowledgeBaseId())) {
                chunkScores.merge(fused.get(hit.candidateKey()).chunkId, hit.score(), Math::max);
            }
        }
        try {
            return communityRetriever.localCommunities(plan.localBases(), chunkScores);
        } catch (RuntimeException failure) {
            log.warn("LOCAL 社区查询失败，本次检索不附加社区: {}", failure.getMessage());
            return List.of();
        }
    }

    private static long millisBetween(long startNanos, long endNanos) {
        return (endNanos - startNanos) / 1_000_000;
    }

    /**
     * 两阶段检索的精排：融合排序前 {@link #RERANK_POOL} 个候选交给重排模型重新排序，其余候选按融合顺序排在后面。
     *
     * <p>未配置重排模型、候选不足两个或重排失败（含积分不足）时保持融合顺序，检索本身不因精排失败而失败。 命中分数仍为融合分数，只调整顺序。
     */
    private List<Map.Entry<String, Aggregate>> rerank(
            AuthorizedQuery query, List<Map.Entry<String, Aggregate>> ranked) {
        var reranker = rerankServiceProvider.getIfAvailable();
        var userId = query.subject().subjectId();
        if (reranker == null || userId == null || ranked.size() < 2) {
            return ranked;
        }
        var pool = ranked.subList(0, Math.min(RERANK_POOL, ranked.size()));
        try {
            var startedAt = System.nanoTime();
            var results =
                    reranker.rerank(
                            userId,
                            query.query(),
                            pool.stream().map(entry -> entry.getValue().content).toList(),
                            pool.size());
            var ordered = new ArrayList<Map.Entry<String, Aggregate>>(ranked.size());
            var placed = new HashSet<Integer>();
            for (var result : results) {
                var index = result.index();
                if (index >= 0 && index < pool.size() && placed.add(index)) {
                    ordered.add(pool.get(index));
                }
            }
            for (var index = 0; index < ranked.size(); index++) {
                if (!placed.contains(index)) {
                    ordered.add(ranked.get(index));
                }
            }
            log.info(
                    "知识检索重排: candidates={}, rerankMs={}",
                    pool.size(),
                    millisBetween(startedAt, System.nanoTime()));
            return ordered;
        } catch (RuntimeException failure) {
            log.warn("知识检索重排失败，保持融合排序: {}", failure.getMessage());
            return ranked;
        }
    }

    private static void recordChannel(
            Map<Channel, Long> channelMillis, Channel channel, long startNanos) {
        channelMillis.merge(channel, millisBetween(startNanos, System.nanoTime()), Math::max);
    }

    private List<Candidate> searchBase(
            AuthorizedQuery query,
            AuthorizedKnowledgeBase base,
            Set<Channel> degraded,
            Map<Channel, Long> channelMillis) {
        var candidates = new ArrayList<Candidate>();
        var limit = Math.max(query.topK() * OVERSAMPLE, MIN_RECALL_PER_CHANNEL);
        var sourceFilters = SourceFilters.from(query.sourceFilters());
        if (query.channelWeights().vector() > 0) {
            var channelStartedAt = System.nanoTime();
            try {
                var request =
                        new SearchRequest(
                                query.query(),
                                limit,
                                query.vectorThreshold(),
                                base.knowledgeBaseId(),
                                sourceFilters,
                                query.subject().subjectId());
                similaritySearchService.search(request).stream()
                        .map(
                                result ->
                                        new Candidate(
                                                "CHUNK:" + result.chunkId(),
                                                UUID.fromString(result.chunkId()),
                                                result.content(),
                                                result.score(),
                                                Channel.VECTOR,
                                                Set.of(),
                                                Set.of()))
                        .forEach(candidates::add);
            } catch (RuntimeException failure) {
                degraded.add(Channel.VECTOR);
            } finally {
                recordChannel(channelMillis, Channel.VECTOR, channelStartedAt);
            }
        }
        if (query.channelWeights().keyword() > 0) {
            var channelStartedAt = System.nanoTime();
            try {
                truthStore
                        .keywordSearch(
                                query.query(), Set.of(base.knowledgeBaseId()), sourceFilters, limit)
                        .stream()
                        .map(
                                result ->
                                        new Candidate(
                                                "CHUNK:" + result.chunkId(),
                                                result.chunkId(),
                                                result.content(),
                                                result.score(),
                                                Channel.KEYWORD,
                                                Set.of(),
                                                Set.of()))
                        .forEach(candidates::add);
            } catch (RuntimeException failure) {
                degraded.add(Channel.KEYWORD);
            } finally {
                recordChannel(channelMillis, Channel.KEYWORD, channelStartedAt);
            }
        }
        if (query.channelWeights().graph() > 0) {
            var channelStartedAt = System.nanoTime();
            if (!truthStore.isProjectionReady(base.knowledgeBaseId(), "NEO4J")) {
                degraded.add(Channel.GRAPH);
            } else {
                try {
                    var factKeys =
                            graphProjectionService.searchFactKeys(
                                    query.query(),
                                    Set.of(base.knowledgeBaseId()),
                                    sourceFilters,
                                    limit);
                    truthStore
                            .graphCandidates(
                                    factKeys, Set.of(base.knowledgeBaseId()), sourceFilters, limit)
                            .stream()
                            .map(
                                    result ->
                                            new Candidate(
                                                    "CHUNK:" + result.chunkId(),
                                                    result.chunkId(),
                                                    result.content(),
                                                    1.0,
                                                    Channel.GRAPH,
                                                    Set.of(result.factId()),
                                                    Set.of(result.evidenceId())))
                            .forEach(candidates::add);
                } catch (RuntimeException failure) {
                    degraded.add(Channel.GRAPH);
                }
            }
            recordChannel(channelMillis, Channel.GRAPH, channelStartedAt);
        }
        return List.copyOf(candidates);
    }

    private Map<Channel, List<Candidate>> groupByChannel(List<Candidate> candidates) {
        var grouped = new LinkedHashMap<Channel, List<Candidate>>();
        for (var channel : Channel.values()) {
            var channelResults =
                    candidates.stream()
                            .filter(candidate -> candidate.channel() == channel)
                            .sorted(
                                    Comparator.comparingDouble(Candidate::rawScore)
                                            .reversed()
                                            .thenComparing(Candidate::candidateKey))
                            .toList();
            grouped.put(channel, channelResults);
        }
        return grouped;
    }

    private java.util.Optional<Hit> toHit(
            String candidateKey,
            Aggregate aggregate,
            Set<UUID> finalAuthorizedBaseIds,
            SourceFilters sourceFilters) {
        var source =
                truthStore.sourceRef(
                        aggregate.chunkId,
                        aggregate.factIds,
                        aggregate.evidenceIds,
                        finalAuthorizedBaseIds,
                        sourceFilters);
        return source.flatMap(
                value -> {
                    var channels = EnumSet.copyOf(aggregate.channels);
                    if (channels.contains(Channel.GRAPH) && value.factIds().isEmpty()) {
                        channels.remove(Channel.GRAPH);
                    }
                    if (channels.isEmpty()) {
                        return java.util.Optional.empty();
                    }
                    return java.util.Optional.of(
                            new Hit(
                                    candidateKey,
                                    aggregate.content,
                                    aggregate.score,
                                    Set.copyOf(channels),
                                    value));
                });
    }

    private record Candidate(
            String candidateKey,
            UUID chunkId,
            String content,
            double rawScore,
            Channel channel,
            Set<UUID> factIds,
            Set<UUID> evidenceIds) {}

    /** 本次检索的社区用法：各知识库状态，以及状态为 APPLIED 的 LOCAL 与 DRIFT 知识库。 */
    private record CommunityPlan(
            Map<UUID, CommunityStatus> statuses, Set<UUID> localBases, Set<UUID> driftBases) {}

    private record Weighted(Map.Entry<String, Aggregate> entry, int rank, double score) {}

    private static final class Aggregate {
        private final UUID chunkId;
        private final String content;
        private final Set<Channel> channels = EnumSet.noneOf(Channel.class);
        private final Set<UUID> factIds = new LinkedHashSet<>();
        private final Set<UUID> evidenceIds = new LinkedHashSet<>();
        private double score;

        private Aggregate(UUID chunkId, String content) {
            this.chunkId = chunkId;
            this.content = content;
        }
    }
}
