package com.xuejiai.aaf.module.ai.aigc.project.vo;

import java.util.Map;

public record AigcProjectObjectVO(
        Long id,
        Integer version,
        Long projectId,
        String objectType,
        String stableKey,
        String blueprintTemplateKey,
        Integer instanceNo,
        String contractRole,
        String semanticRole,
        String outputContract,
        String defaultActionKey,
        Long parentId,
        Integer sortOrder,
        String title,
        String status,
        String source,
        String schemaVersion,
        String entityResource,
        Long entityId,
        Long adoptedVersionId,
        String summary,
        Map<String, Object> payload,
        /** 蓝图对象模板预留的默认生成指令（JSON，{@code instruction} 为指令正文），供生成入口预填。 */
        String userInstructionJson) {}
