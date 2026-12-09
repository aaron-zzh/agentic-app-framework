package com.xuejiai.aaf.framework.engine.knowledge.trusted;

import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.stream.Collectors;

import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.stereotype.Service;

import com.xuejiai.aaf.common.util.JsonUtils;
import com.xuejiai.aaf.framework.engine.knowledge.embedding.EmbeddingProperties;
import com.xuejiai.aaf.framework.engine.knowledge.embedding.EmbeddingService;
import com.xuejiai.aaf.framework.engine.knowledge.graph.EntityResolutionPrompt;
import com.xuejiai.aaf.framework.engine.knowledge.graph.ExtractionOrigin;
import com.xuejiai.aaf.framework.engine.knowledge.trusted.TrustedKnowledgeStore.EntityCandidate;
import com.xuejiai.aaf.framework.engine.knowledge.trusted.TrustedKnowledgeStore.RunContext;
import com.xuejiai.aaf.framework.engine.knowledge.trusted.TrustedKnowledgeStore.ScoredEntityCandidate;
import com.xuejiai.aaf.framework.engine.meta.runtime.TaskExecutionInProgressException;
import com.xuejiai.aaf.framework.intelligent.ai.chat.DashScopeStructuredOutputClient;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;

/**
 * 文档级批量实体消歧器。
 *
 * <p>流程：同一文档内按「实体类型 ID + 规范化名称」去重 → 同类型精确别名命中直接复用 → 其余 mention 一次批量向量化 → 按向量距离分档（无候选新建、
 * 高相似同类型自动关联）→ 仅中间区间分批交给大模型判定。
 *
 * <p>确定性决策按顺序即时落库，后续 mention 可召回前面新建的实体；同一批大模型判定的 mention 之间互不可见。
 *
 * <p>确定性来源（结构化导入）的提及只做同类型同名精确匹配：命中复用（多命中取创建最早者），未命中新建并照常写实体向量；不走向量召回与大模型消歧。
 */
@Slf4j
@Service
@RequiredArgsConstructor
@EnableConfigurationProperties(EntityResolutionProperties.class)
public class IncrementalEntityResolver {

    private static final int CANDIDATE_LIMIT = 5;

    private final TrustedKnowledgeStore store;
    private final DashScopeStructuredOutputClient structuredOutputClient;
    private final KnowledgeAiMeter meter;
    private final EmbeddingService embeddingService;
    private final EmbeddingProperties embeddingProperties;
    private final EntityResolutionProperties resolutionProperties;

