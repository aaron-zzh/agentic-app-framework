package com.xuejiai.aaf.framework.engine.knowledge.trusted;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import java.sql.ResultSet;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;

import com.xuejiai.aaf.framework.engine.knowledge.graph.EntityExtractionPrompt;
import com.xuejiai.aaf.framework.engine.knowledge.graph.EntityResolutionPrompt;
import com.xuejiai.aaf.framework.engine.knowledge.graph.ExtractionContract;
import com.xuejiai.aaf.framework.engine.knowledge.ontology.EntityTypeDef;
import com.xuejiai.aaf.framework.engine.knowledge.ontology.OntologyNormalizationPrompt;
import com.xuejiai.aaf.framework.engine.knowledge.ontology.OntologySnapshot;
import com.xuejiai.aaf.framework.engine.knowledge.ontology.OntologyStore;
import com.xuejiai.aaf.framework.engine.knowledge.trusted.KnowledgeUsagePort.BillingContext;
import com.xuejiai.aaf.framework.engine.knowledge.trusted.TrustedKnowledgeStore.RunContext;
import com.xuejiai.aaf.framework.intelligent.core.prompt.ResolvedPromptTemplate;

class TrustedKnowledgeStoreRunTest {

    private static final UUID VERSION_ID = UUID.randomUUID();

    @Test
    @DisplayName("Given 同文档并发 beginRun When 分配 runNo Then 先锁文档再查询序号与插入")
    void should_lock_document_before_allocating_concurrent_run_number() {
        var sql = new ArrayList<String>();
        var jdbc = beginRunJdbc(sql, new ArrayList<>());
        var store = new TrustedKnowledgeStore(jdbc, mock(OntologyStore.class), null);
        var ontology = ontology(VERSION_ID);

        var run =
                store.beginRun(
                        1L,
                        2L,
                        3L,
                        "content-hash",
                        "fingerprint",
                        "parser",
                        "chunk",
                        snapshot(),
                        ontology,
                        ExtractionContract.forOntology(ontology),
                        "embedding");

        assertThat(run.runNo()).isEqualTo(1L);
        assertThat(run.extractionSystemPrompt()).isEqualTo("prompt snapshot");
        assertThat(run.extractionModelId()).isEqualTo("extraction-model");
        assertThat(run.entityResolutionSystemPrompt()).isEqualTo("resolution prompt snapshot");
        var lockIndex = indexOf(sql, "FOR UPDATE OF d");
        var allocateIndex = indexOf(sql, "MAX(run_no)");
        var insertIndex = indexOf(sql, "INSERT INTO ai_knowledge_ingest_run");
        assertThat(lockIndex).isGreaterThanOrEqualTo(0);
        assertThat(allocateIndex).isGreaterThan(lockIndex);
        assertThat(insertIndex).isGreaterThan(allocateIndex);
    }

    @Test
    @DisplayName("Given 新建 run When beginRun Then 直接冻结传入快照与契约并写入版本、摘要与归一提示词")
    void should_freeze_given_snapshot_when_creating_run() {
        // 准备参数
        var insertArgs = new ArrayList<Object[]>();
        var ontologyStore = mock(OntologyStore.class);
        var store =
                new TrustedKnowledgeStore(
                        beginRunJdbc(new ArrayList<>(), insertArgs), ontologyStore, null);
        var ontology = ontology(VERSION_ID);
        var contract = ExtractionContract.forOntology(ontology);

        // 调用
        var run =
                store.beginRun(
                        1L,
                        2L,
                        3L,
                        "content-hash",
                        "fingerprint",
                        "parser",
                        "chunk",
                        snapshot(),
                        ontology,
                        contract,
                        "embedding");

        // 断言
        assertThat(run.ontology()).isSameAs(ontology);
        assertThat(run.extractionContract()).isSameAs(contract);
        assertThat(run.ontologyNormalizationSystemPrompt()).isEqualTo("normalization prompt");
        assertThat(run.ontologyNormalizationUserPrompt()).isEqualTo("normalization user prompt");
        assertThat(run.ontologyNormalizationOutputContractVersion())
                .isEqualTo(OntologyNormalizationPrompt.OUTPUT_CONTRACT_VERSION);
        assertThat(insertArgs).hasSize(1);
        assertThat(insertArgs.getFirst())
                .contains(
                        VERSION_ID,
                        ontology.digest(),
                        "normalization prompt",
                        "normalization user prompt",
                        OntologyNormalizationPrompt.OUTPUT_CONTRACT_VERSION);
        verifyNoInteractions(ontologyStore);
    }

