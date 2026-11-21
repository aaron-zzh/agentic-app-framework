package com.xuejiai.aaf.module.ai.aigc.brand.service;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

import com.xuejiai.aaf.framework.org.OrgContext;
import com.xuejiai.aaf.framework.security.PermissionExecutionService;
import com.xuejiai.aaf.module.ai.aigc.brand.domain.AigcBrandProfile;
import com.xuejiai.aaf.module.ai.aigc.brand.domain.AigcBrandProfileDocumentRef;
import com.xuejiai.aaf.module.ai.aigc.brand.domain.AigcBrandProfileVersion;
import com.xuejiai.aaf.module.ai.aigc.brand.enums.AigcBrandProfileKind;
import com.xuejiai.aaf.module.ai.aigc.brand.enums.AigcBrandProfileVersionStatus;
import com.xuejiai.aaf.module.ai.aigc.brand.repository.AigcBrandProfileDocumentRefRepository;
import com.xuejiai.aaf.module.ai.aigc.brand.repository.AigcBrandProfileRepository;
import com.xuejiai.aaf.module.ai.aigc.brand.repository.AigcBrandProfileVersionRepository;
import com.xuejiai.aaf.module.ai.aigc.configuration.api.AigcSnippetApi;
import com.xuejiai.aaf.module.document.api.DocumentSourceApi;
import com.xuejiai.aaf.module.knowledge.domain.KnowledgeBase;
import com.xuejiai.aaf.module.knowledge.repository.KnowledgeBaseRepository;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;

