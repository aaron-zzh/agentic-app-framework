package com.xuejiai.aaf.module.ai.aigc.brand.service;

import java.util.ArrayList;
import java.util.List;
import java.util.Objects;

import org.springframework.stereotype.Service;

import com.xuejiai.aaf.common.exception.BusinessException;
import com.xuejiai.aaf.common.exception.GlobalErrorCode;
import com.xuejiai.aaf.framework.intelligent.assistant.model.AssistantDefinition;
import com.xuejiai.aaf.framework.intelligent.assistant.port.AssistantDefinitionPort;
import com.xuejiai.aaf.framework.intelligent.shared.id.StableId.TenantId;
import com.xuejiai.aaf.framework.intelligent.shared.id.StableId.UserId;
import com.xuejiai.aaf.framework.org.OrgContext;
import com.xuejiai.aaf.framework.security.OperatorContext;
import com.xuejiai.aaf.module.ai.assistant.port.ProgrammaticAssistantTaskPort;
import com.xuejiai.aaf.module.ai.assistant.port.ProgrammaticAssistantTaskPort.Fact;
import com.xuejiai.aaf.module.ai.assistant.port.ProgrammaticAssistantTaskPort.Objective;
import com.xuejiai.aaf.module.ai.assistant.port.ProgrammaticAssistantTaskPort.Purpose;
import com.xuejiai.aaf.module.document.api.DocumentVersionApi;

import lombok.RequiredArgsConstructor;

/**
 * 根据用户选定的产品服务文档，由当前用户的默认助理起草品牌资料字段。
 *
 * <p>文档正文由服务端按用户访问权读取后作为冻结事实交给 canonical Task，助理只返回 JSON，不写品牌资料； 结果由前端填入草稿版本表单，用户确认后再创建版本。
 */
@Service
@RequiredArgsConstructor
public class AigcBrandProfileDraftingService {

    private static final int MAX_DOCUMENTS = 10;
    private static final int DOCUMENT_TEXT_LIMIT = 12_000;

    private final AigcBrandProfileService profileService;
    private final DocumentVersionApi documentVersionApi;
    private final ProgrammaticAssistantTaskPort assistantTasks;
    private final AssistantDefinitionPort assistantDefinitions;
    private final OperatorContext operatorContext;

    /** 提交起草任务并返回 canonical Task ID；同一 requestId 重放返回同一 Task。 */
    public String start(Long profileId, List<Long> documentVersionIds, String requestId) {
        if (documentVersionIds == null || documentVersionIds.isEmpty()) {
            throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "请先选择产品服务资料文档");
        }
        if (documentVersionIds.size() > MAX_DOCUMENTS) {
            throw new BusinessException(
                    GlobalErrorCode.BAD_REQUEST, "一次最多根据 " + MAX_DOCUMENTS + " 份文档起草");
        }
        if (requestId == null || requestId.isBlank() || requestId.length() > 64) {
            throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "requestId 不能为空且不超过 64 个字符");
        }
        var profile = profileService.getById(profileId);
        var orgId = OrgContext.getCurrentOrgId();
        var ownerId = operatorContext.currentOwnerId().orElse(null);
        if (orgId == null || ownerId == null) {
            throw new BusinessException(GlobalErrorCode.UNAUTHORIZED, "请求缺少组织或用户上下文");
        }
        var documents =
                documentVersionApi.requireAccessible(
                        documentVersionIds, ownerId, orgId, OrgContext.getCurrentWorkspaceId());
        var facts = new ArrayList<Fact>();
        facts.add(
                new Fact(
                        "aigc.brand.drafting.profile",
                        String.valueOf(profile.version()),
                        "品牌身份",
                        "名称：%s\n类型：%s\n行业：%s"
                                .formatted(
                                        profile.name(),
                                        profile.kind(),
                                        Objects.requireNonNullElse(profile.industry(), "未填写"))));
        for (var document : documents) {
            facts.add(
                    new Fact(
                            "aigc.brand.drafting.document",
                            String.valueOf(document.id()),
                            document.title(),
                            truncate(document.content())));
        }
        var definition =
                assistantDefinitions
                        .findDefaultForUser(
                                new TenantId(orgId.toString()), new UserId(ownerId.toString()))
                        .orElseThrow(
                                () ->
                                        new BusinessException(
                                                GlobalErrorCode.NOT_FOUND, "当前用户没有可用的默认助理"));
        if (definition.lifecycle() != AssistantDefinition.Lifecycle.PUBLISHED) {
            throw new BusinessException(409, "当前用户的默认助理不可执行");
        }
        var receipt =
                assistantTasks.submitTask(
                        new ProgrammaticAssistantTaskPort.Request(
                                definition.assistantId().value(),
                                "brand-drafting:" + profileId,
                                "brand-drafting|" + profileId + "|" + requestId.trim(),
                                Purpose.BRAND_PROFILE_DRAFTING,
                                null,
                                new Objective(
                                        "根据所选产品服务资料起草品牌「%s」的资料字段，只返回 JSON。"
                                                .formatted(profile.name()),
                                        null,
                                        null,
                                        Purpose.BRAND_PROFILE_DRAFTING.roleKey(),
                                        Purpose.BRAND_PROFILE_DRAFTING.skillKey(),
                                        facts)));
        return receipt.taskId();
    }

    private static String truncate(String content) {
        var text = content == null || content.isBlank() ? "（空文档）" : content;
        if (text.codePointCount(0, text.length()) <= DOCUMENT_TEXT_LIMIT) {
            return text;
        }
        return text.substring(0, text.offsetByCodePoints(0, DOCUMENT_TEXT_LIMIT)) + "\n（已截断）";
    }
}
