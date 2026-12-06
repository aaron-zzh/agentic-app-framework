package com.xuejiai.aaf.framework.engine.knowledge.graph;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;

import org.springframework.ai.chat.client.ResponseEntity;
import org.springframework.stereotype.Service;

import com.xuejiai.aaf.common.util.JsonUtils;
import com.xuejiai.aaf.framework.engine.knowledge.ontology.EntityTypeDef;
import com.xuejiai.aaf.framework.engine.knowledge.ontology.FactRelationNormalizer;
import com.xuejiai.aaf.framework.engine.knowledge.ontology.OntologyCandidateNormalizer;
import com.xuejiai.aaf.framework.engine.knowledge.ontology.OntologyCandidateNormalizer.CandidateResolution;
import com.xuejiai.aaf.framework.engine.knowledge.ontology.OntologyCandidateNormalizer.NormalizationResult;
import com.xuejiai.aaf.framework.engine.knowledge.ontology.OntologySnapshot;
import com.xuejiai.aaf.framework.engine.knowledge.ontology.RelationTypeDef;
import com.xuejiai.aaf.framework.engine.knowledge.trusted.FocusExtractionContextAssembler.FocusContext;
import com.xuejiai.aaf.framework.engine.knowledge.trusted.IncrementalEntityResolver;
import com.xuejiai.aaf.framework.engine.knowledge.trusted.IncrementalEntityResolver.EntityMention;
import com.xuejiai.aaf.framework.engine.knowledge.trusted.IncrementalEntityResolver.MentionKey;
import com.xuejiai.aaf.framework.engine.knowledge.trusted.KnowledgeAiMeter;
import com.xuejiai.aaf.framework.engine.knowledge.trusted.TrustedKnowledgeStore;
import com.xuejiai.aaf.framework.engine.knowledge.trusted.TrustedKnowledgeStore.FactAssertion;
import com.xuejiai.aaf.framework.engine.knowledge.trusted.TrustedKnowledgeStore.FactRelation;
import com.xuejiai.aaf.framework.engine.knowledge.trusted.TrustedKnowledgeStore.RunContext;
import com.xuejiai.aaf.framework.engine.meta.runtime.NonRetryableTaskException;
import com.xuejiai.aaf.framework.intelligent.ai.chat.DashScopeStructuredOutputClient;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;

