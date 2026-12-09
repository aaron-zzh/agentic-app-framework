package com.xuejiai.aaf.framework.engine.knowledge.ontology;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

import com.xuejiai.aaf.common.util.JsonUtils;
import com.xuejiai.aaf.framework.engine.knowledge.embedding.EmbeddingProperties;
import com.xuejiai.aaf.framework.engine.knowledge.embedding.EmbeddingService;
import com.xuejiai.aaf.framework.engine.knowledge.graph.ExtractedCandidate;
import com.xuejiai.aaf.framework.engine.knowledge.graph.ExtractionContract;
import com.xuejiai.aaf.framework.engine.knowledge.ontology.OntologyStore.CandidateRow;
import com.xuejiai.aaf.framework.engine.knowledge.ontology.OntologyStore.NewCandidate;
import com.xuejiai.aaf.framework.engine.knowledge.ontology.OntologyStore.ScoredTarget;
import com.xuejiai.aaf.framework.engine.knowledge.trusted.KnowledgeAiMeter;
import com.xuejiai.aaf.framework.engine.knowledge.trusted.TrustedKnowledgeStore;
import com.xuejiai.aaf.framework.engine.knowledge.trusted.TrustedKnowledgeStore.RunContext;
import com.xuejiai.aaf.framework.engine.meta.runtime.TaskExecutionInProgressException;
import com.xuejiai.aaf.framework.intelligent.ai.chat.DashScopeStructuredOutputClient;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;

