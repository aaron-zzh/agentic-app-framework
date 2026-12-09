package com.xuejiai.aaf.framework.engine.knowledge.community;

import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowCallbackHandler;
import org.springframework.stereotype.Component;

import com.xuejiai.aaf.common.util.JsonUtils;
import com.xuejiai.aaf.framework.engine.knowledge.community.CommunityContracts.CommunityContext;
import com.xuejiai.aaf.framework.engine.knowledge.embedding.EmbeddingProperties;
import com.xuejiai.aaf.framework.engine.knowledge.embedding.EmbeddingService;

import lombok.RequiredArgsConstructor;

/**
 * LOCAL 与 DRIFT 的社区查询。
 *
 * <p>入参知识库均为调用方已授权的 stable_id，查询内经 {@code ai_knowledge_base} 转换为内部 id；只读取已发布代际中 ACTIVE
 * 社区及其引用的摘要版本，STALE 社区排除。
 */
@Component
@RequiredArgsConstructor
public class KnowledgeCommunityRetriever {

    private final JdbcTemplate jdbcTemplate;
    private final EmbeddingService embeddingService;
    private final EmbeddingProperties embeddingProperties;
    private final KnowledgeCommunityProperties properties;

    /** DRIFT 精排后对匹配社区成员分块的加权。 */
    public double driftBoost() {
        return properties.driftBoost();
    }

    /** 已有已发布社区代际的知识库。 */
    public Set<UUID> publishedKnowledgeBases(Collection<UUID> knowledgeBaseIds) {
        if (knowledgeBaseIds.isEmpty()) {
            return Set.of();
        }
        return Set.copyOf(
                jdbcTemplate.query(
                        """
                        SELECT b.stable_id
                        FROM ai_knowledge_base b
                        JOIN ai_knowledge_community_generation g
                          ON g.knowledge_base_id = b.id AND g.status = 'PUBLISHED'
                        WHERE b.deleted = false AND b.stable_id = ANY(CAST(? AS uuid[]))
                        """,
                        (rs, rowNum) -> rs.getObject(1, UUID.class),
                        array(knowledgeBaseIds)));
    }

    /**
     * DRIFT 社区匹配：按摘要向量的 model_id 生成查询向量，每个知识库取相似度最高的 {@code driftTopK} 个 ACTIVE 社区（不限层级）。
     *
     * <p>摘要向量按全局向量模型生成，当前只有一个 model_id 分组；查询向量计费归属检索用户。
     */
    public List<CommunityContext> matchDrift(
            Collection<UUID> knowledgeBaseIds, String query, Long userId) {
        if (knowledgeBaseIds.isEmpty()) {
            return List.of();
        }
        var modelId = embeddingProperties.model();
        var queryVector = embeddingService.embed(query, userId);
        return jdbcTemplate.query(
                """
                SELECT stable_id, community_id, level, title, summary, key_entities, similarity
                FROM (
                    SELECT b.stable_id, c.id AS community_id, c.level, s.title, s.summary,
                           CAST(s.key_entities AS text) AS key_entities,
                           1 - (e.embedding <=> CAST(? AS vector)) AS similarity,
                           ROW_NUMBER() OVER (
                               PARTITION BY b.id
                               ORDER BY e.embedding <=> CAST(? AS vector), c.id) AS rn
                    FROM ai_knowledge_base b
                    JOIN ai_knowledge_community_generation g
                      ON g.knowledge_base_id = b.id AND g.status = 'PUBLISHED'
                    JOIN ai_knowledge_community_membership m ON m.generation_id = g.id
                    JOIN ai_knowledge_community c
                      ON c.id = m.community_id AND c.status = 'ACTIVE'
                    JOIN ai_knowledge_community_summary s ON s.id = m.summary_id
                    JOIN ai_knowledge_community_summary_embedding e
                      ON e.summary_id = s.id AND e.model_id = ?
                    WHERE b.deleted = false AND b.stable_id = ANY(CAST(? AS uuid[]))
                ) ranked
                WHERE rn <= ?
                ORDER BY similarity DESC, stable_id, community_id
                """,
                (rs, rowNum) ->
                        new CommunityContext(
                                rs.getObject(1, UUID.class),
                                rs.getLong(2),
                                rs.getInt(3),
                                rs.getString(4),
                                rs.getString(5),
                                JsonUtils.parseArray(rs.getString(6), String.class),
                                rs.getDouble(7)),
                vector(queryVector),
                vector(queryVector),
                modelId,
                array(knowledgeBaseIds),
                properties.driftTopK());
    }