    /**
     * 批量消歧文档内全部实体提及。
     *
     * @return mention 键到实体 ID 的映射；消歧失败或结果无效的 mention 不在结果中，由调用方丢弃相关事实
     */
    public Map<MentionKey, UUID> resolveAll(
            RunContext run, Collection<EntityMention> mentions, Runnable executionGuard) {
        if (!EntityResolutionPrompt.OUTPUT_CONTRACT_VERSION.equals(
                run.entityResolutionOutputContractVersion())) {
            throw new IllegalStateException(
                    "不支持的实体消歧输出契约: " + run.entityResolutionOutputContractVersion());
        }
        var unique = new LinkedHashMap<MentionKey, EntityMention>();
        for (var mention : mentions) {
            var key = MentionKey.of(mention);
            if (key.normalizedAlias().isBlank()) {
                log.warn(
                        "[KnowledgeResolution] 丢弃空实体提及: runId={}, mention={}",
                        run.runId(),
                        mention);
                continue;
            }
            // 同一键同时有 LLM 与确定性提及时以确定性提及为准
            var existing = unique.putIfAbsent(key, mention);
            if (existing != null
                    && existing.origin() != ExtractionOrigin.DETERMINISTIC
                    && mention.origin() == ExtractionOrigin.DETERMINISTIC) {
                unique.put(key, mention);
            }
        }

        var resolved = new LinkedHashMap<MentionKey, UUID>();
        var ambiguous = new ArrayList<PendingMention>();
        var needEmbedding = new ArrayList<Map.Entry<MentionKey, EntityMention>>();
        for (var entry : unique.entrySet()) {
            executionGuard.run();
            var exact =
                    store.findExactEntities(
                            run.knowledgeBaseId(),
                            entry.getKey().normalizedAlias(),
                            entry.getKey().entityTypeId());
            if (isDeterministic(entry.getValue())) {
                // 确定性提及只做同类型同名精确匹配；未命中时新建，向量与其余新建提及同批计算
                if (exact.isEmpty()) {
                    needEmbedding.add(entry);
                } else {
                    resolved.put(entry.getKey(), earliest(run, entry.getValue(), exact));
                }
                continue;
            }
            if (exact.size() == 1) {
                resolved.put(entry.getKey(), exact.getFirst().id());
            } else if (exact.size() > 1) {
                ambiguous.add(new PendingMention(entry.getKey(), entry.getValue(), exact, null));
            } else {
                needEmbedding.add(entry);
            }
        }

        var embeddings = embed(run, needEmbedding);
        for (var index = 0; index < needEmbedding.size(); index++) {
            executionGuard.run();
            var key = needEmbedding.get(index).getKey();
            var mention = needEmbedding.get(index).getValue();
            var embedding = embeddings.get(index);
            // 前面的 mention 可能已新建同名同类型实体，先复查精确别名
            var exact =
                    store.findExactEntities(
                            run.knowledgeBaseId(), key.normalizedAlias(), key.entityTypeId());
            if (isDeterministic(mention)) {
                resolved.put(
                        key,
                        exact.isEmpty()
                                ? create(run, mention, key.normalizedAlias(), false, embedding)
                                : earliest(run, mention, exact));
                continue;
            }
            if (exact.size() == 1) {
                resolved.put(key, exact.getFirst().id());
                continue;
            }
            if (exact.size() > 1) {
                ambiguous.add(new PendingMention(key, mention, exact, embedding));
                continue;
            }
            var candidates =
                    store.findEntityCandidates(
                            run.knowledgeBaseId(),
                            key.normalizedAlias(),
                            key.entityTypeId(),
                            embedding,
                            resolutionProperties.candidateMaxDistance(),
                            CANDIDATE_LIMIT);
            var decided = decideDeterministically(run, key, mention, candidates, embedding);
            if (decided != null) {
                resolved.put(key, decided);
            } else {
                ambiguous.add(
                        new PendingMention(
                                key,
                                mention,
                                candidates.stream().map(ScoredEntityCandidate::candidate).toList(),
                                embedding));
            }
        }

        for (var start = 0;
                start < ambiguous.size();
                start += EntityResolutionPrompt.MAX_BATCH_SIZE) {
            executionGuard.run();
            var batch =
                    ambiguous.subList(
                            start,
                            Math.min(
                                    start + EntityResolutionPrompt.MAX_BATCH_SIZE,
                                    ambiguous.size()));
            resolved.putAll(resolveBatch(run, batch));
        }
        return resolved;
    }

    private List<float[]> embed(
            RunContext run, List<Map.Entry<MentionKey, EntityMention>> mentions) {
        if (mentions.isEmpty()) {
            return List.of();
        }
        var texts = mentions.stream().map(entry -> semanticText(entry.getValue())).toList();
        var vectors =
                embeddingService.embedKnowledgeBatch(
                        texts,
                        run.billing(),
                        "entity-candidates:"
                                + TrustedKnowledgeStore.sha256(String.join("\n\n", texts))
                                        .substring(0, 24));
        if (vectors.size() != texts.size()) {
            throw new IllegalStateException("实体候选向量数量与 mention 数量不一致");
        }
        return vectors;
    }

