package com.xuejiai.aaf.framework.engine.knowledge.graph;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.verifyNoMoreInteractions;
import static org.mockito.Mockito.when;

import java.time.Instant;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.IntStream;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.ArgumentCaptor;

import com.xuejiai.aaf.framework.engine.knowledge.ontology.EntityTypeDef;
import com.xuejiai.aaf.framework.engine.knowledge.ontology.OntologyCandidateNormalizer;
import com.xuejiai.aaf.framework.engine.knowledge.ontology.OntologySnapshot;
import com.xuejiai.aaf.framework.engine.knowledge.ontology.RelationTypeDef;
import com.xuejiai.aaf.framework.engine.knowledge.trusted.FocusExtractionContextAssembler.FocusContext;
import com.xuejiai.aaf.framework.engine.knowledge.trusted.IncrementalEntityResolver;
import com.xuejiai.aaf.framework.engine.knowledge.trusted.IncrementalEntityResolver.EntityMention;
import com.xuejiai.aaf.framework.engine.knowledge.trusted.IncrementalEntityResolver.MentionKey;
import com.xuejiai.aaf.framework.engine.knowledge.trusted.KnowledgeAiMeter;
import com.xuejiai.aaf.framework.engine.knowledge.trusted.KnowledgeUsagePort.BillingContext;
import com.xuejiai.aaf.framework.engine.knowledge.trusted.TrustedKnowledgeStore;
import com.xuejiai.aaf.framework.engine.knowledge.trusted.TrustedKnowledgeStore.RunContext;
import com.xuejiai.aaf.framework.intelligent.ai.chat.DashScopeStructuredOutputClient;

class EntityExtractionServiceTest {

    private static final String LITERAL_FOCUS = "水温等于20°C";
    private static final String ENTITY_FOCUS = "规律运动可以降低血糖";

    private static final ExtractionContract CONTRACT = ExtractionContract.forOntology(snapshot());

    private final EntityExtractionService service =
            new EntityExtractionService(
                    mock(DashScopeStructuredOutputClient.class),
                    mock(KnowledgeAiMeter.class),
                    mock(IncrementalEntityResolver.class),
                    mock(OntologyCandidateNormalizer.class),
                    mock(TrustedKnowledgeStore.class));

    @Test
    @DisplayName("Given evidence offset 超出焦点块 When 校验证据 Then 拒绝持久化事实")
    void should_reject_when_evidence_offset_is_outside_focus() {
        var triple = triple("PostgreSQL", 0, 20);

        assertThatThrownBy(() -> service.validateFocusEvidence("PostgreSQL 是真理源", triple))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("区间越界");
    }

    @Test
    @DisplayName("Given evidence 文本与焦点区间不一致 When 校验证据 Then 拒绝持久化事实")
    void should_reject_when_evidence_does_not_match_focus_exactly() {
        var triple = triple("Neo4j", 0, 6);

        assertThatThrownBy(() -> service.validateFocusEvidence("PostgreSQL 是真理源", triple))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("逐字来自焦点块");
    }

    @Test
    @DisplayName("Given 抽取结果客体为字面量 When 持久化事实 Then 只解析主体并写 LITERAL 事实")
    void should_persist_literal_without_resolving_object_entity() {
        var fixture = fixture(List.of(literal()));
        var subjectId = UUID.randomUUID();
        when(fixture.resolver().resolveAll(any(), any(), any()))
                .thenAnswer(invocation -> resolvedTo(invocation.getArgument(1), subjectId));

        var count = fixture.extractAndPersist();

        assertThat(count).isEqualTo(1);
        verify(fixture.resolver(), times(1)).resolveAll(any(), any(), any());
        verifyLiteralPersisted(fixture, subjectId, "20°C", null, Map.of());
    }