/**
 * 文档级本体候选归一。
 *
 * <p>流程：按「kind + 规范化名称」去重 → 精确匹配（快照生效项 code / 名称 / 反向名称、指向快照内生效项的同义词、已有候选）→ 其余候选与缺向量的生效项、OBSERVING
 * 候选一次批量向量化 → 按余弦距离分档（≤ autoMapMaxDistance 直接映射，≤ judgeMaxDistance 送模型，其余新建候选）→ 中间区间每批 ≤ {@link
 * OntologyNormalizationPrompt#MAX_BATCH_SIZE} 项交给模型判断 SAME / SUSPECT / NEW。
 *
 * <p>映射目标只取 run 冻结快照中的生效项；同义词或候选终结目标不在快照内时按未命中处理，由追平回填收敛。距离分档取平台配置 {@link OntologyProperties}，知识库级
 * settings 不覆盖（覆盖需同步计入 fingerprint）。确定性决策即时落库，后续候选可召回本次新建的候选。
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class OntologyCandidateNormalizer {

    private static final String AUTO_MAP = "AUTO_MAP";
    private static final String OBSERVING = "OBSERVING";
    private static final String CANDIDATE = "CANDIDATE";

    private final OntologyStore store;
    private final DashScopeStructuredOutputClient structuredOutputClient;
    private final KnowledgeAiMeter meter;
    private final EmbeddingService embeddingService;
    private final EmbeddingProperties embeddingProperties;
    private final OntologyProperties properties;
    private final TransactionTemplate transactionTemplate;

    /** 文档级批量归一；结果只依赖 run 冻结快照、库内当前同义词/候选与模型判断。 */
    public NormalizationResult normalizeAll(
            RunContext run, List<ExtractedCandidate> candidates, Runnable executionGuard) {
        if (!OntologyNormalizationPrompt.OUTPUT_CONTRACT_VERSION.equals(
                run.ontologyNormalizationOutputContractVersion())) {
            throw new IllegalStateException(
                    "不支持的本体归一输出契约: " + run.ontologyNormalizationOutputContractVersion());
        }
        var snapshot = Objects.requireNonNull(run.ontology(), "run 未冻结本体快照");
        var unique = new LinkedHashMap<String, Pending>();
        for (var candidate : candidates) {
            var kind = candidate.kind();
            var normalized = ExtractionContract.normalizeCandidateName(candidate.name());
            if ((!OntologyStore.ENTITY_TYPE.equals(kind)
                            && !OntologyStore.RELATION_TYPE.equals(kind))
                    || normalized.isEmpty()) {
                continue;
            }
            var key = NormalizationResult.key(kind, candidate.name());
            unique.putIfAbsent(key, new Pending(key, kind, normalized, candidate));
        }
        var result = new LinkedHashMap<String, CandidateResolution>();
        if (unique.isEmpty()) {
            return new NormalizationResult(result);
        }

        var vocabulary = Vocabulary.of(snapshot);
        var synonyms = new HashMap<String, Map<String, Target>>();
        var unmatched = new ArrayList<Pending>();
        for (var pending : unique.values()) {
            executionGuard.run();
            var target = vocabulary.exact(pending.kind(), pending.normalizedName());
            if (target == null) {
                target =
                        synonyms.computeIfAbsent(
                                        pending.kind(), kind -> loadSynonyms(run, kind, vocabulary))
                                .get(pending.normalizedName());
            }
            if (target != null) {
                result.put(pending.key(), mapToItem(run, pending, target, false));
                continue;
            }
            var existing =
                    store.findCandidate(
                            run.knowledgeBaseId(), pending.kind(), pending.normalizedName());
            if (existing.isPresent()) {
                result.put(pending.key(), fromCandidate(run, existing.get(), vocabulary));
                continue;
            }
            unmatched.add(pending);
        }
        if (unmatched.isEmpty()) {
            return new NormalizationResult(result);
        }

        var recall = prepareRecall(run, unmatched, vocabulary);
        var judging = new ArrayList<Judging>();
        for (var index = 0; index < unmatched.size(); index++) {
            executionGuard.run();
            var pending = unmatched.get(index);
            var embedding = recall.embeddings().get(index);
            var nearest =
                    store.findNearestTargets(
                            run.knowledgeBaseId(),
                            pending.kind(),
                            vocabulary.ids(pending.kind()),
                            recall.observingIds(pending.kind()),
                            embeddingProperties.model(),
                            embedding,
                            properties.judgeMaxDistance(),
                            OntologyNormalizationPrompt.MAX_NEAREST);
            if (nearest.isEmpty()) {
                result.put(pending.key(), createCandidate(run, pending, embedding, null, recall));
                continue;
            }
            var first = nearest.getFirst();
            if (first.distance() <= properties.autoMapMaxDistance()) {
                var target = recall.target(first, vocabulary);
                result.put(
                        pending.key(),
                        target.candidateId() == null
                                ? mapToItem(run, pending, target, true)
                                : new CandidateResolution.Observe(target.candidateId()));
                continue;
            }
            judging.add(new Judging(pending, embedding, nearest));
        }

        for (var start = 0;
                start < judging.size();
                start += OntologyNormalizationPrompt.MAX_BATCH_SIZE) {
            executionGuard.run();
            var batch =
                    judging.subList(
                            start,
                            Math.min(
                                    start + OntologyNormalizationPrompt.MAX_BATCH_SIZE,
                                    judging.size()));
            result.putAll(judgeBatch(run, batch, vocabulary, recall));
        }
        return new NormalizationResult(result);
    }

    // ------------------------------------------------------------------ 精确匹配

    /** 只保留指向快照内生效项的同义词；指向快照之后才生效的项按未命中处理。 */
    private Map<String, Target> loadSynonyms(RunContext run, String kind, Vocabulary vocabulary) {
        var indexed = new HashMap<String, Target>();
        for (var synonym : store.findSynonyms(run.knowledgeBaseId(), kind)) {
            var item = vocabulary.byId(synonym.targetId());
            if (item == null || !item.kind().equals(kind)) {
                continue;
            }
            indexed.put(synonym.normalizedText(), item.withInverse(synonym.inverse()));
        }
        return indexed;
    }

    /** 已有候选：OBSERVING 附着；REJECTED 不计数；EXPIRED 复活；MAPPED / PROMOTED 的目标在快照内则映射，否则附着到该候选等待追平回填。 */
    private CandidateResolution fromCandidate(
            RunContext run, CandidateRow row, Vocabulary vocabulary) {
        return switch (row.status()) {
            case "REJECTED" -> new CandidateResolution.Rejected(row.id());
            case "EXPIRED" -> {
                transactionTemplate.executeWithoutResult(
                        status ->
                                store.updateCandidateStatus(
                                        run.knowledgeBaseId(),
                                        row.id(),
                                        OBSERVING,
                                        null,
                                        null,
                                        null));
                yield new CandidateResolution.Observe(row.id());
            }
            case "MAPPED", "PROMOTED" -> {
                var targetId =
                        "MAPPED".equals(row.status()) ? row.mappedTargetId() : row.promotedItemId();
                var item = vocabulary.byId(targetId);
                yield item == null || !item.kind().equals(row.kind())
                        ? new CandidateResolution.Observe(row.id())
                        : item.toResolution();
            }
            default -> new CandidateResolution.Observe(row.id());
        };
    }

    // ------------------------------------------------------------------ 向量召回

    /** 一次批量向量化：未命中候选 + 快照中缺当前模型向量的生效项 + 缺向量的 OBSERVING 候选；补齐的向量写入本体向量表，计入本 run。 */
    private Recall prepareRecall(RunContext run, List<Pending> unmatched, Vocabulary vocabulary) {
        var model = embeddingProperties.model();
        var kinds = unmatched.stream().map(Pending::kind).collect(Collectors.toSet());
        var observing = new HashMap<UUID, CandidateRow>();
        var observingIds = new HashMap<String, Set<UUID>>();
        for (var kind : kinds) {
            var ids = new HashSet<UUID>();
            for (var row : store.findCandidates(run.knowledgeBaseId(), kind, OBSERVING)) {
                observing.put(row.id(), row);
                ids.add(row.id());
            }
            observingIds.put(kind, ids);
        }

        var texts = new ArrayList<String>();
        unmatched.forEach(
                pending ->
                        texts.add(
                                semanticText(
                                        pending.candidate().name(),
                                        pending.candidate().definition())));
        var missing = new ArrayList<MissingEmbedding>();
        for (var kind : kinds.stream().sorted().toList()) {
            var embedded = store.findEmbeddedTargets(run.knowledgeBaseId(), kind, model);
            for (var item : vocabulary.items(kind)) {
                if (!embedded.contains(item.itemId())) {
                    missing.add(new MissingEmbedding(kind, item.itemId()));
                    texts.add(semanticText(item.name(), item.definition()));
                }
            }
        }
        var embeddedCandidates = store.findEmbeddedTargets(run.knowledgeBaseId(), CANDIDATE, model);
        observing.values().stream()
                .filter(row -> !embeddedCandidates.contains(row.id()))
                .sorted(Comparator.comparing(CandidateRow::id))
                .forEach(
                        row -> {
                            missing.add(new MissingEmbedding(CANDIDATE, row.id()));
                            texts.add(semanticText(row.displayName(), row.definition()));
                        });

        var vectors =
                embeddingService.embedKnowledgeBatch(
                        texts,
                        run.billing(),
                        "ontology-candidates:"
                                + TrustedKnowledgeStore.sha256(String.join("\n\n", texts))
                                        .substring(0, 24));
        if (vectors.size() != texts.size()) {
            throw new IllegalStateException("本体归一向量数量与输入数量不一致");
        }
        if (!missing.isEmpty()) {
            transactionTemplate.executeWithoutResult(
                    status -> {
                        for (var index = 0; index < missing.size(); index++) {
                            var entry = missing.get(index);
                            store.insertEmbedding(
                                    run.knowledgeBaseId(),
                                    entry.targetKind(),
                                    entry.targetId(),
                                    model,
                                    vectors.get(unmatched.size() + index));
                        }
                    });
        }
        return new Recall(
                List.copyOf(vectors.subList(0, unmatched.size())), observing, observingIds);
    }

    // ------------------------------------------------------------------ 模型判断

    /** 一次模型调用判断一批候选；整批调用失败按 NEW 处理，单项结果无效也按 NEW 处理，不丢事实。 */
    private Map<String, CandidateResolution> judgeBatch(
            RunContext run, List<Judging> batch, Vocabulary vocabulary, Recall recall) {
        var items = new ArrayList<Map<String, Object>>(batch.size());
        var targetsByItem = new LinkedHashMap<String, Map<String, Target>>();
        var judgingByItem = new LinkedHashMap<String, Judging>();
        for (var index = 0; index < batch.size(); index++) {
            var itemKey = "n" + index;
            var judging = batch.get(index);
            var targets = new LinkedHashMap<String, Target>();
            var nearest = new ArrayList<Map<String, Object>>();
            for (var scored : judging.nearest()) {
                var target = recall.target(scored, vocabulary);
                addNearest(targets, nearest, target);
                if (target.inverseName() != null) {
                    addNearest(targets, nearest, target.withInverse(true));
                }
            }
            targetsByItem.put(itemKey, targets);
            judgingByItem.put(itemKey, judging);
            var candidate = new LinkedHashMap<String, Object>();
            candidate.put("kind", judging.pending().kind());
            candidate.put("name", judging.pending().candidate().name());
            candidate.put("definition", judging.pending().candidate().definition());
            // 有序 Map 保证序列化稳定，计量输入摘要可幂等复用
            var item = new LinkedHashMap<String, Object>();
            item.put("key", itemKey);
            item.put("candidate", candidate);
            item.put("nearest", nearest);
            items.add(item);
        }

        OntologyMappingDecision invoked;
        try {
            invoked = invokeBatch(run, batch, items);
        } catch (TaskExecutionInProgressException inProgress) {
            throw inProgress;
        } catch (RuntimeException failure) {
            log.warn(
                    "[OntologyNormalization] 批量同义判断失败，本批按新候选处理: runId={}, size={}, reason={}",
                    run.runId(),
                    batch.size(),
                    failure.getMessage());
            invoked = null;
        }
        final var output = invoked;
        var decisions = indexDecisions(run, output);
        var resolved = new LinkedHashMap<String, CandidateResolution>();
        judgingByItem.forEach(
                (itemKey, judging) -> {
                    var pending = judging.pending();
                    var decision = decisions.get(itemKey);
                    var targets = targetsByItem.get(itemKey);
                    var invalidReason = output == null ? null : validate(decision, targets);
                    if (output == null || invalidReason != null) {
                        if (invalidReason != null) {
                            log.warn(
                                    "[OntologyNormalization] 丢弃无效同义判断，按新候选处理: runId={}, candidate={}, reason={}",
                                    run.runId(),
                                    pending.normalizedName(),
                                    invalidReason);
                        }
                        resolved.put(
                                pending.key(),
                                createCandidate(run, pending, judging.embedding(), null, recall));
                        return;
                    }
                    var target =
                            decision.targetKey() == null ? null : targets.get(decision.targetKey());
                    var resolution =
                            switch (decision.action()) {
                                case OntologyNormalizationPrompt.SAME ->
                                        target.candidateId() == null
                                                ? mapToItem(run, pending, target, true)
                                                : new CandidateResolution.Observe(
                                                        target.candidateId());
                                case OntologyNormalizationPrompt.SUSPECT ->
                                        createCandidate(
                                                run,
                                                pending,
                                                judging.embedding(),
                                                target.candidateId() == null
                                                        ? target.itemId()
                                                        : target.candidateId(),
                                                recall);
                                default ->
                                        createCandidate(
                                                run, pending, judging.embedding(), null, recall);
                            };
                    resolved.put(pending.key(), resolution);
                });
        return resolved;
    }

    private static void addNearest(
            Map<String, Target> targets, List<Map<String, Object>> nearest, Target target) {
        var targetKey = "t" + targets.size();
        targets.put(targetKey, target);
        var entry = new LinkedHashMap<String, Object>();
        entry.put("targetKey", targetKey);
        entry.put("kind", target.kind());
        entry.put("status", target.candidateId() == null ? "ACTIVE" : CANDIDATE);
        entry.put("code", target.code());
        entry.put("name", target.inverse() ? target.inverseName() : target.name());
        entry.put("definition", target.definition());
        entry.put("inverse", target.inverse());
        nearest.add(entry);
    }

    private OntologyMappingDecision invokeBatch(
            RunContext run, List<Judging> batch, List<Map<String, Object>> items) {
        var payload = JsonUtils.toJsonString(Map.of("items", items));
        var prompt = run.ontologyNormalizationUserPrompt().replace("{payload}", payload);
        var systemPrompt =
                run.ontologyNormalizationSystemPrompt()
                        + "\n\n"
                        + OntologyNormalizationPrompt.OUTPUT_INSTRUCTIONS;
        var meteredInput =
                run.ontologyNormalizationPromptDigest()
                        + "|"
                        + run.ontologyNormalizationOutputContractVersion()
                        + "|"
                        + OntologyNormalizationPrompt.STRUCTURED_OUTPUT_FORMAT_VERSION
                        + "|"
                        + OntologyNormalizationPrompt.OUTPUT_INSTRUCTIONS
                        + "|"
                        + prompt;
        var unitKey =
                "ontology:"
                        + TrustedKnowledgeStore.sha256(
                                        batch.stream()
                                                .map(judging -> judging.pending().key())
                                                .collect(Collectors.joining("\n")))
                                .substring(0, 24)
                        + ":"
                        + OntologyNormalizationPrompt.STRUCTURED_OUTPUT_FORMAT_VERSION;
        return meter.invokeOntologyNormalization(
                run.billing(),
                OntologyNormalizationPrompt.STAGE,
                unitKey,
                run.entityResolutionModelId(),
                meteredInput,
                OntologyNormalizationPrompt.MAX_RESPONSE_LENGTH,
                () ->
                        structuredOutputClient.call(
                                run.entityResolutionModelId(),
                                systemPrompt,
                                prompt,
                                OntologyNormalizationPrompt.OUTPUT_SCHEMA_NAME,
                                OntologyNormalizationPrompt.OUTPUT_SCHEMA,
                                OntologyMappingDecision.class));
    }

    /** 按 key 索引决策；重复 key 视为无效，不采纳任何一条。 */
    private Map<String, OntologyMappingDecision.Mapping> indexDecisions(
            RunContext run, OntologyMappingDecision output) {
        var indexed = new HashMap<String, OntologyMappingDecision.Mapping>();
        if (output == null || output.decisions() == null) {
            return indexed;
        }
        var duplicated = new HashSet<String>();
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
                            "[OntologyNormalization] 同义判断 key 重复: runId={}, key={}",
                            run.runId(),
                            key);
                    indexed.remove(key);
                });
        return indexed;
    }

    /** 校验单条决策，合法返回 null，否则返回原因。 */
    private static String validate(
            OntologyMappingDecision.Mapping decision, Map<String, Target> targets) {
        if (decision == null) {
            return "缺少该候选的决策";
        }
        var action = decision.action();
        if (action == null || !OntologyNormalizationPrompt.ACTIONS.contains(action)) {
            return "action 不受支持: " + action;
        }
        if (OntologyNormalizationPrompt.NEW.equals(action)) {
            return decision.targetKey() == null ? null : "NEW 的 targetKey 必须是 null";
        }
        if (decision.targetKey() == null || !targets.containsKey(decision.targetKey())) {
            return action + " 的 targetKey 不在本项 nearest 中";
        }
        return null;
    }

    // ------------------------------------------------------------------ 写入

    /** 映射到快照生效项；向量或模型判定的写法登记为同义词（AUTO_MAP，不产生新版本），同写法的 OBSERVING 候选置为 MAPPED。 */
    private CandidateResolution mapToItem(
            RunContext run, Pending pending, Target target, boolean registerSynonym) {
        transactionTemplate.executeWithoutResult(
                status -> {
                    if (registerSynonym) {
                        store.insertSynonym(
                                run.knowledgeBaseId(),
                                target.kind(),
                                target.itemId(),
                                pending.normalizedName(),
                                pending.candidate().name().strip(),
                                target.inverse(),
                                AUTO_MAP,
                                run.runId());
                    }
                    store.findCandidate(
                                    run.knowledgeBaseId(), pending.kind(), pending.normalizedName())
                            .filter(row -> OBSERVING.equals(row.status()))
                            .ifPresent(
                                    row ->
                                            store.updateCandidateStatus(
                                                    run.knowledgeBaseId(),
                                                    row.id(),
                                                    "MAPPED",
                                                    target.itemId(),
                                                    null,
                                                    null));
                });
        return target.toResolution();
    }

    /** 新建 OBSERVING 候选并写入其向量；同写法已被并发写入时按已有行处理。新候选加入召回范围，供后续候选匹配。 */
    private CandidateResolution createCandidate(
            RunContext run,
            Pending pending,
            float[] embedding,
            UUID suspectTargetId,
            Recall recall) {
        var candidate = pending.candidate();
        var code =
                candidate.code() != null
                                && ExtractionContract.CODE_PATTERN
                                        .matcher(candidate.code())
                                        .matches()
                        ? candidate.code()
                        : ExtractionContract.fallbackCode(pending.kind(), candidate.name());
        UUID parentTypeId = null;
        if (OntologyStore.ENTITY_TYPE.equals(pending.kind())
                && candidate.parentType() != null
                && !candidate.parentType().isBlank()) {
            parentTypeId =
                    run.ontology()
                            .entityType(candidate.parentType())
                            .map(EntityTypeDef::id)
                            .orElse(null);
        }
        var draft =
                new NewCandidate(
                        pending.kind(),
                        pending.normalizedName(),
                        candidate.name().strip(),
                        code,
                        candidate.definition() == null ? "" : candidate.definition().strip(),
                        parentTypeId,
                        suspectTargetId,
                        run.runId());
        var row =
                transactionTemplate.execute(
                        status -> {
                            var inserted = store.insertCandidate(run.knowledgeBaseId(), draft);
                            store.insertEmbedding(
                                    run.knowledgeBaseId(),
                                    CANDIDATE,
                                    inserted.id(),
                                    embeddingProperties.model(),
                                    embedding);
                            return inserted;
                        });
        if ("REJECTED".equals(row.status())) {
            return new CandidateResolution.Rejected(row.id());
        }
        if (OBSERVING.equals(row.status())) {
            recall.addObserving(row);
        }
        return new CandidateResolution.Observe(row.id());
    }

    private static String semanticText(String name, String definition) {
        return "%s\n%s".formatted(name.strip(), definition == null ? "" : definition.strip());
    }

    // ------------------------------------------------------------------ 类型

    /** 归一结果；键为 {@link #key(String, String)}，同一文档内 kind 与规范化名称相同的候选结果相同（候选 key 只在块内唯一）。 */
    public record NormalizationResult(Map<String, CandidateResolution> byCandidateKey) {

        public NormalizationResult {
            byCandidateKey = Map.copyOf(byCandidateKey);
        }

        public static String key(String kind, String name) {
            return kind + "|" + ExtractionContract.normalizeCandidateName(name);
        }

        /** 返回候选的归一结果；kind 非法或名称为空的候选没有结果。 */
        public CandidateResolution resolve(ExtractedCandidate candidate) {
            return byCandidateKey.get(key(candidate.kind(), candidate.name()));
        }
    }

    public sealed interface CandidateResolution {

        /** 映射到快照生效项；inverse 为 true 表示命中关系的反向写法，实例写入时交换主客体。 */
        record MapToItem(String kind, UUID itemId, String code, boolean inverse)
                implements CandidateResolution {}

        /** 附着到 OBSERVING 候选（含本次新建）；实例按回退类型或未归类写入并引用该候选。 */
        record Observe(UUID candidateId) implements CandidateResolution {}

        /** 命中已驳回候选：不计数，实例按回退类型或未归类写入。 */
        record Rejected(UUID candidateId) implements CandidateResolution {}
    }

    private record Pending(
            String key, String kind, String normalizedName, ExtractedCandidate candidate) {}

    private record Judging(Pending pending, float[] embedding, List<ScoredTarget> nearest) {}

    private record MissingEmbedding(String targetKind, UUID targetId) {}

    /** 归一目标：生效项（candidateId 为 null）或 OBSERVING 候选（itemId 为 null）。 */
    private record Target(
            String kind,
            UUID itemId,
            UUID candidateId,
            String code,
            String name,
            String definition,
            String inverseName,
            boolean inverse) {

        Target withInverse(boolean value) {
            return new Target(
                    kind, itemId, candidateId, code, name, definition, inverseName, value);
        }

        CandidateResolution toResolution() {
            return new CandidateResolution.MapToItem(kind, itemId, code, inverse);
        }
    }

    /** run 冻结快照的词表索引。 */
    private record Vocabulary(
            Map<String, Map<String, Target>> exactByKind,
            Map<UUID, Target> byId,
            Map<String, List<Target>> itemsByKind) {

        static Vocabulary of(OntologySnapshot snapshot) {
            var exact = new HashMap<String, Map<String, Target>>();
            var byId = new HashMap<UUID, Target>();
            var items = new HashMap<String, List<Target>>();
            for (var type : snapshot.entityTypes()) {
                var target =
                        new Target(
                                OntologyStore.ENTITY_TYPE,
                                type.id(),
                                null,
                                type.code(),
                                type.name(),
                                type.definition(),
                                null,
                                false);
                register(exact, byId, items, target);
            }
            for (var type : snapshot.relationTypes()) {
                var target =
                        new Target(
                                OntologyStore.RELATION_TYPE,
                                type.id(),
                                null,
                                type.code(),
                                type.name(),
                                type.definition(),
                                type.inverseName(),
                                false);
                register(exact, byId, items, target);
            }
            // 反向名称最后登记，不覆盖编码与名称的正向命中
            for (var type : snapshot.relationTypes()) {
                if (type.inverseName() != null) {
                    exact.get(OntologyStore.RELATION_TYPE)
                            .putIfAbsent(
                                    ExtractionContract.normalizeCandidateName(type.inverseName()),
                                    byId.get(type.id()).withInverse(true));
                }
            }
            return new Vocabulary(exact, byId, items);
        }

        private static void register(
                Map<String, Map<String, Target>> exact,
                Map<UUID, Target> byId,
                Map<String, List<Target>> items,
                Target target) {
            var index = exact.computeIfAbsent(target.kind(), kind -> new HashMap<>());
            index.putIfAbsent(ExtractionContract.normalizeCandidateName(target.code()), target);
            index.putIfAbsent(ExtractionContract.normalizeCandidateName(target.name()), target);
            byId.put(target.itemId(), target);
            items.computeIfAbsent(target.kind(), kind -> new ArrayList<>()).add(target);
        }

        Target exact(String kind, String normalizedName) {
            return exactByKind.getOrDefault(kind, Map.of()).get(normalizedName);
        }

        Target byId(UUID id) {
            return id == null ? null : byId.get(id);
        }

        List<Target> items(String kind) {
            return itemsByKind.getOrDefault(kind, List.of());
        }

        Set<UUID> ids(String kind) {
            return items(kind).stream().map(Target::itemId).collect(Collectors.toSet());
        }
    }

    /** 向量召回上下文：未命中候选的向量与 OBSERVING 候选范围（含本次新建）。 */
    private record Recall(
            List<float[]> embeddings,
            Map<UUID, CandidateRow> observing,
            Map<String, Set<UUID>> observingIdsByKind) {

        Set<UUID> observingIds(String kind) {
            return Set.copyOf(observingIdsByKind.getOrDefault(kind, Set.of()));
        }

        void addObserving(CandidateRow row) {
            observing.put(row.id(), row);
            observingIdsByKind.computeIfAbsent(row.kind(), kind -> new HashSet<>()).add(row.id());
        }

        Target target(ScoredTarget scored, Vocabulary vocabulary) {
            if (CANDIDATE.equals(scored.targetKind())) {
                var row = observing.get(scored.targetId());
                if (row == null) {
                    throw new IllegalStateException("召回的候选不在 OBSERVING 范围内: " + scored.targetId());
                }
                return new Target(
                        row.kind(),
                        null,
                        row.id(),
                        row.codeSuggestion(),
                        row.displayName(),
                        row.definition(),
                        null,
                        false);
            }
            var item = vocabulary.byId(scored.targetId());
            if (item == null) {
                throw new IllegalStateException("召回的本体项不在 run 快照内: " + scored.targetId());
            }
            return item;
        }
    }
}