/**
 * 从焦点块抽取可验证事实并写入 PostgreSQL 真理表。
 *
 * <p>分两步：{@link #extract} 逐块调用大模型抽取并校验，不落库；{@link #persist} 汇总整篇文档的实体提及做一次批量消歧，再写入事实。
 *
 * <p>抽取通过百炼 JSON Schema 结构化输出约束生成，schema 与指令来自 run 冻结的 {@link ExtractionContract}，抽取模型须为百炼千问模型。
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class EntityExtractionService {

    private final DashScopeStructuredOutputClient structuredOutputClient;
    private final KnowledgeAiMeter meter;
    private final IncrementalEntityResolver entityResolver;
    private final OntologyCandidateNormalizer candidateNormalizer;
    private final TrustedKnowledgeStore store;

    /** 抽取单个焦点块的事实与本体候选并完成契约、本体与证据校验，返回可持久化的结果。 */
    public ChunkFacts extract(RunContext run, FocusContext context, Runnable executionGuard) {
        if (!EntityExtractionPrompt.OUTPUT_CONTRACT_VERSION.equals(
                run.extractionOutputContractVersion())) {
            throw new IllegalStateException(
                    "不支持的事实抽取输出契约: " + run.extractionOutputContractVersion());
        }
        var contract = run.extractionContract();
        if (contract == null) {
            throw new IllegalStateException("入库代际未冻结本体抽取契约: runId=" + run.runId());
        }
        var prompt =
                run.extractionUserPrompt()
                        .replace("{ontology}", contract.ontologyBlock())
                        .replace("{previous}", join(context.previousChunks()))
                        .replace("{focus}", context.focusContent())
                        .replace("{next}", join(context.nextChunks()));
        var unitKey = "chunk:" + context.focusChunkId();
        var extractionSystemPrompt =
                run.extractionSystemPrompt() + "\n\n" + contract.instructions();
        var meteredInput =
                run.extractionPromptDigest()
                        + "|"
                        + run.extractionOutputContractVersion()
                        + "|"
                        + contract.schemaDigest()
                        + "|"
                        + contract.instructionsDigest()
                        + "|"
                        + prompt;
        var extracted =
                meter.invokeEntityExtraction(
                        run.billing(),
                        "knowledge-extraction",
                        unitKey,
                        run.extractionModelId(),
                        meteredInput,
                        () -> {
                            var result =
                                    structuredOutputClient.call(
                                            run.extractionModelId(),
                                            extractionSystemPrompt,
                                            prompt,
                                            contract.schemaName(),
                                            contract.schemaJson(),
                                            ExtractedFacts.class);
                            return new ResponseEntity<>(
                                    result.response(),
                                    result.entity() == null
                                            ? new ExtractedFacts(List.of(), List.of())
                                            : result.entity());
                        });
        if (log.isDebugEnabled()) {
            log.debug(
                    "[KnowledgeExtraction] 结构化返回: runId={}, chunkId={}, facts={}, candidates={}, result={}",
                    run.runId(),
                    context.focusChunkId(),
                    extracted == null ? null : extracted.facts().size(),
                    extracted == null ? null : extracted.candidates().size(),
                    JsonUtils.toJsonString(extracted));
        }
        executionGuard.run();
        return validateAndPrepare(run, contract, context, extracted, ExtractionOrigin.LLM);
    }

    /**
     * 把结构化导入器确定性生成的三元组构造为单个焦点块的可持久化结果，校验与 LLM 抽取共用 {@link #validateAndPrepare}。
     *
     * <p>三元组应归属于 evidenceQuote 所在的焦点块（由调用方按证据定位分块）；关系须为快照中的生效编码，禁止 {@code __CANDIDATE__} 与候选引用。
     * 与 LLM 抽取逐条丢弃不同，任一三元组不合法即整批失败，保证写入事实数与导入器产出数一致；单批不超过单块事实上限，超出时由调用方分批调用。
     *
     * @throws NonRetryableTaskException 任一三元组不合法或超出单块事实上限
     */
    public ChunkFacts prepareDeterministic(
            RunContext run, FocusContext context, List<ExtractedTriple> triples) {
        var contract = run.extractionContract();
        if (contract == null) {
            throw new IllegalStateException("入库代际未冻结本体抽取契约: runId=" + run.runId());
        }
        return validateAndPrepare(
                run,
                contract,
                context,
                new ExtractedFacts(triples, List.of()),
                ExtractionOrigin.DETERMINISTIC);
    }

    /**
     * 对整篇文档的事实做候选归一、批量实体消歧与关系规范化后写入。
     *
     * <p>顺序：只对 LLM 来源块的候选调用归一 → 按归一结果改写类型与关系引用 → 方向规范化与类型约束校验（只依赖类型，先于消歧执行，被拒事实不产生实体）→
     * 批量实体消歧 → 对称排序 → 写入事实、断言与候选支持行。消歧失败或约束不满足的事实被丢弃，同块其他事实不受影响。
     *
     * @return 写入的事实数（被丢弃的不计入）
     */
    public int persist(RunContext run, List<ChunkFacts> chunks, Runnable executionGuard) {
        var snapshot = Objects.requireNonNull(run.ontology(), "入库代际未冻结本体快照");
        var normalization = normalizeCandidates(run, chunks, executionGuard);
        var planned = new ArrayList<PlannedFact>();
        var mentions = new ArrayList<EntityMention>();
        for (var chunk : chunks) {
            var candidates = new HashMap<String, ExtractedCandidate>();
            chunk.candidates().forEach(candidate -> candidates.put(candidate.key(), candidate));
            for (var triple : chunk.facts()) {
                var plan = plan(run, snapshot, chunk, candidates, normalization, triple);
                if (plan == null) {
                    continue;
                }
                planned.add(plan);
                mentions.add(plan.subject());
                if (plan.object() != null) {
                    mentions.add(plan.object());
                }
            }
        }
        if (planned.isEmpty()) {
            return 0;
        }
        var resolved = entityResolver.resolveAll(run, mentions, executionGuard);

        var persisted = 0;
        for (var plan : planned) {
            executionGuard.run();
            var triple = plan.triple();
            var context = plan.chunk().context();
            var subject = resolved.get(MentionKey.of(plan.subject()));
            var object = plan.object() == null ? null : resolved.get(MentionKey.of(plan.object()));
            if (subject == null || (plan.object() != null && object == null)) {
                log.warn(
                        "[KnowledgeExtraction] 丢弃实体未消歧事实: runId={}, chunkId={}, subject={}, predicate={}, object={}",
                        run.runId(),
                        context.focusChunkId(),
                        triple.subject(),
                        triple.predicate(),
                        triple.object());
                continue;
            }
            if (FactRelationNormalizer.shouldOrderSymmetric(plan.relationType(), subject, object)) {
                var swap = subject;
                subject = object;
                object = swap;
            }
            var relation =
                    new FactRelation(
                            plan.relationType() == null ? null : plan.relationType().id(),
                            plan.relationCandidateId(),
                            triple.predicate(),
                            plan.supportCandidateIds());
            var assertion =
                    new FactAssertion(triple.validAt(), triple.invalidAt(), triple.attributes());
            if (plan.object() == null) {
                store.persistLiteralFact(
                        run,
                        subject,
                        relation,
                        triple.object(),
                        triple.confidence(),
                        context.focusChunkId(),
                        triple.evidenceQuote(),
                        triple.startOffset(),
                        triple.endOffset(),
                        context.contextChunkIds(),
                        assertion);
            } else {
                store.persistFact(
                        run,
                        subject,
                        relation,
                        object,
                        triple.confidence(),
                        context.focusChunkId(),
                        triple.evidenceQuote(),
                        triple.startOffset(),
                        triple.endOffset(),
                        context.contextChunkIds(),
                        assertion);
            }
            persisted++;
        }
        return persisted;
    }

    /** 只归一 LLM 来源块的候选；确定性块没有候选，不调用归一。 */
    private NormalizationResult normalizeCandidates(
            RunContext run, List<ChunkFacts> chunks, Runnable executionGuard) {
        var candidates =
                chunks.stream()
                        .filter(chunk -> chunk.origin() == ExtractionOrigin.LLM)
                        .flatMap(chunk -> chunk.candidates().stream())
                        .toList();
        if (candidates.isEmpty()) {
            return new NormalizationResult(Map.of());
        }
        return candidateNormalizer.normalizeAll(run, candidates, executionGuard);
    }

    /** 按归一结果确定类型与关系，做方向规范化与约束校验；不满足时记录原因并返回 null。 */
    private PlannedFact plan(
            RunContext run,
            OntologySnapshot snapshot,
            ChunkFacts chunk,
            Map<String, ExtractedCandidate> candidates,
            NormalizationResult normalization,
            ExtractedTriple triple) {
        var literal = "LITERAL".equals(triple.objectKind());
        var subjectType =
                entityType(
                        snapshot,
                        triple.subjectType(),
                        triple.subjectTypeCandidate(),
                        candidates,
                        normalization);
        var objectType =
                literal
                        ? null
                        : entityType(
                                snapshot,
                                triple.objectType(),
                                triple.objectTypeCandidate(),
                                candidates,
                                normalization);
        var relation = relation(snapshot, triple, candidates, normalization);
        if (subjectType == null || (!literal && objectType == null) || relation == null) {
            log.warn(
                    "[KnowledgeExtraction] 丢弃类型或关系不在本体快照中的事实: runId={}, chunkId={}, subjectType={}, relation={}, objectType={}",
                    run.runId(),
                    chunk.context().focusChunkId(),
                    triple.subjectType(),
                    triple.relation(),
                    triple.objectType());
            return null;
        }
        var outcome =
                FactRelationNormalizer.normalize(
                        snapshot,
                        relation.type(),
                        relation.inverse(),
                        subjectType.type().code(),
                        literal,
                        literal ? null : objectType.type().code());
        if (outcome instanceof FactRelationNormalizer.Outcome.Rejected rejected) {
            log.warn(
                    "[KnowledgeExtraction] 丢弃违反关系约束的事实: runId={}, chunkId={}, subject={}, relation={}, object={}, reason={}",
                    run.runId(),
                    chunk.context().focusChunkId(),
                    triple.subject(),
                    relation.type() == null ? triple.relation() : relation.type().code(),
                    triple.object(),
                    rejected.reason());
            return null;
        }
        var swapped = ((FactRelationNormalizer.Outcome.Accepted) outcome).swapped();
        var subjectMention =
                mention(
                        triple.subject(),
                        subjectType,
                        triple.subjectDescription(),
                        chunk.origin());
        var objectMention =
                literal
                        ? null
                        : mention(
                                triple.object(),
                                objectType,
                                triple.objectDescription(),
                                chunk.origin());
        var support = new LinkedHashSet<UUID>();
        addIfPresent(support, subjectType.candidateId());
        if (objectType != null) {
            addIfPresent(support, objectType.candidateId());
        }
        addIfPresent(support, relation.candidateId());
        return new PlannedFact(
                chunk,
                triple,
                swapped ? objectMention : subjectMention,
                swapped ? subjectMention : objectMention,
                relation.type(),
                relation.candidateId(),
                support);
    }

    /**
     * 实体类型：无候选引用时用抽取编码；候选映射到生效类型时改用目标类型；候选为 OBSERVING 时用抽取编码作回退类型并关联候选；驳回或无结果时只用回退类型。
     *
     * @return 抽取编码不在快照中时为 null
     */
    private static TypeRef entityType(
            OntologySnapshot snapshot,
            String code,
            String candidateRef,
            Map<String, ExtractedCandidate> candidates,
            NormalizationResult normalization) {
        var fallback = snapshot.entityType(code).orElse(null);
        if (fallback == null) {
            return null;
        }
        var resolution = resolution(candidateRef, candidates, normalization);
        return switch (resolution) {
            case CandidateResolution.MapToItem mapped
                    when ExtractionContract.KIND_ENTITY_TYPE.equals(mapped.kind()) ->
                    new TypeRef(snapshot.entityType(mapped.code()).orElse(fallback), null);
            case CandidateResolution.Observe observed ->
                    new TypeRef(fallback, observed.candidateId());
            case null, default -> new TypeRef(fallback, null);
        };
    }

    /**
     * 关系：生效编码直接使用；候选映射到生效关系时改用目标关系并带出反向标记；OBSERVING 候选为未归类并关联候选；其余为未归类。
     *
     * @return 生效编码不在快照中时为 null
     */
    private static RelationRef relation(
            OntologySnapshot snapshot,
            ExtractedTriple triple,
            Map<String, ExtractedCandidate> candidates,
            NormalizationResult normalization) {
        if (!ExtractionContract.RELATION_CANDIDATE.equals(triple.relation())) {
            return snapshot.relationType(triple.relation())
                    .map(type -> new RelationRef(type, false, null))
                    .orElse(null);
        }
        var resolution = resolution(triple.relationCandidate(), candidates, normalization);
        return switch (resolution) {
            case CandidateResolution.MapToItem mapped
                    when ExtractionContract.KIND_RELATION_TYPE.equals(mapped.kind()) ->
                    snapshot.relationType(mapped.code())
                            .map(type -> new RelationRef(type, mapped.inverse(), null))
                            .orElse(new RelationRef(null, false, null));
            case CandidateResolution.Observe observed ->
                    new RelationRef(null, false, observed.candidateId());
            case null, default -> new RelationRef(null, false, null);
        };
    }

    private static CandidateResolution resolution(
            String candidateRef,
            Map<String, ExtractedCandidate> candidates,
            NormalizationResult normalization) {
        if (candidateRef == null) {
            return null;
        }
        var candidate = candidates.get(candidateRef);
        return candidate == null ? null : normalization.resolve(candidate);
    }

    private static EntityMention mention(
            String name, TypeRef type, String description, ExtractionOrigin origin) {
        return new EntityMention(
                name, type.type().id(), type.type().code(), description, type.candidateId(), origin);
    }

    private static void addIfPresent(Set<UUID> target, UUID value) {
        if (value != null) {
            target.add(value);
        }
    }

    /** 实体类型与以回退类型写入时关联的 OBSERVING 候选。 */
    private record TypeRef(EntityTypeDef type, UUID candidateId) {}

    /** 已归类关系（未归类为 null）、反向写法标记与未归类时关联的 OBSERVING 候选。 */
    private record RelationRef(RelationTypeDef type, boolean inverse, UUID candidateId) {}

    /** 方向规范化后待消歧写入的事实；LITERAL 客体的 object 为 null。 */
    private record PlannedFact(
            ChunkFacts chunk,
            ExtractedTriple triple,
            EntityMention subject,
            EntityMention object,
            RelationTypeDef relationType,
            UUID relationCandidateId,
            Set<UUID> supportCandidateIds) {}

    /**
     * 校验并定位一个焦点块的事实与候选。LLM 来源逐条丢弃无效项；确定性来源不允许候选，任一事实无效即整批失败。
     */
    private ChunkFacts validateAndPrepare(
            RunContext run,
            ExtractionContract contract,
            FocusContext context,
            ExtractedFacts extracted,
            ExtractionOrigin origin) {
        if (extracted == null) {
            throw new NonRetryableTaskException("事实抽取结构化结果为空");
        }
        var focus = context.focusContent();
        if (focus == null) {
            throw new NonRetryableTaskException("事实抽取焦点块为空");
        }
        var triples = extracted.facts();
        if (triples.size() > EntityExtractionPrompt.MAX_FACTS_PER_CHUNK) {
            throw new NonRetryableTaskException(
                    "单个焦点块最多抽取 " + EntityExtractionPrompt.MAX_FACTS_PER_CHUNK + " 条事实");
        }
        var deterministic = origin == ExtractionOrigin.DETERMINISTIC;
        var candidates = prepareCandidates(run, contract, context, extracted.candidates());
        var prepared = new ArrayList<ExtractedTriple>(triples.size());
        for (var index = 0; index < triples.size(); index++) {
            try {
                var normalized = clearLiteralTypeFields(triples.get(index));
                validateContract(normalized, index);
                if (deterministic) {
                    rejectCandidateReferences(normalized, index);
                }
                validateOntology(contract, normalized, index);
                var linked = linkCandidates(normalized, candidates);
                var located = locateEvidence(focus, linked);
                validateFocusEvidence(focus, located);
                prepared.add(located);
            } catch (NonRetryableTaskException failure) {
                if (deterministic) {
                    throw new NonRetryableTaskException(
                            "确定性三元组无效: chunkId="
                                    + context.focusChunkId()
                                    + ", index="
                                    + index
                                    + ", reason="
                                    + failure.getMessage());
                }
                log.warn(
                        "[KnowledgeExtraction] 丢弃无效事实: runId={}, chunkId={}, index={}, reason={}",
                        run.runId(),
                        context.focusChunkId(),
                        index,
                        failure.getMessage());
            }
        }
        var referenced = referencedCandidateKeys(prepared);
        var kept =
                candidates.values().stream()
                        .filter(candidate -> referenced.contains(candidate.key()))
                        .toList();
        if (kept.size() < candidates.size()) {
            log.debug(
                    "[KnowledgeExtraction] 丢弃无事实引用的候选: runId={}, chunkId={}, count={}",
                    run.runId(),
                    context.focusChunkId(),
                    candidates.size() - kept.size());
        }
        return new ChunkFacts(context, origin, prepared, kept);
    }

    /** 确定性三元组只能使用生效编码，不得引用本体候选。 */
    private void rejectCandidateReferences(ExtractedTriple triple, int index) {
        if (ExtractionContract.RELATION_CANDIDATE.equals(triple.relation())) {
            throw invalidItem(index, "确定性三元组的 relation 不能为 " + ExtractionContract.RELATION_CANDIDATE);
        }
        for (var reference :
                new String[] {
                    triple.subjectTypeCandidate(),
                    triple.objectTypeCandidate(),
                    triple.relationCandidate()
                }) {
            if (reference != null && !reference.isBlank()) {
                throw invalidItem(index, "确定性三元组不能引用本体候选: " + reference);
            }
        }
    }

    /** 逐条校验候选，失败只丢弃该条；超过单块上限的候选不予保留，引用它们的事实按无候选处理。 */
    private Map<String, ExtractedCandidate> prepareCandidates(
            RunContext run,
            ExtractionContract contract,
            FocusContext context,
            List<ExtractedCandidate> candidates) {
        var prepared = new LinkedHashMap<String, ExtractedCandidate>();
        for (var index = 0; index < candidates.size(); index++) {
            try {
                if (index >= EntityExtractionPrompt.MAX_CANDIDATES_PER_CHUNK) {
                    throw invalidCandidate(
                            index, "超过单块上限 " + EntityExtractionPrompt.MAX_CANDIDATES_PER_CHUNK);
                }
                var candidate =
                        prepareCandidate(
                                contract, context.focusContent(), candidates.get(index), index);
                if (prepared.putIfAbsent(candidate.key(), candidate) != null) {
                    throw invalidCandidate(index, "key 重复: " + candidate.key());
                }
            } catch (NonRetryableTaskException failure) {
                log.warn(
                        "[KnowledgeExtraction] 丢弃无效候选: runId={}, chunkId={}, index={}, reason={}",
                        run.runId(),
                        context.focusChunkId(),
                        index,
                        failure.getMessage());
            }
        }
        return prepared;
    }

    private ExtractedCandidate prepareCandidate(
            ExtractionContract contract, String focus, ExtractedCandidate candidate, int index) {
        if (candidate == null) {
            throw invalidCandidate(index, "不能为空");
        }
        var key = strip(candidate.key());
        if (key.isEmpty() || key.length() > EntityExtractionPrompt.MAX_CANDIDATE_KEY_LENGTH) {
            throw invalidCandidate(index, "key 为空或超长");
        }
        var kind = candidate.kind();
        if (!ExtractionContract.KIND_ENTITY_TYPE.equals(kind)
                && !ExtractionContract.KIND_RELATION_TYPE.equals(kind)) {
            throw invalidCandidate(index, "kind 仅支持 ENTITY_TYPE 或 RELATION_TYPE");
        }
        var name = strip(candidate.name());
        if (ExtractionContract.normalizeCandidateName(name).isEmpty()) {
            throw invalidCandidate(index, "name 不能为空");
        }
        if (codePoints(name) > EntityExtractionPrompt.MAX_CANDIDATE_NAME_LENGTH) {
            throw invalidCandidate(
                    index, "name 超过最大长度 " + EntityExtractionPrompt.MAX_CANDIDATE_NAME_LENGTH);
        }
        var definition = strip(candidate.definition());
        if (definition.isEmpty()) {
            throw invalidCandidate(index, "definition 不能为空");
        }
        if (codePoints(definition) > EntityExtractionPrompt.MAX_CANDIDATE_DEFINITION_LENGTH) {
            throw invalidCandidate(
                    index,
                    "definition 超过最大长度 " + EntityExtractionPrompt.MAX_CANDIDATE_DEFINITION_LENGTH);
        }
        var code = strip(candidate.code());
        if (!ExtractionContract.CODE_PATTERN.matcher(code).matches()) {
            code = ExtractionContract.fallbackCode(kind, name);
        }
        var parentType = strip(candidate.parentType());
        if (ExtractionContract.KIND_RELATION_TYPE.equals(kind)) {
            parentType = "";
        } else if (!parentType.isEmpty() && !contract.isEntityType(parentType)) {
            throw invalidCandidate(index, "parentType 不是生效实体类型编码");
        }
        var quote = candidate.evidenceQuote();
        if (quote == null || quote.isEmpty()) {
            throw invalidCandidate(index, "缺少焦点证据");
        }
        if (quote.length() > EntityExtractionPrompt.MAX_EVIDENCE_LENGTH) {
            throw invalidCandidate(index, "evidenceQuote 超过最大长度");
        }
        var span = locateSpan(focus, quote);
        if (span == null) {
            throw new NonRetryableTaskException("候选证据在焦点块中找不到原文");
        }
        var located = focus.substring(span[0], span[1]);
        checkFocusSpan(focus, located, span[0], span[1]);
        return new ExtractedCandidate(
                key, kind, name, code, definition, parentType, located, span[0], span[1]);
    }

    /** 本体复核：类型与关系必须是快照中的生效编码，ENTITY 客体类型不得为空。 */
    private void validateOntology(ExtractionContract contract, ExtractedTriple triple, int index) {
        if (!contract.isEntityType(triple.subjectType())) {
            throw invalidItem(index, "subjectType 不是生效实体类型编码: " + triple.subjectType());
        }
        if ("ENTITY".equals(triple.objectKind()) && !contract.isEntityType(triple.objectType())) {
            throw invalidItem(index, "ENTITY 的 objectType 不是生效实体类型编码: " + triple.objectType());
        }
        if (!contract.isRelation(triple.relation())) {
            throw invalidItem(index, "relation 不是生效关系类型编码: " + triple.relation());
        }
    }

    /** 清理候选引用：引用不存在、已丢弃或种类不符的候选时置为 null；关系候选只在 relation 为候选时保留。 */
    private ExtractedTriple linkCandidates(
            ExtractedTriple triple, Map<String, ExtractedCandidate> candidates) {
        var subjectRef =
                reference(
                        triple.subjectTypeCandidate(),
                        candidates,
                        ExtractionContract.KIND_ENTITY_TYPE);
        var objectRef =
                "LITERAL".equals(triple.objectKind())
                        ? null
                        : reference(
                                triple.objectTypeCandidate(),
                                candidates,
                                ExtractionContract.KIND_ENTITY_TYPE);
        var relationRef =
                ExtractionContract.RELATION_CANDIDATE.equals(triple.relation())
                        ? reference(
                                triple.relationCandidate(),
                                candidates,
                                ExtractionContract.KIND_RELATION_TYPE)
                        : null;
        return new ExtractedTriple(
                triple.subject(),
                triple.subjectType(),
                subjectRef,
                triple.subjectDescription(),
                triple.predicate(),
                triple.relation(),
                relationRef,
                triple.object(),
                triple.objectKind(),
                triple.objectType(),
                objectRef,
                triple.objectDescription(),
                triple.evidenceQuote(),
                triple.startOffset(),
                triple.endOffset(),
                triple.confidence(),
                triple.validAt(),
                triple.invalidAt(),
                triple.attributes());
    }

    private static String reference(
            String key, Map<String, ExtractedCandidate> candidates, String kind) {
        if (key == null || key.isBlank()) {
            return null;
        }
        var candidate = candidates.get(key.strip());
        return candidate != null && candidate.kind().equals(kind) ? candidate.key() : null;
    }

    private static Set<String> referencedCandidateKeys(List<ExtractedTriple> triples) {
        var keys = new HashSet<String>();
        for (var triple : triples) {
            for (var key :
                    new String[] {
                        triple.subjectTypeCandidate(),
                        triple.objectTypeCandidate(),
                        triple.relationCandidate()
                    }) {
                if (key != null) {
                    keys.add(key);
                }
            }
        }
        return keys;
    }

    /** LITERAL 客体不使用类型与说明，模型误填时直接清空，不因此丢弃事实。 */
    private ExtractedTriple clearLiteralTypeFields(ExtractedTriple triple) {
        if (triple == null
                || !"LITERAL".equals(triple.objectKind())
                || ("".equals(triple.objectType()) && "".equals(triple.objectDescription()))) {
            return triple;
        }
        return copy(triple, "", "", triple.evidenceQuote(), null, null);
    }

    /**
     * 在焦点块中定位证据并由系统计算字符区间：先精确匹配；失败时忽略空白、Markdown 强调符号与全角半角差异再匹配。
     *
     * <p>宽松匹配成功时证据替换为焦点块中对应的原文片段，入库证据仍逐字来自原文。
     */
    private ExtractedTriple locateEvidence(String focus, ExtractedTriple triple) {
        var span = locateSpan(focus, triple.evidenceQuote());
        if (span == null) {
            throw new NonRetryableTaskException("事实证据在焦点块中找不到原文");
        }
        return copy(
                triple,
                triple.objectType(),
                triple.objectDescription(),
                focus.substring(span[0], span[1]),
                span[0],
                span[1]);
    }

    /** 返回证据在焦点块中的原文区间：先精确匹配，再宽松匹配；找不到返回 null。 */
    private static int[] locateSpan(String focus, String quote) {
        var start = focus.indexOf(quote);
        if (start >= 0) {
            return new int[] {start, start + quote.length()};
        }
        return looseSpan(focus, quote);
    }

    /** 宽松匹配：两侧都去掉可忽略字符并统一全角半角后查找，返回焦点块原文区间；找不到返回 null。 */
    private static int[] looseSpan(String focus, String quote) {
        var normalizedQuote = new StringBuilder(quote.length());
        quote.chars()
                .filter(character -> !isIgnorable(character))
                .forEach(character -> normalizedQuote.append(fold((char) character)));
        if (normalizedQuote.isEmpty()) {
            return null;
        }
        var normalizedFocus = new StringBuilder(focus.length());
        var positions = new int[focus.length()];
        for (var index = 0; index < focus.length(); index++) {
            var character = focus.charAt(index);
            if (!isIgnorable(character)) {
                positions[normalizedFocus.length()] = index;
                normalizedFocus.append(fold(character));
            }
        }
        var found = normalizedFocus.indexOf(normalizedQuote.toString());
        if (found < 0) {
            return null;
        }
        return new int[] {positions[found], positions[found + normalizedQuote.length() - 1] + 1};
    }

    private static boolean isIgnorable(int character) {
        return Character.isWhitespace(character)
                || Character.isSpaceChar(character)
                || character == '*'
                || character == '`';
    }

    /** 全角 ASCII 字符转半角，中文弯引号统一为直引号。 */
    private static char fold(char character) {
        if (character >= '\uFF01' && character <= '\uFF5E') {
            return (char) (character - 0xFEE0);
        }
        return switch (character) {
            case '\u201C', '\u201D' -> '"';
            case '\u2018', '\u2019' -> '\'';
            default -> character;
        };
    }

    private static ExtractedTriple copy(
            ExtractedTriple triple,
            String objectType,
            String objectDescription,
            String evidenceQuote,
            Integer startOffset,
            Integer endOffset) {
        return new ExtractedTriple(
                triple.subject(),
                triple.subjectType(),
                triple.subjectTypeCandidate(),
                triple.subjectDescription(),
                triple.predicate(),
                triple.relation(),
                triple.relationCandidate(),
                triple.object(),
                triple.objectKind(),
                objectType,
                triple.objectTypeCandidate(),
                objectDescription,
                evidenceQuote,
                startOffset,
                endOffset,
                triple.confidence(),
                triple.validAt(),
                triple.invalidAt(),
                triple.attributes());
    }

    private void validateContract(ExtractedTriple triple, int index) {
        if (triple == null) {
            throw invalidItem(index, "不能为空");
        }
        validateString(triple.subject(), "subject", EntityExtractionPrompt.MAX_NAME_LENGTH, index);
        validateString(
                triple.subjectType(), "subjectType", EntityExtractionPrompt.MAX_NAME_LENGTH, index);
        validateString(
                triple.subjectDescription(),
                "subjectDescription",
                EntityExtractionPrompt.MAX_DESCRIPTION_LENGTH,
                index);
        validateString(
                triple.predicate(), "predicate", EntityExtractionPrompt.MAX_NAME_LENGTH, index);
        validateString(
                triple.relation(), "relation", EntityExtractionPrompt.MAX_NAME_LENGTH, index);
        validateString(triple.object(), "object", EntityExtractionPrompt.MAX_NAME_LENGTH, index);
        validateString(
                triple.objectKind(), "objectKind", EntityExtractionPrompt.MAX_NAME_LENGTH, index);
        validateString(
                triple.objectType(), "objectType", EntityExtractionPrompt.MAX_NAME_LENGTH, index);
        validateString(
                triple.objectDescription(),
                "objectDescription",
                EntityExtractionPrompt.MAX_DESCRIPTION_LENGTH,
                index);
        validateString(
                triple.evidenceQuote(),
                "evidenceQuote",
                EntityExtractionPrompt.MAX_EVIDENCE_LENGTH,
                index);

        if (triple.confidence() == null || !Double.isFinite(triple.confidence())) {
            throw invalidItem(index, "confidence 必须是有限数");
        }
        if (!"ENTITY".equals(triple.objectKind()) && !"LITERAL".equals(triple.objectKind())) {
            throw invalidItem(index, "objectKind 仅支持 ENTITY 或 LITERAL");
        }
        if ("LITERAL".equals(triple.objectKind())) {
            if (!triple.objectType().isEmpty() || !triple.objectDescription().isEmpty()) {
                throw invalidItem(index, "LITERAL 的 objectType 和 objectDescription 必须为空字符串");
            }
            validateLiteralValue(triple.object(), index);
        }
        if (triple.validAt() != null
                && triple.invalidAt() != null
                && !triple.validAt().isBefore(triple.invalidAt())) {
            throw invalidItem(index, "validAt 必须早于 invalidAt");
        }
        validateAttributes(triple.attributes(), index);
    }

    /** LITERAL 只允许短值：去首尾空白后不超过最大长度，且不含句子分隔字符。 */
    private void validateLiteralValue(String object, int index) {
        var value = object.trim();
        if (value.codePointCount(0, value.length()) > EntityExtractionPrompt.MAX_LITERAL_LENGTH) {
            throw invalidItem(
                    index, "LITERAL 的 object 超过最大长度 " + EntityExtractionPrompt.MAX_LITERAL_LENGTH);
        }
        if (value.chars()
                .anyMatch(
                        character ->
                                EntityExtractionPrompt.LITERAL_SENTENCE_DELIMITERS.indexOf(
                                                character)
                                        >= 0)) {
            throw invalidItem(index, "LITERAL 的 object 含句子分隔字符，应拆为实体加关系");
        }
    }

    private void validateString(String value, String field, int maxLength, int index) {
        if (value == null) {
            throw invalidItem(index, field + " 必须是字符串");
        }
        if (value.length() > maxLength) {
            throw invalidItem(index, field + " 超过最大长度 " + maxLength);
        }
    }

    private void validateAttributes(Map<String, Object> attributes, int index) {
        if (attributes == null) {
            throw invalidItem(index, "attributes 必须是 JSON 对象或 null");
        }
        if (attributes.size() > EntityExtractionPrompt.MAX_ATTRIBUTE_COUNT) {
            throw invalidItem(index, "attributes 键数量超过上限");
        }
        if (JsonUtils.toJsonString(attributes).getBytes(StandardCharsets.UTF_8).length
                > EntityExtractionPrompt.MAX_ATTRIBUTES_LENGTH) {
            throw invalidItem(index, "attributes 超过最大长度");
        }
        attributes.forEach(
                (key, value) -> {
                    if (key == null || !key.matches("[A-Za-z][A-Za-z0-9_.-]{0,63}")) {
                        throw invalidItem(index, "attributes 包含非法键: " + key);
                    }
                    if (EntityExtractionPrompt.RESERVED_ATTRIBUTE_KEYS.contains(key)) {
                        throw invalidItem(index, "attributes 包含保留键: " + key);
                    }
                    validateAttributeValue(value, index, key);
                });
    }

    private void validateAttributeValue(Object value, int index, String key) {
        if (value == null) {
            throw invalidItem(index, "attributes 值不能为 null: " + key);
        }
        if (value instanceof String || value instanceof Boolean) {
            return;
        }
        if (value instanceof Number number) {
            if (!Double.isFinite(number.doubleValue())) {
                throw invalidItem(index, "attributes 数值必须有限: " + key);
            }
            return;
        }
        if (value instanceof List<?> values) {
            for (var item : values) {
                if (item instanceof String || item instanceof Boolean) {
                    continue;
                }
                if (item instanceof Number number && Double.isFinite(number.doubleValue())) {
                    continue;
                }
                throw invalidItem(index, "attributes 数组只能包含非空标量: " + key);
            }
            return;
        }
        throw invalidItem(index, "attributes 不支持嵌套对象或数组: " + key);
    }

    private IllegalArgumentException invalidItem(int index, String message) {
        return new NonRetryableTaskException("事实抽取结果第 " + index + " 项无效: " + message);
    }

    private static NonRetryableTaskException invalidCandidate(int index, String message) {
        return new NonRetryableTaskException("本体候选第 " + index + " 项无效: " + message);
    }

    private static String strip(String value) {
        return value == null ? "" : value.strip();
    }

    private static int codePoints(String value) {
        return value.codePointCount(0, value.length());
    }

    void validateFocusEvidence(String focus, ExtractedTriple triple) {
        if (triple.evidenceQuote() == null || triple.evidenceQuote().isEmpty()) {
            throw new NonRetryableTaskException("事实缺少焦点证据");
        }
        checkFocusSpan(focus, triple.evidenceQuote(), triple.startOffset(), triple.endOffset());
        if (TrustedKnowledgeStore.normalize(triple.subject()).isBlank()
                || TrustedKnowledgeStore.normalize(triple.predicate()).isBlank()
                || TrustedKnowledgeStore.normalize(triple.object()).isBlank()) {
            throw new NonRetryableTaskException("事实规范化后不能为空");
        }
        if (triple.confidence() == null
                || !Double.isFinite(triple.confidence())
                || triple.confidence() < 0
                || triple.confidence() > 1) {
            throw new NonRetryableTaskException("事实置信度必须是 0 到 1 之间的有限数");
        }
    }

    /** 证据区间必须落在焦点块内，且区间文本与证据逐字一致；事实与候选共用。 */
    private static void checkFocusSpan(
            String focus, String evidenceQuote, Integer startOffset, Integer endOffset) {
        if (startOffset == null
                || endOffset == null
                || startOffset < 0
                || endOffset <= startOffset
                || endOffset > focus.length()) {
            throw new NonRetryableTaskException("事实证据字符区间越界");
        }
        var actual = focus.substring(startOffset, endOffset);
        if (!actual.equals(evidenceQuote)) {
            throw new NonRetryableTaskException("事实证据必须逐字来自焦点块");
        }
    }

    private String join(
            List<
                            com.xuejiai.aaf.framework.engine.knowledge.trusted
                                    .FocusExtractionContextAssembler.ContextChunk>
                    chunks) {
        return chunks.stream()
                .map(
                        chunk ->
                                "[chunkId=%s, contextOnly=true, truncated=%s]\n%s"
                                        .formatted(
                                                chunk.chunkId(),
                                                chunk.truncated(),
                                                chunk.content()))
                .filter(Objects::nonNull)
                .collect(java.util.stream.Collectors.joining("\n"));
    }
}