    @Test
    @DisplayName("Given objectKind 不受支持或 ENTITY 类型为空 When 校验 Then 丢弃无效事实")
    void should_reject_invalid_object_kind_and_entity_type() {
        assertDiscardedTriples(
                List.of(
                        fact(
                                "METRIC",
                                "HAS_VALUE",
                                "20°C",
                                "OTHER",
                                "",
                                LITERAL_FOCUS,
                                0.9,
                                null,
                                null,
                                Map.of())));
        assertDiscardedTriples(
                List.of(
                        fact(
                                "SYSTEM",
                                ExtractionContract.RELATION_CANDIDATE,
                                "Knowledge",
                                "ENTITY",
                                "",
                                "PostgreSQL",
                                0.9,
                                null,
                                null,
                                Map.of())),
                "PostgreSQL 是真理源");
    }

    @Test
    @DisplayName("Given confidence 非有限或越界 When 校验事实 Then 拒绝持久化")
    void should_reject_invalid_confidence() {
        for (var confidence : List.of(-0.01, 1.01, Double.NaN, Double.POSITIVE_INFINITY)) {
            var triple = triple("PostgreSQL", 0, 10, confidence);

            assertThatThrownBy(() -> service.validateFocusEvidence("PostgreSQL 是真理源", triple))
                    .isInstanceOf(IllegalArgumentException.class)
                    .hasMessageContaining("置信度");
        }
        assertDiscardedTriples(List.of(literal("20°C", 1.1, null, null, Map.of())));
    }

    @Test
    @DisplayName("Given validAt 不早于 invalidAt When 校验 Then 丢弃无效事实")
    void should_reject_reversed_valid_interval() {
        assertDiscardedTriples(
                List.of(
                        literal(
                                "20°C",
                                0.9,
                                Instant.parse("2026-02-01T00:00:00Z"),
                                Instant.parse("2026-01-01T00:00:00Z"),
                                Map.of())));
    }

    @Test
    @DisplayName("Given attributes 含嵌套对象 When 校验 Then 丢弃无效事实")
    void should_reject_nested_attribute_object() {
        assertDiscardedTriples(
                List.of(literal("20°C", 0.9, null, null, Map.of("region", Map.of("name", "华东")))));
    }

    @Test
    @DisplayName("Given attributes 伪装 validAt When 校验 Then 丢弃无效事实")
    void should_reject_reserved_temporal_attribute_key() {
        assertDiscardedTriples(
                List.of(literal("20°C", 0.9, null, null, Map.of("validAt", "2026-01-01"))));
    }

    @Test
    @DisplayName("Given 合法可选时态和标量属性 When 持久化 Then 原样写入事实断言")
    void should_persist_optional_temporal_assertion() {
        var validAt = Instant.parse("2026-01-01T00:00:00Z");
        var fixture = fixture(List.of(literal("20°C", 0.9, validAt, null, Map.of("region", "华东"))));
        var subjectId = UUID.randomUUID();
        when(fixture.resolver().resolveAll(any(), any(), any()))
                .thenAnswer(invocation -> resolvedTo(invocation.getArgument(1), subjectId));

        fixture.extractAndPersist();

        verifyLiteralPersisted(fixture, subjectId, "20°C", validAt, Map.of("region", "华东"));
    }

    @Test
    @DisplayName("Given 单块响应超过事实数量上限 When 校验 Then 在任何持久化前失败")
    void should_reject_more_than_maximum_facts() {
        var triples =
                IntStream.rangeClosed(0, EntityExtractionPrompt.MAX_FACTS_PER_CHUNK)
                        .mapToObj(ignored -> literal())
                        .toList();
        var fixture = fixture(triples);

        assertThatThrownBy(fixture::extractAndPersist)
                .isInstanceOfAny(IllegalArgumentException.class, IllegalStateException.class)
                .hasMessageContaining("最多抽取");
        verifyNoInteractions(fixture.resolver(), fixture.store());
    }