    @Test
    @DisplayName("Given 契约不是由传入快照构建 When beginRun Then 拒绝开始 run")
    void should_reject_contract_built_from_other_snapshot() {
        var store =
                new TrustedKnowledgeStore(
                        mock(JdbcTemplate.class), mock(OntologyStore.class), null);
        var ontology = ontology(VERSION_ID);
        var otherContract = ExtractionContract.forOntology(ontology(VERSION_ID));

        assertThatThrownBy(
                        () ->
                                store.beginRun(
                                        1L,
                                        2L,
                                        3L,
                                        "content-hash",
                                        "fingerprint",
                                        "parser",
                                        "chunk",
                                        snapshot(),
                                        ontology,
                                        otherContract,
                                        "embedding"))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("抽取契约");
    }

    @Test
    @DisplayName("Given 相同文档 fingerprint 已有 run When 再次 beginRun Then 恢复数据库冻结配置、按 run 版本加载快照且不重复插入")
    void should_reuse_existing_run_for_same_fingerprint() {
        // 准备参数
        var existingRunId = UUID.randomUUID();
        var statements = new ArrayList<String>();
        var jdbc = reuseJdbc(statements, existingRunId, VERSION_ID);
        var ontologyStore = mock(OntologyStore.class);
        var frozen = ontology(VERSION_ID);
        var current = ontology(VERSION_ID);

        // mock 方法
        when(ontologyStore.snapshot(VERSION_ID)).thenReturn(frozen);

        // 调用
        var run =
                new TrustedKnowledgeStore(jdbc, ontologyStore, null)
                        .beginRun(
                                1L,
                                2L,
                                3L,
                                "content-hash",
                                "fingerprint",
                                "parser",
                                "chunk",
                                snapshot(),
                                current,
                                ExtractionContract.forOntology(current),
                                "embedding");

        // 断言
        assertThat(run.runId()).isEqualTo(existingRunId);
        assertThat(run.extractionSystemPrompt()).isEqualTo("stored prompt");
        assertThat(run.extractionModelId()).isEqualTo("stored-extraction-model");
        assertThat(run.entityResolutionSystemPrompt()).isEqualTo("stored-resolution-prompt");
        assertThat(run.entityResolutionPromptDigest()).isEqualTo("stored-resolution-prompt-digest");
        assertThat(run.entityResolutionModelId()).isEqualTo("stored-resolution-model");
        assertThat(run.ontologyNormalizationSystemPrompt())
                .isEqualTo("stored-normalization-prompt");
        assertThat(run.ontologyNormalizationUserPromptDigest())
                .isEqualTo("stored-normalization-user-prompt-digest");
        assertThat(run.ontology()).isSameAs(frozen);
        assertThat(run.extractionContract().ontology()).isSameAs(frozen);
        assertThat(statements)
                .noneMatch(statement -> statement.contains("INSERT INTO ai_knowledge_ingest_run"));
    }

    @Test
    @DisplayName("Given 已有 run 冻结的本体版本与本次快照不同 When 复用 Then 拒绝复用")
    void should_reject_reuse_when_frozen_version_differs() {
        // 准备参数
        var otherVersion = UUID.randomUUID();
        var jdbc = reuseJdbc(new ArrayList<>(), UUID.randomUUID(), otherVersion);
        var ontologyStore = mock(OntologyStore.class);
        var current = ontology(VERSION_ID);

        // mock 方法
        when(ontologyStore.snapshot(otherVersion)).thenReturn(ontology(otherVersion));

        // 调用 + 断言
        assertThatThrownBy(
                        () ->
                                new TrustedKnowledgeStore(jdbc, ontologyStore, null)
                                        .beginRun(
                                                1L,
                                                2L,
                                                3L,
                                                "content-hash",
                                                "fingerprint",
                                                "parser",
                                                "chunk",
                                                snapshot(),
                                                current,
                                                ExtractionContract.forOntology(current),
                                                "embedding"))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("本体版本");
    }

