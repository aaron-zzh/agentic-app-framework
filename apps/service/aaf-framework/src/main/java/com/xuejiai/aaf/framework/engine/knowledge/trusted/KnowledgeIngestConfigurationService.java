package com.xuejiai.aaf.framework.engine.knowledge.trusted;

import java.util.Objects;

import org.springframework.stereotype.Component;

import com.xuejiai.aaf.framework.engine.knowledge.graph.EntityExtractionPrompt;
import com.xuejiai.aaf.framework.engine.knowledge.graph.EntityResolutionPrompt;
import com.xuejiai.aaf.framework.engine.knowledge.ontology.OntologyNormalizationPrompt;
import com.xuejiai.aaf.framework.engine.knowledge.ontology.OntologyProperties;
import com.xuejiai.aaf.framework.intelligent.core.model.AiModelRepository;
import com.xuejiai.aaf.framework.intelligent.core.model.CapabilityRoutingContext;
import com.xuejiai.aaf.framework.intelligent.core.model.ModelPreference;
import com.xuejiai.aaf.framework.intelligent.core.model.ModelPreferenceRepository;
import com.xuejiai.aaf.framework.intelligent.core.prompt.PromptTemplateService;
import com.xuejiai.aaf.framework.intelligent.core.prompt.ResolvedPromptTemplate;

import lombok.RequiredArgsConstructor;

/** 解析知识入库的已发布 PROCESSING Prompt 与系统模型偏好。 */
@Component
@RequiredArgsConstructor
public class KnowledgeIngestConfigurationService {

    public static final String EXTRACTION_SYSTEM_PROMPT = "aaf.knowledge.fact-extraction.system";
    public static final String EXTRACTION_USER_PROMPT = "aaf.knowledge.fact-extraction.user";
    public static final String RESOLUTION_SYSTEM_PROMPT = "aaf.knowledge.entity-resolution.system";
    public static final String RESOLUTION_USER_PROMPT = "aaf.knowledge.entity-resolution.user";
    public static final String ONTOLOGY_NORMALIZATION_SYSTEM_PROMPT =
            "aaf.knowledge.ontology-normalization.system";
    public static final String ONTOLOGY_NORMALIZATION_USER_PROMPT =
            "aaf.knowledge.ontology-normalization.user";
    public static final String DOCUMENT_SUMMARY_SYSTEM_PROMPT =
            "aaf.knowledge.document-summary.system";
    public static final String DOCUMENT_SUMMARY_USER_PROMPT = "aaf.knowledge.document-summary.user";
    public static final String BASE_SUMMARY_SYSTEM_PROMPT = "aaf.knowledge.base-summary.system";
    public static final String BASE_SUMMARY_USER_PROMPT = "aaf.knowledge.base-summary.user";
    public static final String COMMUNITY_SUMMARY_SYSTEM_PROMPT =
            "aaf.knowledge.community-summary.system";
    public static final String COMMUNITY_SUMMARY_USER_PROMPT =
            "aaf.knowledge.community-summary.user";

    private final PromptTemplateService promptTemplates;
    private final ModelPreferenceRepository preferenceRepository;
    private final AiModelRepository modelRepository;
    private final OntologyProperties ontologyProperties;

    public Snapshot resolve() {
        var extractionSystem = promptTemplates.requirePublished(EXTRACTION_SYSTEM_PROMPT);
        var extractionUser = promptTemplates.requirePublished(EXTRACTION_USER_PROMPT);
        var resolutionSystem = promptTemplates.requirePublished(RESOLUTION_SYSTEM_PROMPT);
        var resolutionUser = promptTemplates.requirePublished(RESOLUTION_USER_PROMPT);
        var normalizationSystem =
                promptTemplates.requirePublished(ONTOLOGY_NORMALIZATION_SYSTEM_PROMPT);
        var normalizationUser =
                promptTemplates.requirePublished(ONTOLOGY_NORMALIZATION_USER_PROMPT);
        return new Snapshot(
                extractionSystem,
                extractionUser,
                EntityExtractionPrompt.OUTPUT_CONTRACT_VERSION,
                resolveSystemChatModel(CapabilityRoutingContext.CAP_KNOWLEDGE_EXTRACTION),
                resolutionSystem,
                resolutionUser,
                EntityResolutionPrompt.OUTPUT_CONTRACT_VERSION,
                resolveSystemChatModel(CapabilityRoutingContext.CAP_KNOWLEDGE_ENTITY_RESOLUTION),
                normalizationSystem,
                normalizationUser,
                OntologyNormalizationPrompt.OUTPUT_CONTRACT_VERSION,
                ontologyProperties.autoMapMaxDistance()
                        + "|"
                        + ontologyProperties.judgeMaxDistance());
    }