    /**
     * 候选分块中属于指定社区（含其下层社区）的分块。社区分块映射只覆盖底层社区，上层社区沿 parent_community_id 向下汇总；一次 ANY 查询判定。
     *
     * @param communities 已匹配的社区，均来自已发布代际
     */
    public Set<UUID> memberChunks(
            Collection<CommunityContext> communities, Collection<UUID> chunkIds) {
        if (communities.isEmpty() || chunkIds.isEmpty()) {
            return Set.of();
        }
        var communityIds = communities.stream().map(CommunityContext::communityId).toList();
        var knowledgeBaseIds =
                communities.stream().map(CommunityContext::knowledgeBaseId).distinct().toList();
        return Set.copyOf(
                jdbcTemplate.query(
                        """
                        WITH RECURSIVE tree AS (
                            SELECT m.generation_id, m.community_id
                            FROM ai_knowledge_base b
                            JOIN ai_knowledge_community_generation g
                              ON g.knowledge_base_id = b.id AND g.status = 'PUBLISHED'
                            JOIN ai_knowledge_community_membership m ON m.generation_id = g.id
                            WHERE b.stable_id = ANY(CAST(? AS uuid[]))
                              AND m.community_id = ANY(CAST(? AS bigint[]))
                            UNION
                            SELECT child.generation_id, child.community_id
                            FROM ai_knowledge_community_membership child
                            JOIN tree parent
                              ON child.generation_id = parent.generation_id
                             AND child.parent_community_id = parent.community_id
                        )
                        SELECT DISTINCT cc.chunk_id
                        FROM ai_knowledge_community_chunk cc
                        JOIN tree t
                          ON t.generation_id = cc.generation_id
                         AND t.community_id = cc.community_id
                        WHERE cc.chunk_id = ANY(CAST(? AS uuid[]))
                        """,
                        (rs, rowNum) -> rs.getObject(1, UUID.class),
                        array(knowledgeBaseIds),
                        array(communityIds),
                        array(chunkIds)));
    }

    /**
     * LOCAL：命中分块所属的底层 ACTIVE 社区，score 取其所含命中分块的最高分数，按 score 降序。
     *
     * @param chunkScores 命中分块 stable_id 与命中分数
     */
    public List<CommunityContext> localCommunities(
            Collection<UUID> knowledgeBaseIds, Map<UUID, Double> chunkScores) {
        if (knowledgeBaseIds.isEmpty() || chunkScores.isEmpty()) {
            return List.of();
        }
        var byCommunity = new LinkedHashMap<Long, CommunityContext>();
        jdbcTemplate.query(
                """
                SELECT b.stable_id, c.id, c.level, s.title, s.summary,
                       CAST(s.key_entities AS text), cc.chunk_id
                FROM ai_knowledge_base b
                JOIN ai_knowledge_community_generation g
                  ON g.knowledge_base_id = b.id AND g.status = 'PUBLISHED'
                JOIN ai_knowledge_community_chunk cc ON cc.generation_id = g.id
                JOIN ai_knowledge_community_membership m
                  ON m.generation_id = cc.generation_id AND m.community_id = cc.community_id
                JOIN ai_knowledge_community c
                  ON c.id = cc.community_id AND c.status = 'ACTIVE'
                JOIN ai_knowledge_community_summary s ON s.id = m.summary_id
                WHERE b.deleted = false AND b.stable_id = ANY(CAST(? AS uuid[]))
                  AND cc.chunk_id = ANY(CAST(? AS uuid[]))
                ORDER BY c.id
                """,
                (RowCallbackHandler)
                        rs -> {
                            var communityId = rs.getLong(2);
                            var score = chunkScores.getOrDefault(rs.getObject(7, UUID.class), 0.0);
                            var existing = byCommunity.get(communityId);
                            if (existing != null && existing.score() >= score) {
                                return;
                            }
                            byCommunity.put(
                                    communityId,
                                    new CommunityContext(
                                            rs.getObject(1, UUID.class),
                                            communityId,
                                            rs.getInt(3),
                                            rs.getString(4),
                                            rs.getString(5),
                                            JsonUtils.parseArray(rs.getString(6), String.class),
                                            score));
                        },
                array(knowledgeBaseIds),
                array(chunkScores.keySet()));
        var result = new ArrayList<>(byCommunity.values());
        result.sort(
                Comparator.comparingDouble(CommunityContext::score)
                        .reversed()
                        .thenComparing(CommunityContext::communityId));
        return List.copyOf(result);
    }

    /** PostgreSQL 数组字面量；元素只有数字与 UUID，无需转义。 */
    private static String array(Collection<?> values) {
        var items = new ArrayList<String>(values.size());
        new HashSet<>(values).forEach(value -> items.add(value.toString()));
        return "{" + String.join(",", items) + "}";
    }

    private static String vector(float[] values) {
        var builder = new StringBuilder("[");
        for (var index = 0; index < values.length; index++) {
            if (index > 0) {
                builder.append(',');
            }
            builder.append(values[index]);
        }
        return builder.append(']').toString();
    }
}