    @Test
    @DisplayName("Given 新 worker 已推进 fencing token When 旧 worker 迟到 publish Then 拒绝回切当前代际")
    void should_reject_late_publish_after_fencing_token_advances() {
        var activeRun = UUID.randomUUID();
        var run =
                new RunContext(
                        UUID.randomUUID(),
                        2,
                        1L,
                        2L,
                        new BillingContext("tenant", UUID.randomUUID(), 10L),
                        activeRun,
                        4,
                        "PROCESSING",
                        "prompt snapshot",
                        "prompt-digest",
                        1,
                        "user prompt snapshot",
                        "user-prompt-digest",
                        1,
                        EntityExtractionPrompt.OUTPUT_CONTRACT_VERSION,
                        "extraction-model",
                        "resolution prompt snapshot",
                        "resolution-prompt-digest",
                        1,
                        "resolution user prompt snapshot",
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
                        null,
                        null);
        var jdbc =
                mock(
                        JdbcTemplate.class,
                        invocation -> {
                            if (invocation.getArguments().length > 1
                                    && invocation.getArgument(0) instanceof String statement
                                    && statement.contains("active_run_id, ingest_fence")) {
                                @SuppressWarnings("unchecked")
                                var mapper = (RowMapper<Object>) invocation.getArgument(1);
                                var rs = mock(ResultSet.class);
                                when(rs.getObject(1, UUID.class)).thenReturn(activeRun);
                                when(rs.getLong(2)).thenReturn(5L);
                                return mapper.mapRow(rs, 0);
                            }
                            return org.mockito.Answers.RETURNS_DEFAULTS.answer(invocation);
                        });

        assertThatThrownBy(
                        () ->
                                new TrustedKnowledgeStore(jdbc, mock(OntologyStore.class), null)
                                        .publish(run, null))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("fencing");
    }

    @SuppressWarnings("unchecked")
    private JdbcTemplate beginRunJdbc(List<String> sql, List<Object[]> insertArgs) {
        return mock(
                JdbcTemplate.class,
                invocation -> {
                    if (invocation.getArguments().length > 0
                            && invocation.getArgument(0) instanceof String statement) {
                        sql.add(statement);
                        if ("query".equals(invocation.getMethod().getName())) {
                            return List.of();
                        }
                        if ("queryForObject".equals(invocation.getMethod().getName())) {
                            if (statement.contains("FOR UPDATE OF d")) {
                                var mapper = (RowMapper<Object>) invocation.getArgument(1);
                                var rs = mock(ResultSet.class);
                                when(rs.getObject(1, Long.class)).thenReturn(20L);
                                when(rs.getObject(2, Long.class)).thenReturn(10L);
                                when(rs.getString(3)).thenReturn("tenant");
                                when(rs.getObject(4, UUID.class)).thenReturn(null);
                                when(rs.getLong(5)).thenReturn(0L);
                                return mapper.mapRow(rs, 0);
                            }
                            if (statement.contains("MAX(run_no)")) {
                                return 1L;
                            }
                        }
                        if ("update".equals(invocation.getMethod().getName())) {
                            if (statement.contains("INSERT INTO ai_knowledge_ingest_run")) {
                                insertArgs.add(invocation.getArguments());
                            }
                            return 1;
                        }
                    }
                    return org.mockito.Answers.RETURNS_DEFAULTS.answer(invocation);
                });
    }

    private JdbcTemplate reuseJdbc(
            List<String> statements, UUID existingRunId, UUID ontologyVersionId) {
        return mock(
                JdbcTemplate.class,
                invocation -> {
                    if (invocation.getArguments().length == 0
                            || !(invocation.getArgument(0) instanceof String statement)) {
                        return org.mockito.Answers.RETURNS_DEFAULTS.answer(invocation);
                    }
                    statements.add(statement);
                    if ("queryForObject".equals(invocation.getMethod().getName())
                            && statement.contains("FOR UPDATE OF d")) {
                        @SuppressWarnings("unchecked")
                        var mapper = (RowMapper<Object>) invocation.getArgument(1);
                        var rs = mock(ResultSet.class);
                        when(rs.getObject(1, Long.class)).thenReturn(20L);
                        when(rs.getObject(2, Long.class)).thenReturn(10L);
                        when(rs.getString(3)).thenReturn("tenant");
                        when(rs.getObject(4, UUID.class)).thenReturn(null);
                        when(rs.getLong(5)).thenReturn(1L);
                        return mapper.mapRow(rs, 0);
                    }
                    if ("query".equals(invocation.getMethod().getName())) {
                        @SuppressWarnings("unchecked")
                        var mapper = (RowMapper<Object>) invocation.getArgument(1);
                        return List.of(
                                mapper.mapRow(storedRun(existingRunId, ontologyVersionId), 0));
                    }
                    return org.mockito.Answers.RETURNS_DEFAULTS.answer(invocation);
                });
    }