    @Test
    @DisplayName("Given 结构化结果后一项无效 When 校验 Then 丢弃无效项并持久化合法项")
    void should_persist_valid_items_when_later_item_is_invalid() {
        var invalid =
                fact(
                        "METRIC",
                        "HAS_VALUE",
                        "20°C",
                        "LITERAL",
                        "",
                        "水温约等于20°C",
                        0.9,
                        null,
                        null,
                        Map.of());
        var fixture = fixture(List.of(literal(), invalid));
        var subjectId = UUID.randomUUID();
        when(fixture.resolver().resolveAll(any(), any(), any()))
                .thenAnswer(invocation -> resolvedTo(invocation.getArgument(1), subjectId));

        var count = fixture.extractAndPersist();

        assertThat(count).isEqualTo(1);
        verify(fixture.resolver(), times(1)).resolveAll(any(), any(), any());
        verifyLiteralPersisted(fixture, subjectId, "20°C", null, Map.of());
        verifyNoMoreInteractions(fixture.store());
    }

    @Test
    @DisplayName("Given 同块含整句 LITERAL 与合法事实 When 校验 Then 丢弃整句 LITERAL 且合法事实入库")
    void should_discard_sentence_literal_and_persist_valid_fact_in_same_chunk() {
        var sentence = literal("患者应在医生指导下长期坚持低糖饮食并定期复查。");
        var fixture = fixture(List.of(sentence, literal()));
        var subjectId = UUID.randomUUID();
        when(fixture.resolver().resolveAll(any(), any(), any()))
                .thenAnswer(invocation -> resolvedTo(invocation.getArgument(1), subjectId));

        var count = fixture.extractAndPersist();

        assertThat(count).isEqualTo(1);
        verifyLiteralPersisted(fixture, subjectId, "20°C", null, Map.of());
        verifyNoMoreInteractions(fixture.store());
    }

    @ParameterizedTest
    @ValueSource(strings = {"7.0 mmol/L", "2026-11-07", "v2.1", "已停用", "是", "每周 3 次", "1,000"})
    @DisplayName("Given LITERAL 为数值日期版本状态布尔等短值 When 持久化 Then 正常入库")
    void should_persist_short_literal_values(String value) {
        var fixture = fixture(List.of(literal(value)));
        var subjectId = UUID.randomUUID();
        when(fixture.resolver().resolveAll(any(), any(), any()))
                .thenAnswer(invocation -> resolvedTo(invocation.getArgument(1), subjectId));

        assertThat(fixture.extractAndPersist()).isEqualTo(1);
        verifyLiteralPersisted(fixture, subjectId, value, null, Map.of());
    }

    @ParameterizedTest
    @ValueSource(
            strings = {
                "abcdefghijklmnopqrstuvwxyz0123456",
                "患者需要遵循医生建议坚持低糖饮食同时保持规律作息并且按时服药定期复查",
                "已停用；改用新版",
                "是否启用?",
                "第一行\n第二行"
            })
    @DisplayName("Given LITERAL 超过 32 字符或含句子分隔字符 When 校验 Then 丢弃该事实")
    void should_discard_long_or_sentence_literal(String value) {
        assertDiscardedTriples(List.of(literal(value)));
    }

    @Test
    @DisplayName("Given LITERAL 恰好 32 字符且首尾有空白 When 校验 Then 按 trim 后长度判定并入库")
    void should_accept_literal_with_exactly_maximum_length_after_trim() {
        var value = " " + "a".repeat(EntityExtractionPrompt.MAX_LITERAL_LENGTH) + " ";
        var fixture = fixture(List.of(literal(value)));
        when(fixture.resolver().resolveAll(any(), any(), any()))
                .thenAnswer(invocation -> resolvedTo(invocation.getArgument(1), UUID.randomUUID()));

        assertThat(fixture.extractAndPersist()).isEqualTo(1);
    }