    /** 无候选新建、同名同类型唯一候选或高相似同类型首候选直接关联；需大模型判定时返回 null。 */
    private UUID decideDeterministically(
            RunContext run,
            MentionKey key,
            EntityMention mention,
            List<ScoredEntityCandidate> candidates,
            float[] embedding) {
        if (candidates.isEmpty()) {
            return create(run, mention, key.normalizedAlias(), false, embedding);
        }
        var nearest = candidates.getFirst();
        if (candidates.size() == 1 && isDeterministicMatch(mention, nearest.candidate())) {
            store.addAlias(
                    run.knowledgeBaseId(),
                    nearest.candidate().id(),
                    run.runId(),
                    key.normalizedAlias(),
                    0.95);
            return nearest.candidate().id();
        }
        if (nearest.distance() <= resolutionProperties.autoLinkMaxDistance()
                && sameType(mention, nearest.candidate())) {
            log.debug(
                    "[KnowledgeResolution] 高相似度自动关联: runId={}, mention={}, entityId={}, distance={}",
                    run.runId(),
                    mention.name(),
                    nearest.candidate().id(),
                    nearest.distance());
            store.addAlias(
                    run.knowledgeBaseId(),
                    nearest.candidate().id(),
                    run.runId(),
                    key.normalizedAlias(),
                    0.9);
            return nearest.candidate().id();
        }
        return null;
    }

    /** 一次大模型调用判定一批 mention；整批调用失败或单项结果无效时，对应 mention 不产出结果。 */
    private Map<MentionKey, UUID> resolveBatch(RunContext run, List<PendingMention> batch) {
        var items = new ArrayList<Map<String, Object>>(batch.size());
        var byItemKey = new LinkedHashMap<String, PendingMention>();
        for (var index = 0; index < batch.size(); index++) {
            var itemKey = "m" + index;
            var pending = batch.get(index);
            byItemKey.put(itemKey, pending);
            // 有序 Map 保证序列化稳定，计量输入摘要可幂等复用
            var item = new LinkedHashMap<String, Object>();
            item.put("key", itemKey);
            item.put("mention", mentionPayload(pending.mention()));
            item.put(
                    "candidates",
                    pending.candidates().stream()
                            .map(IncrementalEntityResolver::candidatePayload)
                            .toList());
            items.add(item);
        }
        KnowledgeAiMeter.EntityResolutionBatchDecision output;
        try {
            output = invokeBatch(run, batch, items);
        } catch (TaskExecutionInProgressException inProgress) {
            throw inProgress;
        } catch (RuntimeException failure) {
            log.warn(
                    "[KnowledgeResolution] 批量消歧调用失败，丢弃本批 mention: runId={}, size={}, reason={}",
                    run.runId(),
                    batch.size(),
                    failure.getMessage());
            return Map.of();
        }
        if (log.isDebugEnabled()) {
            log.debug(
                    "[KnowledgeResolution] 结构化返回: runId={}, items={}, decisions={}",
                    run.runId(),
                    JsonUtils.toJsonString(items),
                    JsonUtils.toJsonString(output));
        }
        var decisions = indexDecisions(run, output);
        var resolved = new HashMap<MentionKey, UUID>();
        byItemKey.forEach(
                (itemKey, pending) -> {
                    var decision = decisions.get(itemKey);
                    var invalidReason = validate(decision, pending.candidates());
                    if (invalidReason != null) {
                        log.warn(
                                "[KnowledgeResolution] 丢弃无效消歧结果: runId={}, mention={}, reason={}",
                                run.runId(),
                                pending.mention().name(),
                                invalidReason);
                        return;
                    }
                    resolved.put(pending.key(), apply(run, pending, decision));
                });
        return resolved;
    }