    private ResultSet storedRun(UUID existingRunId, UUID ontologyVersionId) throws Exception {
        var rs = mock(ResultSet.class);
        when(rs.getObject(1, UUID.class)).thenReturn(existingRunId);
        when(rs.getLong(2)).thenReturn(3L);
        when(rs.getLong(3)).thenReturn(1L);
        when(rs.getLong(4)).thenReturn(2L);
        when(rs.getLong(5)).thenReturn(10L);
        when(rs.getString(6)).thenReturn("tenant");
        when(rs.getObject(7, UUID.class)).thenReturn(null);
        when(rs.getLong(8)).thenReturn(1L);
        when(rs.getString(9)).thenReturn("PROCESSING");
        when(rs.getString(10)).thenReturn("stored prompt");
        when(rs.getString(11)).thenReturn("stored-prompt-digest");
        when(rs.getInt(12)).thenReturn(1);
        when(rs.getString(13)).thenReturn("stored-extraction-user-prompt");
        when(rs.getString(14)).thenReturn("stored-extraction-user-prompt-digest");
        when(rs.getInt(15)).thenReturn(1);
        when(rs.getString(16)).thenReturn(EntityExtractionPrompt.OUTPUT_CONTRACT_VERSION);
        when(rs.getString(17)).thenReturn("stored-extraction-model");
        when(rs.getString(18)).thenReturn("stored-resolution-prompt");
        when(rs.getString(19)).thenReturn("stored-resolution-prompt-digest");
        when(rs.getInt(20)).thenReturn(1);
        when(rs.getString(21)).thenReturn("stored-resolution-user-prompt");
        when(rs.getString(22)).thenReturn("stored-resolution-user-prompt-digest");
        when(rs.getInt(23)).thenReturn(1);
        when(rs.getString(24)).thenReturn(EntityResolutionPrompt.OUTPUT_CONTRACT_VERSION);
        when(rs.getString(25)).thenReturn("stored-resolution-model");
        when(rs.getObject(26, UUID.class)).thenReturn(ontologyVersionId);
        when(rs.getString(27)).thenReturn("stored-normalization-prompt");
        when(rs.getString(28)).thenReturn("stored-normalization-prompt-digest");
        when(rs.getInt(29)).thenReturn(1);
        when(rs.getString(30)).thenReturn("stored-normalization-user-prompt");
        when(rs.getString(31)).thenReturn("stored-normalization-user-prompt-digest");
        when(rs.getInt(32)).thenReturn(1);
        when(rs.getString(33)).thenReturn(OntologyNormalizationPrompt.OUTPUT_CONTRACT_VERSION);
        return rs;
    }

    private static OntologySnapshot ontology(UUID versionId) {
        var types =
                List.of("CONCEPT", "OTHER").stream()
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
        return OntologySnapshot.create(1L, versionId, 1, types, List.of(), Map.of(), Map.of());
    }

    private KnowledgeIngestConfigurationService.Snapshot snapshot() {
        return new KnowledgeIngestConfigurationService.Snapshot(
                template("aaf.knowledge.fact-extraction.system", "prompt snapshot", 'a'),
                template("aaf.knowledge.fact-extraction.user", "user prompt snapshot", 'b'),
                EntityExtractionPrompt.OUTPUT_CONTRACT_VERSION,
                "extraction-model",
                template(
                        "aaf.knowledge.entity-resolution.system",
                        "resolution prompt snapshot",
                        'c'),
                template(
                        "aaf.knowledge.entity-resolution.user",
                        "resolution user prompt snapshot",
                        'd'),
                EntityResolutionPrompt.OUTPUT_CONTRACT_VERSION,
                "resolution-model",
                template(
                        "aaf.knowledge.ontology-normalization.system", "normalization prompt", 'e'),
                template(
                        "aaf.knowledge.ontology-normalization.user",
                        "normalization user prompt",
                        'f'),
                OntologyNormalizationPrompt.OUTPUT_CONTRACT_VERSION,
                "0.08|0.2");
    }

    private static ResolvedPromptTemplate template(String name, String content, char digestFill) {
        return new ResolvedPromptTemplate(name, 1, content, String.valueOf(digestFill).repeat(64));
    }

    private int indexOf(List<String> sql, String fragment) {
        for (var index = 0; index < sql.size(); index++) {
            if (sql.get(index).contains(fragment)) {
                return index;
            }
        }
        return -1;
    }
}