    @Test
    @DisplayName("Given 类型编码不在本体快照中 When 校验 Then 丢弃该事实且同块其他事实保留")
    void should_discard_fact_with_unknown_type_and_keep_others() {
        var unknownSubject =
                fact(
                        "DISEASE",
                        "HAS_VALUE",
                        "20°C",
                        "LITERAL",
                        "",
                        LITERAL_FOCUS,
                        0.9,
                        null,
                        null,
                        Map.of());
        var unknownObject = entityFact("PERSON", null, ExtractionContract.RELATION_CANDIDATE, null);
        var unknownRelation = entityFact("CONCEPT", null, "TREATS", null);
        var fixture =
                fixture(
                        List.of(unknownSubject, literal(), unknownObject, unknownRelation),
                        List.of(),
                        LITERAL_FOCUS + "；" + ENTITY_FOCUS);

        var chunk = fixture.extract();

        assertThat(chunk.facts()).hasSize(1);
        assertThat(chunk.facts().getFirst().object()).isEqualTo("20°C");
    }

    @Test
    @DisplayName("Given 候选证据不在 FOCUS 中 When 校验 Then 丢弃候选且事实正常保留并清空引用")
    void should_discard_candidate_with_evidence_outside_focus() {
        var fact = entityFact("CONCEPT", "c1", ExtractionContract.RELATION_CANDIDATE, "c2");
        var outside = typeCandidate("c1", "INTERVENTION", "不在焦点块中的原文");
        var relation = relationCandidate("c2", "REDUCES", "降低");
        var fixture = fixture(List.of(fact), List.of(outside, relation), ENTITY_FOCUS);

        var chunk = fixture.extract();

        assertThat(chunk.origin()).isEqualTo(ExtractionOrigin.LLM);
        assertThat(chunk.facts()).hasSize(1);
        assertThat(chunk.facts().getFirst().subjectTypeCandidate()).isNull();
        assertThat(chunk.facts().getFirst().relationCandidate()).isEqualTo("c2");
        assertThat(chunk.candidates()).extracting(ExtractedCandidate::key).containsExactly("c2");
        var kept = chunk.candidates().getFirst();
        assertThat(ENTITY_FOCUS.substring(kept.startOffset(), kept.endOffset())).isEqualTo("降低");
    }

    @Test
    @DisplayName("Given 候选未被任何有效事实引用 When 校验 Then 丢弃该候选")
    void should_discard_unreferenced_candidate() {
        var fact = entityFact("CONCEPT", null, ExtractionContract.RELATION_CANDIDATE, null);
        var orphan = typeCandidate("c1", "INTERVENTION", "规律运动");
        var fixture = fixture(List.of(fact), List.of(orphan), ENTITY_FOCUS);

        var chunk = fixture.extract();

        assertThat(chunk.facts()).hasSize(1);
        assertThat(chunk.candidates()).isEmpty();
    }

    @Test
    @DisplayName("Given 候选 code 不合法 When 校验 Then 生成 T_ 加 8 位大写十六进制的哈希编码")
    void should_generate_hash_code_when_candidate_code_is_invalid() {
        var fact = entityFact("CONCEPT", "c1", ExtractionContract.RELATION_CANDIDATE, null);
        var invalidCode = typeCandidate("c1", "intervention-措施", "规律运动");
        var fixture = fixture(List.of(fact), List.of(invalidCode), ENTITY_FOCUS);

        var candidate = fixture.extract().candidates().getFirst();

        assertThat(candidate.code())
                .matches("T_[0-9A-F]{8}")
                .isEqualTo(ExtractionContract.fallbackCode("ENTITY_TYPE", "干预措施"));
        assertThat(ExtractionContract.CODE_PATTERN.matcher(candidate.code()).matches()).isTrue();
        assertThat(ExtractionContract.fallbackCode("RELATION_TYPE", "降低")).matches("R_[0-9A-F]{8}");
    }

    @Test
    @DisplayName("Given 关系候选引用不存在或种类不符 When 校验 Then 清空引用且事实按未归类保留")
    void should_clear_relation_candidate_reference_when_missing_or_wrong_kind() {
        var missing = entityFact("CONCEPT", null, ExtractionContract.RELATION_CANDIDATE, "c9");
        var wrongKind = entityFact("CONCEPT", null, ExtractionContract.RELATION_CANDIDATE, "c1");
        var type = typeCandidate("c1", "INTERVENTION", "规律运动");
        var fixture = fixture(List.of(missing, wrongKind), List.of(type), ENTITY_FOCUS);

        var chunk = fixture.extract();

        assertThat(chunk.facts()).hasSize(2);
        assertThat(chunk.facts())
                .allSatisfy(
                        triple -> {
                            assertThat(triple.relation())
                                    .isEqualTo(ExtractionContract.RELATION_CANDIDATE);
                            assertThat(triple.relationCandidate()).isNull();
                        });
        assertThat(chunk.candidates()).isEmpty();
    }