    private KnowledgeAiMeter.EntityResolutionBatchDecision invokeBatch(
            RunContext run, List<PendingMention> batch, List<Map<String, Object>> items) {
        var payload = JsonUtils.toJsonString(Map.of("items", items));
        var prompt = run.entityResolutionUserPrompt().replace("{payload}", payload);
        var resolutionSystemPrompt =
                run.entityResolutionSystemPrompt()
                        + "\n\n"
                        + EntityResolutionPrompt.OUTPUT_INSTRUCTIONS;
        var meteredInput =
                run.entityResolutionPromptDigest()
                        + "|"
                        + run.entityResolutionOutputContractVersion()
                        + "|"
                        + EntityResolutionPrompt.STRUCTURED_OUTPUT_FORMAT_VERSION
                        + "|"
                        + EntityResolutionPrompt.OUTPUT_INSTRUCTIONS
                        + "|"
                        + prompt;
        var unitKey =
                "mentions:"
                        + TrustedKnowledgeStore.sha256(
                                        batch.stream()
                                                .map(pending -> pending.key().value())
                                                .collect(Collectors.joining("\n")))
                                .substring(0, 24)
                        + ":"
                        + EntityResolutionPrompt.STRUCTURED_OUTPUT_FORMAT_VERSION;
        return meter.invokeEntityResolution(
                run.billing(),
                "knowledge-resolution",
                unitKey,
                run.entityResolutionModelId(),
                meteredInput,
                EntityResolutionPrompt.MAX_RESPONSE_LENGTH,
                () ->
                        structuredOutputClient.call(
                                run.entityResolutionModelId(),
                                resolutionSystemPrompt,
                                prompt,
                                EntityResolutionPrompt.OUTPUT_SCHEMA_NAME,
                                EntityResolutionPrompt.OUTPUT_SCHEMA,
                                KnowledgeAiMeter.EntityResolutionBatchDecision.class));
    }

    /** 按 key 索引决策；重复 key 视为无效，不采纳任何一条。 */
    private Map<String, KnowledgeAiMeter.EntityResolutionDecision> indexDecisions(
            RunContext run, KnowledgeAiMeter.EntityResolutionBatchDecision output) {
        var indexed = new HashMap<String, KnowledgeAiMeter.EntityResolutionDecision>();
        if (output == null || output.decisions() == null) {
            return indexed;
        }
        var duplicated = new java.util.HashSet<String>();
        for (var decision : output.decisions()) {
            if (decision == null || decision.key() == null) {
                continue;
            }
            if (indexed.putIfAbsent(decision.key(), decision) != null) {
                duplicated.add(decision.key());
            }
        }
        duplicated.forEach(
                key -> {
                    log.warn(
                            "[KnowledgeResolution] 消歧结果 key 重复: runId={}, key={}",
                            run.runId(),
                            key);
                    indexed.remove(key);
                });
        return indexed;
    }

    /** 校验单条决策，合法返回 null，否则返回原因。 */
    private String validate(
            KnowledgeAiMeter.EntityResolutionDecision decision, List<EntityCandidate> candidates) {
        if (decision == null) {
            return "缺少该 mention 的决策";
        }
        var action = decision.action();
        if (action == null || !EntityResolutionPrompt.ACTIONS.contains(action)) {
            return "action 不受支持: " + action;
        }
        if ("LINK".equals(action)) {
            if (decision.entityId() == null || decision.entityId().isBlank()) {
                return "LINK 的 entityId 必须是候选 UUID 字符串";
            }
            final UUID entityId;
            try {
                entityId = UUID.fromString(decision.entityId());
            } catch (IllegalArgumentException failure) {
                return "LINK 的 entityId 不是有效 UUID";
            }
            if (candidates.stream().noneMatch(candidate -> candidate.id().equals(entityId))) {
                return "LINK 的 entityId 不在当前候选集合中";
            }
            return null;
        }
        if (decision.entityId() != null) {
            return action + " 的 entityId 必须是 null";
        }
        return null;
    }

    private UUID apply(
            RunContext run,
            PendingMention pending,
            KnowledgeAiMeter.EntityResolutionDecision decision) {
        var alias = pending.key().normalizedAlias();
        return switch (decision.action()) {
            case "LINK" -> {
                var entityId = UUID.fromString(decision.entityId());
                store.addAlias(run.knowledgeBaseId(), entityId, run.runId(), alias, 0.9);
                yield entityId;
            }
            case "CREATE" -> create(run, pending.mention(), alias, false, pending.embedding());
            case "REVIEW" -> create(run, pending.mention(), alias, true, pending.embedding());
            default -> throw new IllegalStateException("未处理的实体消歧 action: " + decision.action());
        };
    }

    private static boolean isDeterministic(EntityMention mention) {
        return mention.origin() == ExtractionOrigin.DETERMINISTIC;
    }

