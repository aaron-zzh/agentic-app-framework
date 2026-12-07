package com.xuejiai.aaf.framework.engine.knowledge.community;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;

import org.springframework.ai.chat.model.ChatResponse;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

import com.xuejiai.aaf.framework.engine.credit.AiCreditGuard;
import com.xuejiai.aaf.framework.engine.knowledge.community.CommunitySummaryPrompt.CommunitySummaryOutput;
import com.xuejiai.aaf.framework.engine.knowledge.community.CommunitySummaryPrompt.SummaryContent;
import com.xuejiai.aaf.framework.engine.knowledge.community.KnowledgeCommunityBuilder.PlannedCommunity;
import com.xuejiai.aaf.framework.engine.knowledge.community.KnowledgeCommunityStore.BuildTarget;
import com.xuejiai.aaf.framework.engine.knowledge.community.KnowledgeCommunityStore.EntityProfile;
import com.xuejiai.aaf.framework.engine.knowledge.community.KnowledgeCommunityStore.FactDetail;
import com.xuejiai.aaf.framework.engine.knowledge.community.KnowledgeCommunityStore.FactEvidence;
import com.xuejiai.aaf.framework.engine.knowledge.community.KnowledgeCommunityStore.NewSummary;
import com.xuejiai.aaf.framework.engine.knowledge.community.KnowledgeCommunityStore.SummaryAssignment;
import com.xuejiai.aaf.framework.engine.knowledge.community.KnowledgeCommunityStore.SummaryRow;
import com.xuejiai.aaf.framework.engine.knowledge.embedding.EmbeddingProperties;
import com.xuejiai.aaf.framework.engine.knowledge.embedding.EmbeddingService;
import com.xuejiai.aaf.framework.engine.knowledge.summary.KnowledgeDocumentSummaryService;
import com.xuejiai.aaf.framework.engine.knowledge.trusted.KnowledgeIngestConfigurationService;
import com.xuejiai.aaf.framework.engine.knowledge.trusted.KnowledgeIngestConfigurationService.CommunitySummarySnapshot;
import com.xuejiai.aaf.framework.engine.knowledge.trusted.TrustedKnowledgeStore;
import com.xuejiai.aaf.framework.engine.lease.DistributedLeasePort;
import com.xuejiai.aaf.framework.engine.lease.DistributedLeasePort.Lease;
import com.xuejiai.aaf.framework.intelligent.ai.chat.DashScopeStructuredOutputClient;
import com.xuejiai.aaf.framework.intelligent.core.AiUsage;
import com.xuejiai.aaf.framework.intelligent.core.model.ModelManagementService;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;