    @Test
    @DisplayName("Given 单块候选超过上限 When 校验 Then 只保留前 20 个且事实不失败")
    void should_keep_only_first_candidates_within_limit() {
        var limit = EntityExtractionPrompt.MAX_CANDIDATES_PER_CHUNK;
        var candidates =
                IntStream.rangeClosed(1, limit + 1)
                        .mapToObj(index -> typeCandidate("c" + index, "TYPE_" + index, "规律运动"))
                        .toList();
        var facts =
                IntStream.rangeClosed(1, limit + 1)
                        .mapToObj(
                                index ->
                                        entityFact(
                                                "CONCEPT",
                                                "c" + index,
                                                ExtractionContract.RELATION_CANDIDATE,
                                                null))
                        .toList();
        var fixture = fixture(facts, candidates, ENTITY_FOCUS);

        var chunk = fixture.extract();

        assertThat(chunk.facts()).hasSize(limit + 1);
        assertThat(chunk.candidates()).hasSize(limit);
        assertThat(chunk.facts().getLast().subjectTypeCandidate()).isNull();
    }

    @Test
    @DisplayName("Given run 冻结的契约 When 抽取 Then user prompt 注入词表且计量输入含 schema 与指令摘要")
    void should_inject_ontology_and_meter_contract_digests() {
        var fixture = fixture(List.of(literal()));

        fixture.extract();

        var input = ArgumentCaptor.forClass(String.class);
        verify(fixture.meter())
                .invokeEntityExtraction(
                        any(), anyString(), anyString(), anyString(), input.capture(), any());
        assertThat(input.getValue())
                .contains(CONTRACT.schemaDigest())
                .contains(CONTRACT.instructionsDigest())
                .contains(CONTRACT.ontologyBlock())
                .doesNotContain("{ontology}");
    }

    @Test
    @DisplayName("Given run 未冻结抽取契约 When 抽取 Then 拒绝执行且不调用模型")
    void should_reject_run_without_contract() {
        var fixture = fixture(List.of(literal()));
        var run = withoutContract(fixture.run());

        assertThatThrownBy(
                        () ->
                                fixture.service()
                                        .extract(
                                                run,
                                                new FocusContext(
                                                        UUID.randomUUID(),
                                                        LITERAL_FOCUS,
                                                        List.of(),
                                                        List.of()),
                                                () -> {}))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("未冻结本体抽取契约");
        verifyNoInteractions(fixture.meter());
    }

    private void assertDiscardedTriples(List<ExtractedTriple> triples) {
        assertDiscardedTriples(triples, LITERAL_FOCUS);
    }

    private void assertDiscardedTriples(List<ExtractedTriple> triples, String focus) {
        var fixture = fixture(triples, List.of(), focus);

        assertThat(fixture.extractAndPersist()).isZero();
        verifyNoInteractions(fixture.resolver(), fixture.store());
    }

    private static void verifyLiteralPersisted(
            Fixture fixture,
            UUID subjectId,
            String value,
            Instant validAt,
            Map<String, Object> attributes) {
        verify(fixture.store(), times(1))
                .persistLiteralFact(
                        fixture.run(),
                        subjectId,
                        new TrustedKnowledgeStore.FactRelation(
                                CONTRACT.ontology().relationType("HAS_VALUE").orElseThrow().id(),
                                null,
                                "等于",
                                Set.of()),
                        value,
                        0.9,
                        fixture.chunkId(),
                        LITERAL_FOCUS,
                        0,
                        8,
                        List.of(),
                        new TrustedKnowledgeStore.FactAssertion(validAt, null, attributes));
    }