    /**
     * 解析文档摘要与知识库涵盖主题使用的 Prompt 与系统模型。
     *
     * <p>摘要不参与入库指纹：修改摘要 Prompt 或模型只影响之后生成的摘要，不触发文档重新入库。
     */
    public SummarySnapshot resolveSummary() {
        return new SummarySnapshot(
                promptTemplates.requirePublished(DOCUMENT_SUMMARY_SYSTEM_PROMPT),
                promptTemplates.requirePublished(DOCUMENT_SUMMARY_USER_PROMPT),
                promptTemplates.requirePublished(BASE_SUMMARY_SYSTEM_PROMPT),
                promptTemplates.requirePublished(BASE_SUMMARY_USER_PROMPT),
                resolveSystemChatModel(CapabilityRoutingContext.CAP_KNOWLEDGE_SUMMARY));
    }

    /** 解析社区摘要使用的 Prompt 与系统模型；模型与文档摘要共用知识摘要能力偏好。 */
    public CommunitySummarySnapshot resolveCommunitySummary() {
        return new CommunitySummarySnapshot(
                promptTemplates.requirePublished(COMMUNITY_SUMMARY_SYSTEM_PROMPT),
                promptTemplates.requirePublished(COMMUNITY_SUMMARY_USER_PROMPT),
                resolveSystemChatModel(CapabilityRoutingContext.CAP_KNOWLEDGE_SUMMARY));
    }

    private String resolveSystemChatModel(String capability) {
        var preference =
                preferenceRepository
                        .findByScopeAndScopeIdIsNullAndCapability(
                                ModelPreference.SCOPE_SYSTEM, capability)
                        .orElseThrow(() -> new IllegalStateException("缺少系统模型偏好: " + capability));
        if (preference.getModelIds() == null || preference.getModelIds().isEmpty()) {
            throw new IllegalStateException("系统模型偏好没有候选模型: " + capability);
        }
        return preference.getModelIds().stream()
                .filter(Objects::nonNull)
                .map(String::trim)
                .filter(modelId -> !modelId.isEmpty())
                .map(modelRepository::findByModelIdAndEnabledTrue)
                .filter(java.util.Optional::isPresent)
                .map(java.util.Optional::get)
                .filter(model -> model.hasCapability(CapabilityRoutingContext.CAP_CHAT))
                .map(model -> model.getModelId())
                .findFirst()
                .orElseThrow(
                        () -> new IllegalStateException("系统模型偏好没有已启用的 CHAT 模型: " + capability));
    }

    /**
     * 入库配置快照。
     *
     * <p>指纹使用的摘要必须同时覆盖 system 与 user 两个模板——只取其一时，改动另一个不会让指纹失效，会导致复用陈旧的入库结果。
     *
     * @param ontologyNormalizationConfig 候选归一距离分档 {@code
     *     autoMapMaxDistance|judgeMaxDistance}，计入指纹；归一模型复用 {@code entityResolutionModelId}
     */
    public record Snapshot(
            ResolvedPromptTemplate extractionSystem,
            ResolvedPromptTemplate extractionUser,
            String extractionOutputContractVersion,
            String extractionModelId,
            ResolvedPromptTemplate entityResolutionSystem,
            ResolvedPromptTemplate entityResolutionUser,
            String entityResolutionOutputContractVersion,
            String entityResolutionModelId,
            ResolvedPromptTemplate ontologyNormalizationSystem,
            ResolvedPromptTemplate ontologyNormalizationUser,
            String ontologyNormalizationOutputContractVersion,
            String ontologyNormalizationConfig) {

        /** 事实抽取 system + user 模板对的合并摘要。 */
        public String extractionPromptPairDigest() {
            return pairDigest(extractionSystem, extractionUser);
        }

        /** 实体归一 system + user 模板对的合并摘要。 */
        public String entityResolutionPromptPairDigest() {
            return pairDigest(entityResolutionSystem, entityResolutionUser);
        }

        /** 本体候选归一 system + user 模板对的合并摘要。 */
        public String ontologyNormalizationPromptPairDigest() {
            return pairDigest(ontologyNormalizationSystem, ontologyNormalizationUser);
        }

        /** 候选归一距离分档配置的摘要。 */
        public String ontologyNormalizationConfigDigest() {
            return TrustedKnowledgeStore.sha256(ontologyNormalizationConfig);
        }

        private static String pairDigest(
                ResolvedPromptTemplate system, ResolvedPromptTemplate user) {
            return TrustedKnowledgeStore.sha256(system.sha256() + "|" + user.sha256());
        }
    }

    /** 文档摘要与知识库涵盖主题的配置快照。 */
    public record SummarySnapshot(
            ResolvedPromptTemplate documentSystem,
            ResolvedPromptTemplate documentUser,
            ResolvedPromptTemplate baseSystem,
            ResolvedPromptTemplate baseUser,
            String modelId) {}

    /** 社区摘要的配置快照。 */
    public record CommunitySummarySnapshot(
            ResolvedPromptTemplate system, ResolvedPromptTemplate user, String modelId) {}
}