/**
 * 启动后登记内置示例品牌「华哥·OPC」，供 AIGC 项目模板测试使用。
 *
 * <p>品牌归属平台向导知识库的归属者（admin）。品牌资料正文来自 {@code bootstrap/brand/} 下的内置文档，只登记到归属者文档库、 不导入知识库，由 {@code
 * read_content_materials} 按需读取。按版本 {@code rules.bootstrapKey} 幂等，已存在时跳过且不覆盖用户修改。
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class AigcBrandBootstrapInitializer {

    static final String BOOTSTRAP_KEY = "builtin:huage-opc";

    /** 平台向导知识库稳定标识，内置资料登记在其归属者的文档库中。 */
    private static final UUID PLATFORM_GUIDE_KNOWLEDGE_BASE_ID =
            UUID.fromString("00000000-0000-0000-0000-000000000301");

    private static final List<BootstrapDocument> DOCUMENTS =
            List.of(
                    new BootstrapDocument(
                            "bootstrap/brand/huage-opc-brand-handbook.md",
                            "华哥·OPC 品牌资料",
                            "service_catalog"));

    /** 品牌资料登记到文档库时使用的文档类型。 */
    private static final String DOCUMENT_TYPE = "brand-material";

    /** 内置品牌默认视觉风格对应的内置片段编码。 */
    private static final String DEFAULT_STYLE_BUILTIN_CODE = "promo-dark-tech-purple";

    private final AigcSnippetApi snippetApi;

    private final KnowledgeBaseRepository knowledgeBaseRepository;
    private final DocumentSourceApi documentSourceApi;
    private final AigcBrandProfileRepository profileRepository;
    private final AigcBrandProfileVersionRepository versionRepository;
    private final AigcBrandProfileDocumentRefRepository documentRefRepository;
    private final PermissionExecutionService permissionExecutionService;
    private final TransactionTemplate transactionTemplate;

    @EventListener(ApplicationReadyEvent.class)
    public void initialize() {
        var knowledgeBase =
                OrgContext.runIgnoring(
                                () ->
                                        knowledgeBaseRepository.findByStableId(
                                                PLATFORM_GUIDE_KNOWLEDGE_BASE_ID))
                        .orElse(null);
        if (knowledgeBase == null) {
            log.warn("平台向导知识库不存在，跳过内置品牌初始化");
            return;
        }
        var created =
                permissionExecutionService.runAsOwner(
                        knowledgeBase.getOwnerId(),
                        "bootstrap-aigc-brand-initialization",
                        () ->
                                OrgContext.runIfAbsent(
                                        knowledgeBase.getOrgId(),
                                        knowledgeBase.getWorkspaceId(),
                                        () -> register(knowledgeBase)));
        log.info("内置品牌初始化完成，bootstrapKey={}, created={}", BOOTSTRAP_KEY, created);
    }

    private boolean register(KnowledgeBase knowledgeBase) {
        if (versionRepository.existsByBootstrapKey(BOOTSTRAP_KEY)) {
            return false;
        }
        var ownerId = knowledgeBase.getOwnerId();
        var documents = new ArrayList<ResolvedDocument>();
        for (var document : DOCUMENTS) {
            var source =
                    documentSourceApi
                            .findBySourceKey(document.sourceKey(), ownerId)
                            .orElseGet(() -> registerDocument(document, ownerId));
            documents.add(new ResolvedDocument(source.documentVersionId(), document.role()));
        }
        return Boolean.TRUE.equals(
                transactionTemplate.execute(
                        status -> {
                            persist(knowledgeBase, documents);
                            return true;
                        }));
    }

    private void persist(KnowledgeBase knowledgeBase, List<ResolvedDocument> documents) {
        var profile = new AigcBrandProfile();
        profile.setOrgId(knowledgeBase.getOrgId());
        profile.setWorkspaceId(knowledgeBase.getWorkspaceId());
        profile.setOwnerId(knowledgeBase.getOwnerId());
        profile.setUserId(knowledgeBase.getOwnerId());
        profile.setName("华哥·OPC");
        profile.setKind(AigcBrandProfileKind.PERSONAL_IP.getCode());
        profile.setIndustry("AI 全栈定制开发");
        profile.setStatus("active");
        profileRepository.saveAndFlush(profile);

        var version = new AigcBrandProfileVersion();
        version.setOrgId(profile.getOrgId());
        version.setWorkspaceId(profile.getWorkspaceId());
        version.setOwnerId(profile.getOwnerId());
        version.setBrandProfileId(profile.getId());
        version.setVersionNo(1);
        version.setPositioning(
                "一人公司（OPC）AI 全栈工程师：AI 智能体、知识库、网页、小程序、APP、管理后台到嵌入式设备，"
                        + "从需求到上线一个人全程负责；基于自研 AAF 智能体框架交付，支持私有化部署与源码交付。");
        version.setAudience("想用 AI 提效降本的中小企业与业务团队；需要联网、语音、AI 能力的硬件厂商；需要技术伙伴的创业者与超级个体");
        version.setToneOfVoice("真诚务实，讲清原理与边界；多用可验证事实（全栈一人负责、生产级、私有化部署、源码交付），少用形容词与夸张表达");
        version.setVisualStyle("暗黑科技紫或深蓝科技光效为主，玻璃质感卡片，图标化信息，中文粗体大标题，留白清晰");
        version.setDisclaimer("具体方案与费用以 1v1 咨询确认的需求为准");
        version.setForbiddenItems(
                "不写价格与报价区间；不展示客户案例；不写联系方式；不承诺流量、成交或收益提升；" + "不使用最、第一、100%、保证等极限用语；不编造数据与资质");
        var rules = new LinkedHashMap<String, Object>();
        rules.put("bootstrapKey", BOOTSTRAP_KEY);
        rules.put("defaultCta", "私信预约 1v1 咨询");
        defaultStyleSnippetId(profile.getOrgId())
                .ifPresent(id -> rules.put("defaultStyleSnippetId", id));
        version.setRules(rules);
        version.setStatus(AigcBrandProfileVersionStatus.PUBLISHED.code());
        versionRepository.saveAndFlush(version);

        for (var index = 0; index < documents.size(); index++) {
            var document = documents.get(index);
            var reference = new AigcBrandProfileDocumentRef();
            reference.setBrandProfileVersionId(version.getId());
            reference.setDocumentVersionId(document.documentVersionId());
            reference.setRole(document.role());
            reference.setSortOrder(index);
            documentRefRepository.save(reference);
        }

        profile.setCurrentVersionId(version.getId());
        profileRepository.save(profile);
    }

    /** 默认视觉风格取同组织内置风格片段「暗黑科技紫」；该组织未初始化内置片段时不设置。 */
    private Optional<Long> defaultStyleSnippetId(Long orgId) {
        return snippetApi.findBuiltinId(orgId, DEFAULT_STYLE_BUILTIN_CODE);
    }

    /** 品牌资料只登记到归属者文档库，不导入知识库；按 classpath 来源键幂等。 */
    private DocumentSourceApi.SourceDocument registerDocument(
            BootstrapDocument document, Long ownerId) {
        var resource = new ClassPathResource(document.path());
        if (!resource.exists()) {
            throw new IllegalStateException("内置品牌资料不存在: " + document.path());
        }
        try {
            return documentSourceApi.register(
                    new DocumentSourceApi.SourceDocumentCommand(
                            null,
                            document.title(),
                            DOCUMENT_TYPE,
                            document.sourceKey(),
                            resource.getContentAsString(StandardCharsets.UTF_8),
                            ownerId));
        } catch (IOException failure) {
            throw new IllegalStateException("读取内置品牌资料失败: " + document.path(), failure);
        }
    }

    /** 内置品牌资料：classpath 路径、文档标题与在品牌中的角色。 */
    private record BootstrapDocument(String path, String title, String role) {

        String sourceKey() {
            return "classpath:" + path;
        }
    }

    private record ResolvedDocument(Long documentVersionId, String role) {}
}