    /** 模拟批量消歧：全部 mention 解析为同一实体。 */
    private static Map<MentionKey, UUID> resolvedTo(Collection<EntityMention> mentions, UUID id) {
        var resolved = new HashMap<MentionKey, UUID>();
        mentions.forEach(mention -> resolved.put(MentionKey.of(mention), id));
        return resolved;
    }

    private Fixture fixture(List<ExtractedTriple> triples) {
        return fixture(triples, List.of(), LITERAL_FOCUS);
    }

    private Fixture fixture(
            List<ExtractedTriple> triples, List<ExtractedCandidate> candidates, String focus) {
        var meter = mock(KnowledgeAiMeter.class);
        var resolver = mock(IncrementalEntityResolver.class);
        var store = mock(TrustedKnowledgeStore.class);
        var localService =
                new EntityExtractionService(
                        mock(DashScopeStructuredOutputClient.class),
                        meter,
                        resolver,
                        mock(OntologyCandidateNormalizer.class),
                        store);
        var runId = UUID.randomUUID();
        var run =
                new RunContext(
                        runId,
                        1,
                        10L,
                        20L,
                        new BillingContext("tenant", runId, 30L),
                        null,
                        1,
                        "PROCESSING",
                        "extraction prompt",
                        "prompt-digest",
                        1,
                        "<ONTOLOGY data=\"true\">{ontology}</ONTOLOGY><FOCUS>{focus}</FOCUS>",
                        "user-prompt-digest",
                        1,
                        EntityExtractionPrompt.OUTPUT_CONTRACT_VERSION,
                        "extraction-model",
                        "resolution prompt",
                        "resolution-prompt-digest",
                        1,
                        "resolution user prompt",
                        "resolution-user-prompt-digest",
                        1,
                        EntityResolutionPrompt.OUTPUT_CONTRACT_VERSION,
                        "resolution-model",
                        "ontology normalization prompt",
                        "ontology-normalization-prompt-digest",
                        1,
                        "ontology normalization user prompt",
                        "ontology-normalization-user-prompt-digest",
                        1,
                        "ontology-normalization-contract",
                        CONTRACT.ontology(),
                        CONTRACT);
        var chunkId = UUID.randomUUID();
        when(meter.invokeEntityExtraction(
                        any(), anyString(), anyString(), anyString(), anyString(), any()))
                .thenReturn(new ExtractedFacts(triples, candidates));
        return new Fixture(localService, meter, resolver, store, run, chunkId, focus);
    }

    private static RunContext withoutContract(RunContext run) {
        return new RunContext(
                run.runId(),
                run.runNo(),
                run.knowledgeBaseId(),
                run.documentId(),
                run.billing(),
                run.expectedActiveRunId(),
                run.fencingToken(),
                run.status(),
                run.extractionSystemPrompt(),
                run.extractionPromptDigest(),
                run.extractionPromptVersion(),
                run.extractionUserPrompt(),
                run.extractionUserPromptDigest(),
                run.extractionUserPromptVersion(),
                run.extractionOutputContractVersion(),
                run.extractionModelId(),
                run.entityResolutionSystemPrompt(),
                run.entityResolutionPromptDigest(),
                run.entityResolutionPromptVersion(),
                run.entityResolutionUserPrompt(),
                run.entityResolutionUserPromptDigest(),
                run.entityResolutionUserPromptVersion(),
                run.entityResolutionOutputContractVersion(),
                run.entityResolutionModelId(),
                run.ontologyNormalizationSystemPrompt(),
                run.ontologyNormalizationPromptDigest(),
                run.ontologyNormalizationPromptVersion(),
                run.ontologyNormalizationUserPrompt(),
                run.ontologyNormalizationUserPromptDigest(),
                run.ontologyNormalizationUserPromptVersion(),
                run.ontologyNormalizationOutputContractVersion(),
                null,
                null);
    }

