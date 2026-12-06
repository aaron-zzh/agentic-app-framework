package com.xuejiai.aaf.module.ai.aigc.project.api;

/** 可交付的当前清单：需审核时对应已批准 Review，免审时 {@code reviewObjectId} 为 null。 */
public record AigcDeliverableManifestView(
        Long projectId,
        Long deliverableSetObjectId,
        Long manifestObjectVersionId,
        Long reviewObjectId,
        String evidenceHash) {}