    /** 确定性提及精确命中多个实体时取创建最早者（{@code findExactEntities} 已按创建时间排序）并告警，不报错。 */
    private static UUID earliest(
            RunContext run, EntityMention mention, List<EntityCandidate> exact) {
        if (exact.size() > 1) {
            log.warn(
                    "[KnowledgeResolution] 确定性提及精确命中多个实体，取创建最早者: runId={}, mention={}, type={}, count={}, entityId={}",
                    run.runId(),
                    mention.name(),
                    mention.entityTypeCode(),
                    exact.size(),
                    exact.getFirst().id());
        }
        return exact.getFirst().id();
    }

    private boolean isDeterministicMatch(EntityMention mention, EntityCandidate candidate) {
        return TrustedKnowledgeStore.normalize(candidate.name())
                        .equals(TrustedKnowledgeStore.normalize(mention.name()))
                && sameType(mention, candidate);
    }

    private boolean sameType(EntityMention mention, EntityCandidate candidate) {
        return mention.entityTypeId().equals(candidate.typeId());
    }

    /** 大模型判定只需名称、类型编码与描述，不暴露类型 ID 与来源。 */
    private static Map<String, Object> mentionPayload(EntityMention mention) {
        var payload = new LinkedHashMap<String, Object>();
        payload.put("name", mention.name());
        payload.put("type", mention.entityTypeCode());
        payload.put("description", mention.description());
        return payload;
    }

    private static Map<String, Object> candidatePayload(EntityCandidate candidate) {
        var payload = new LinkedHashMap<String, Object>();
        payload.put("id", candidate.id());
        payload.put("name", candidate.name());
        payload.put("type", candidate.typeCode());
        payload.put("description", candidate.description());
        return payload;
    }

    private UUID create(
            RunContext run,
            EntityMention mention,
            String normalizedAlias,
            boolean review,
            float[] mentionEmbedding) {
        var entityId =
                store.createOrAliasEntity(
                        run.knowledgeBaseId(),
                        run.runId(),
                        mention.name().trim(),
                        mention.entityTypeId(),
                        mention.typeCandidateId(),
                        mention.description(),
                        normalizedAlias,
                        review);
        if (mentionEmbedding != null) {
            store.upsertEntityEmbedding(
                    entityId,
                    run.knowledgeBaseId(),
                    run.runId(),
                    embeddingProperties.model(),
                    mentionEmbedding);
        }
        return entityId;
    }

    private String semanticText(EntityMention mention) {
        return "%s\n%s\n%s"
                .formatted(
                        mention.name(),
                        mention.entityTypeCode() == null ? "" : mention.entityTypeCode(),
                        mention.description() == null ? "" : mention.description());
    }

    /**
     * 实体提及。
     *
     * @param entityTypeId run 冻结快照中的生效实体类型 ID（候选未生效时为回退类型）
     * @param entityTypeCode 类型编码，仅用于向量化文本、大模型判定与日志
     * @param typeCandidateId 以回退类型写入时关联的 OBSERVING 实体类型候选，可为 null
     * @param origin 提及所在块的抽取来源
     */
    public record EntityMention(
            String name,
            UUID entityTypeId,
            String entityTypeCode,
            String description,
            UUID typeCandidateId,
            ExtractionOrigin origin) {

        public EntityMention {
            Objects.requireNonNull(entityTypeId, "entityTypeId 不能为空");
            Objects.requireNonNull(origin, "origin 不能为空");
        }
    }

    /** 文档内 mention 去重键：实体类型 ID + 规范化名称，不含来源。 */
    public record MentionKey(UUID entityTypeId, String normalizedAlias) {

        public static MentionKey of(EntityMention mention) {
            return new MentionKey(
                    mention.entityTypeId(),
                    TrustedKnowledgeStore.normalize(mention.name() == null ? "" : mention.name()));
        }

        String value() {
            return entityTypeId + "|" + normalizedAlias;
        }
    }

    private record PendingMention(
            MentionKey key,
            EntityMention mention,
            List<EntityCandidate> candidates,
            float[] embedding) {}
}