    private static OntologySnapshot snapshot() {
        var types =
                List.of("METRIC", "SYSTEM", "CONCEPT", "OTHER").stream()
                        .map(
                                code ->
                                        new EntityTypeDef(
                                                UUID.randomUUID(),
                                                code,
                                                code,
                                                code + " 定义",
                                                null,
                                                1))
                        .toList();
        var hasValue =
                new RelationTypeDef(
                        UUID.randomUUID(),
                        "HAS_VALUE",
                        "数值",
                        "指标的取值",
                        Set.of(),
                        Set.of(),
                        false,
                        true,
                        false,
                        null);
        return OntologySnapshot.create(
                10L, UUID.randomUUID(), 1, types, List.of(hasValue), Map.of(), Map.of());
    }

    private static ExtractedTriple literal() {
        return literal("20°C");
    }

    private static ExtractedTriple literal(String object) {
        return literal(object, 0.9, null, null, Map.of());
    }

    private static ExtractedTriple literal(
            String object,
            double confidence,
            Instant validAt,
            Instant invalidAt,
            Map<String, Object> attributes) {
        return fact(
                "METRIC",
                "HAS_VALUE",
                object,
                "LITERAL",
                "",
                LITERAL_FOCUS,
                confidence,
                validAt,
                invalidAt,
                attributes);
    }

    private static ExtractedTriple fact(
            String subjectType,
            String relation,
            String object,
            String objectKind,
            String objectType,
            String evidence,
            double confidence,
            Instant validAt,
            Instant invalidAt,
            Map<String, Object> attributes) {
        return new ExtractedTriple(
                "水温",
                subjectType,
                null,
                "",
                "等于",
                relation,
                null,
                object,
                objectKind,
                objectType,
                null,
                "",
                evidence,
                null,
                null,
                confidence,
                validAt,
                invalidAt,
                attributes);
    }

    /** 焦点为 {@link #ENTITY_FOCUS} 的实体事实："规律运动" 降低 "血糖"。 */
    private static ExtractedTriple entityFact(
            String objectType, String subjectCandidate, String relation, String relationCandidate) {
        return new ExtractedTriple(
                "规律运动",
                "CONCEPT",
                subjectCandidate,
                "一种生活方式",
                "降低",
                relation,
                relationCandidate,
                "血糖",
                "ENTITY",
                objectType,
                null,
                "血液中的葡萄糖",
                ENTITY_FOCUS,
                null,
                null,
                0.9,
                null,
                null,
                Map.of());
    }

    private static ExtractedCandidate typeCandidate(String key, String code, String evidence) {
        return new ExtractedCandidate(
                key, "ENTITY_TYPE", "干预措施", code, "为改善健康采取的行动", "CONCEPT", evidence, null, null);
    }

    private static ExtractedCandidate relationCandidate(String key, String code, String evidence) {
        return new ExtractedCandidate(
                key, "RELATION_TYPE", "降低", code, "使指标数值下降", "", evidence, null, null);
    }

    private static ExtractedTriple triple(String evidence, int start, int end) {
        return triple(evidence, start, end, 0.95);
    }

    private static ExtractedTriple triple(String evidence, int start, int end, double confidence) {
        return new ExtractedTriple(
                "PostgreSQL",
                "SYSTEM",
                null,
                "",
                "IS_TRUTH_SOURCE",
                ExtractionContract.RELATION_CANDIDATE,
                null,
                "Knowledge",
                "ENTITY",
                "CONCEPT",
                null,
                "",
                evidence,
                start,
                end,
                confidence,
                null,
                null,
                Map.of());
    }

    private record Fixture(
            EntityExtractionService service,
            KnowledgeAiMeter meter,
            IncrementalEntityResolver resolver,
            TrustedKnowledgeStore store,
            RunContext run,
            UUID chunkId,
            String focus) {

        private ChunkFacts extract() {
            return service.extract(
                    run, new FocusContext(chunkId, focus, List.of(), List.of()), () -> {});
        }

        private int extractAndPersist() {
            return service.persist(run, List.of(extract()), () -> {});
        }
    }
}