/**
 * 社区摘要：在代际写入后、发布前，自底向上为每个社区确定摘要版本并回填 {@code membership.summary_id}，再为摘要版本补齐当前向量模型的向量。
 *
 * <p>复用：同一社区已有 {@code summary_input_digest} 与 {@code prompt_digest} 都相同的摘要版本时直接引用，不调用模型、不计费。社区身份按
 * member_hash 复用，三者相同即复用。
 *
 * <p>计费沿用 {@code KnowledgeBaseSummaryService} 的知识库级模式：付费人为知识库拥有者；每个社区调用前预检，调用后在同一事务内写入摘要版本并幂等结算，
 * 事务回滚时两者都不生效，提交后重试直接复用已落库的摘要版本。模型返回无效结构时不结算，本轮代际 FAILED。
 *
 * <p>摘要向量随知识库拥有者计费（{@link EmbeddingService#embed}），按全局向量模型记录 {@code model_id}。
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class KnowledgeCommunitySummarizer {

    static final String STAGE = "knowledge-community-summary";

    private static final int ENTITY_DESCRIPTION_MAX_LENGTH = 100;
    private static final String NONE = "（无）";

    private final KnowledgeCommunityStore store;
    private final KnowledgeIngestConfigurationService configurationService;
    private final DashScopeStructuredOutputClient structuredOutputClient;
    private final AiCreditGuard creditGuard;
    private final ModelManagementService modelManagementService;
    private final EmbeddingService embeddingService;
    private final EmbeddingProperties embeddingProperties;
    private final DistributedLeasePort leasePort;
    private final TransactionTemplate transactionTemplate;
    private final KnowledgeCommunityProperties properties;

    /**
     * 为代际内全部社区确定摘要版本、补齐向量并回填 membership；新生成数超过 {@code maxSummariesPerRun} 时在调用模型前抛出异常。
     *
     * @param levels 已写入代际的社区树，社区 id 与输入摘要已填充；下标 0 为底层
     */
    SummaryStats summarize(
            BuildTarget target,
            long generationId,
            Lease lease,
            List<List<PlannedCommunity>> levels,
            List<FactEvidence> factEvidence) {
        if (levels.isEmpty()) {
            return new SummaryStats(0, 0);
        }
        var configuration = configurationService.resolveCommunitySummary();
        var promptDigest = promptDigest(configuration);
        var all = levels.stream().flatMap(List::stream).toList();

        var existing = new HashMap<String, SummaryRow>();
        for (var row :
                store.findSummaries(
                        target.id(),
                        promptDigest,
                        all.stream().map(community -> community.communityId).toList())) {
            existing.put(reuseKey(row.communityId(), row.summaryInputDigest()), row);
        }
        var contents = new HashMap<Long, SummaryContent>();
        var summaryIds = new HashMap<Long, Long>();
        var missing = new ArrayList<PlannedCommunity>();
        for (var community : all) {
            var row = existing.get(reuseKey(community.communityId, community.summaryInputDigest));
            if (row == null) {
                missing.add(community);
            } else {
                contents.put(
                        community.communityId,
                        new SummaryContent(
                                row.title(), row.summary(), row.keyEntities(), row.rating()));
                summaryIds.put(community.communityId, row.id());
            }
        }
        if (missing.size() > properties.maxSummariesPerRun()) {
            throw new IllegalStateException(
                    "本轮需新生成社区摘要 %d 个，超过上限 %d"
                            .formatted(missing.size(), properties.maxSummariesPerRun()));
        }

        var bottomInputs = missing.stream().anyMatch(community -> community.level == 0);
        var source = bottomInputs ? loadSource(target.id(), missing, factEvidence) : null;
        for (var level : levels) {
            for (var community : level) {
                if (summaryIds.containsKey(community.communityId)) {
                    continue;
                }
                var input =
                        community.level == 0
                                ? bottomInput(community, source)
                                : upperInput(community, contents);
                var content =
                        generate(
                                target,
                                generationId,
                                lease,
                                configuration,
                                promptDigest,
                                community,
                                input);
                contents.put(community.communityId, content.content());
                summaryIds.put(community.communityId, content.summaryId());
            }
        }

        embedMissing(target, lease, contents, summaryIds);

        var assignments =
                all.stream()
                        .map(
                                community ->
                                        new SummaryAssignment(
                                                community.communityId,
                                                summaryIds.get(community.communityId)))
                        .toList();
        transactionTemplate.executeWithoutResult(
                status -> {
                    leasePort.requireCurrent(lease);
                    store.assignSummaries(generationId, lease.fencingToken(), assignments);
                });
        var reused = all.size() - missing.size();
        log.info(
                "社区摘要完成，knowledgeBaseId={}, generationId={}, summarized={}, reused={}",
                target.id(),
                generationId,
                missing.size(),
                reused);
        return new SummaryStats(missing.size(), reused);
    }

    private GeneratedSummary generate(
            BuildTarget target,
            long generationId,
            Lease lease,
            CommunitySummarySnapshot configuration,
            String promptDigest,
            PlannedCommunity community,
            SummaryInput input) {
        var userPrompt =
                KnowledgeDocumentSummaryService.fill(
                        configuration.user().content(),
                        Map.of(
                                "level", String.valueOf(community.level),
                                "memberCount", String.valueOf(community.members.size()),
                                "truncated", String.valueOf(input.truncated()),
                                "entities", input.entities(),
                                "facts", input.facts(),
                                "children", input.children()));

        leasePort.requireCurrent(lease);
        creditGuard.precheck(target.ownerId(), STAGE, AiCreditGuard.INESTIMABLE_COST);
        var result =
                structuredOutputClient.call(
                        configuration.modelId(),
                        configuration.system().content(),
                        userPrompt,
                        CommunitySummaryPrompt.OUTPUT_SCHEMA_NAME,
                        CommunitySummaryPrompt.OUTPUT_SCHEMA,
                        CommunitySummaryOutput.class);
        var content = CommunitySummaryPrompt.sanitize(result.entity(), input.knownNames());
        if (content == null) {
            throw new IllegalStateException(
                    "社区摘要结构化结果缺少标题或摘要，communityId=" + community.communityId);
        }
        long summaryId =
                transactionTemplate.execute(
                        status -> {
                            leasePort.requireCurrent(lease);
                            var id =
                                    store.insertSummary(
                                            generationId,
                                            lease.fencingToken(),
                                            new NewSummary(
                                                    community.communityId,
                                                    community.summaryInputDigest,
                                                    promptDigest,
                                                    content.title(),
                                                    content.summary(),
                                                    content.keyEntities(),
                                                    content.rating(),
                                                    configuration.modelId()));
                            settle(
                                    target,
                                    generationId,
                                    lease,
                                    community,
                                    promptDigest,
                                    configuration.modelId(),
                                    result.response());
                            return id;
                        });
        return new GeneratedSummary(summaryId, content);
    }

    /** 为缺少当前向量模型向量的摘要版本生成向量；向量写入不依赖代际，失败时本轮 FAILED，重试时只补缺失部分。 */
    private void embedMissing(
            BuildTarget target,
            Lease lease,
            Map<Long, SummaryContent> contents,
            Map<Long, Long> summaryIds) {
        var modelId = embeddingProperties.model();
        var embedded = store.embeddedSummaryIds(target.id(), modelId, summaryIds.values());
        var done = new HashSet<>(embedded);
        for (var entry : summaryIds.entrySet()) {
            var summaryId = entry.getValue();
            if (!done.add(summaryId)) {
                continue;
            }
            var content = contents.get(entry.getKey());
            leasePort.requireCurrent(lease);
            var vector =
                    embeddingService.embed(
                            content.title() + "\n" + content.summary(), target.ownerId());
            store.insertSummaryEmbedding(summaryId, target.id(), modelId, vector);
        }
    }

    /** 提示词指纹：system 与 user 模板摘要、输出契约与模型共同决定，任一变化即生成新摘要版本。 */
    private static String promptDigest(CommunitySummarySnapshot configuration) {
        return TrustedKnowledgeStore.sha256(
                String.join(
                        "|",
                        configuration.system().sha256(),
                        configuration.user().sha256(),
                        CommunitySummaryPrompt.OUTPUT_SCHEMA_NAME,
                        CommunitySummaryPrompt.OUTPUT_CONTRACT_VERSION,
                        configuration.modelId()));
    }

    private static String reuseKey(long communityId, String summaryInputDigest) {
        return communityId + ":" + summaryInputDigest;
    }

    // ------------------------------------------------------------------ 输入构建

    /** 待生成底层社区所需的实体资料与事实明细，一次查询。 */
    private BottomSource loadSource(
            Long knowledgeBaseId, List<PlannedCommunity> missing, List<FactEvidence> factEvidence) {
        var keysByEntity = new HashMap<UUID, Set<String>>();
        for (var row : factEvidence) {
            keysByEntity
                    .computeIfAbsent(row.subjectId(), key -> new LinkedHashSet<>())
                    .add(row.factKey());
            if (row.objectId() != null) {
                keysByEntity
                        .computeIfAbsent(row.objectId(), key -> new LinkedHashSet<>())
                        .add(row.factKey());
            }
        }
        var entityIds = new HashSet<UUID>();
        var factKeys = new HashSet<String>();
        for (var community : missing) {
            if (community.level != 0) {
                continue;
            }
            entityIds.addAll(community.members);
            for (var entityId : community.members) {
                factKeys.addAll(keysByEntity.getOrDefault(entityId, Set.of()));
            }
        }
        var facts = new HashMap<String, FactDetail>();
        store.factDetails(knowledgeBaseId, factKeys)
                .forEach(fact -> facts.put(fact.factKey(), fact));
        return new BottomSource(
                store.entityProfiles(knowledgeBaseId, entityIds), keysByEntity, facts);
    }

    /**
     * 底层社区输入：按社区内度数取核心实体与主要事实，实体约占预算 2/5，其余给事实；超出预算的部分截断并标记 truncated。
     *
     * <p>度数为成员实体在“任一端为成员”的事实中出现的次数；事实按两端度数之和降序。
     */
    private SummaryInput bottomInput(PlannedCommunity community, BottomSource source) {
        var factKeys = new LinkedHashSet<String>();
        for (var entityId : community.members) {
            factKeys.addAll(source.keysByEntity().getOrDefault(entityId, Set.of()));
        }
        var facts = new ArrayList<FactDetail>();
        var degree = new HashMap<UUID, Integer>();
        for (var key : factKeys) {
            var fact = source.facts().get(key);
            if (fact == null) {
                continue;
            }
            facts.add(fact);
            if (community.members.contains(fact.subjectId())) {
                degree.merge(fact.subjectId(), 1, Integer::sum);
            }
            if (community.members.contains(fact.objectId())) {
                degree.merge(fact.objectId(), 1, Integer::sum);
            }
        }

        var budget = properties.summaryTokenBudget();
        var truncated = false;
        var knownNames = new HashSet<String>();
        var entities = new StringBuilder();
        var entityBudget = budget * 2 / 5;
        var members =
                community.members.stream()
                        .sorted(
                                Comparator.comparing(
                                                (UUID id) -> degree.getOrDefault(id, 0))
                                        .reversed()
                                        .thenComparing(UUID::toString))
                        .toList();
        for (var entityId : members) {
            var profile = source.profiles().get(entityId);
            if (profile == null || profile.name() == null) {
                continue;
            }
            var name = clean(profile.name());
            knownNames.add(name);
            var line = entityLine(name, profile);
            if (estimate(entities) + estimate(line) > entityBudget) {
                truncated = true;
                continue;
            }
            entities.append(line).append('\n');
        }

        facts.sort(
                Comparator.comparing(
                                (FactDetail fact) ->
                                        degree.getOrDefault(fact.subjectId(), 0)
                                                + degree.getOrDefault(fact.objectId(), 0))
                        .reversed()
                        .thenComparing(FactDetail::factKey));
        var factBudget = budget - estimate(entities);
        var factLines = new StringBuilder();
        for (var fact : facts) {
            var line =
                    "- %s —%s→ %s"
                            .formatted(
                                    clean(fact.subjectName()),
                                    clean(fact.relation()),
                                    clean(fact.objectName()));
            if (estimate(factLines) + estimate(line) > factBudget) {
                truncated = true;
                break;
            }
            factLines.append(line).append('\n');
        }
        return new SummaryInput(
                orNone(entities), orNone(factLines), NONE, truncated, Set.copyOf(knownNames));
    }

    /** 上层社区输入：子社区摘要按评分降序填入预算，核心实体取子社区核心实体并集。 */
    private SummaryInput upperInput(
            PlannedCommunity community, Map<Long, SummaryContent> contents) {
        var children =
                community.children.stream()
                        .map(child -> contents.get(child.communityId))
                        .filter(Objects::nonNull)
                        .sorted(
                                Comparator.comparing(
                                                (SummaryContent content) ->
                                                        content.rating() == null
                                                                ? 0d
                                                                : content.rating())
                                        .reversed()
                                        .thenComparing(SummaryContent::title))
                        .toList();
        if (children.size() != community.children.size()) {
            throw new IllegalStateException("上层社区缺少子社区摘要，communityId=" + community.communityId);
        }
        var knownNames = new LinkedHashSet<String>();
        children.forEach(child -> knownNames.addAll(child.keyEntities()));
        var entities = new StringBuilder();
        for (var name : knownNames) {
            entities.append("- ").append(name).append('\n');
        }

        var budget = properties.summaryTokenBudget() - estimate(entities);
        var truncated = false;
        var lines = new StringBuilder();
        for (var child : children) {
            var line = "- 标题：%s\n  摘要：%s".formatted(child.title(), child.summary());
            if (estimate(lines) + estimate(line) > budget) {
                truncated = true;
                break;
            }
            lines.append(line).append('\n');
        }
        return new SummaryInput(
                orNone(entities), NONE, orNone(lines), truncated, Set.copyOf(knownNames));
    }

    private static String entityLine(String name, EntityProfile profile) {
        var line = new StringBuilder("- ").append(name);
        if (profile.type() != null && !profile.type().isBlank()) {
            line.append("（").append(clean(profile.type())).append("）");
        }
        var description = clean(profile.description());
        if (!description.isEmpty()) {
            if (description.codePointCount(0, description.length())
                    > ENTITY_DESCRIPTION_MAX_LENGTH) {
                description =
                        description.substring(
                                0,
                                description.offsetByCodePoints(0, ENTITY_DESCRIPTION_MAX_LENGTH));
            }
            line.append("：").append(description);
        }
        return line.toString();
    }

    /** token 数按字符数保守估算：中文约一字一 token，英文高估，预算只会偏紧。 */
    private static int estimate(CharSequence text) {
        return Character.codePointCount(text, 0, text.length());
    }

    private static String orNone(StringBuilder builder) {
        var text = builder.toString().stripTrailing();
        return text.isEmpty() ? NONE : text;
    }

    private static String clean(String value) {
        return value == null ? "" : value.replaceAll("\\s+", " ").strip();
    }

    // ------------------------------------------------------------------ 计费

    /** 幂等键含代际 id：摘要版本被清理后同一输入再次出现时，新调用的用量不会与旧结算记录冲突。 */
    private void settle(
            BuildTarget target,
            long generationId,
            Lease lease,
            PlannedCommunity community,
            String promptDigest,
            String modelId,
            ChatResponse response) {
        var metadata = response == null ? null : response.getMetadata();
        var providerUsage = metadata == null ? null : metadata.getUsage();
        long promptTokens =
                providerUsage == null || providerUsage.getPromptTokens() == null
                        ? 0
                        : providerUsage.getPromptTokens();
        long completionTokens =
                providerUsage == null || providerUsage.getCompletionTokens() == null
                        ? 0
                        : providerUsage.getCompletionTokens();
        var model = modelManagementService.getModel(modelId);
        var cost =
                price(model.getInputPricePerK(), promptTokens)
                        .add(price(model.getOutputPricePerK(), completionTokens));
        creditGuard.settleIdempotently(
                new AiCreditGuard.IdempotentUsageSettlement(
                        "knowledge:community-summary:%d:%d:%s:%s:%d"
                                .formatted(
                                        target.id(),
                                        community.communityId,
                                        community.summaryInputDigest,
                                        promptDigest,
                                        generationId),
                        target.tenantId(),
                        "knowledge-community-summary:" + target.id(),
                        String.valueOf(generationId),
                        lease.fencingToken(),
                        target.ownerId(),
                        model,
                        new ChatTokenUsage(promptTokens, completionTokens),
                        STAGE,
                        cost,
                        Instant.now(),
                        "知识社区摘要"));
    }

    private static BigDecimal price(BigDecimal pricePerK, long tokens) {
        return (pricePerK == null ? BigDecimal.ZERO : pricePerK)
                .multiply(BigDecimal.valueOf(tokens))
                .divide(BigDecimal.valueOf(1000), 6, RoundingMode.HALF_UP);
    }

    /** 本轮新生成与复用的摘要数。 */
    record SummaryStats(int summarized, int reused) {}

    private record GeneratedSummary(long summaryId, SummaryContent content) {}

    private record SummaryInput(
            String entities,
            String facts,
            String children,
            boolean truncated,
            Set<String> knownNames) {}

    private record BottomSource(
            Map<UUID, EntityProfile> profiles,
            Map<UUID, Set<String>> keysByEntity,
            Map<String, FactDetail> facts) {}

    private record ChatTokenUsage(long inputTokens, long outputTokens) implements AiUsage {
        @Override
        public Map<String, Object> standardUsage() {
            return Map.of("inputTokens", inputTokens, "outputTokens", outputTokens);
        }
    }
}
