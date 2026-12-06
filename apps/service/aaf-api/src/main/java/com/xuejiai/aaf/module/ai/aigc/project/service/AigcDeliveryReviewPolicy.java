package com.xuejiai.aaf.module.ai.aigc.project.service;

import com.xuejiai.aaf.module.ai.aigc.project.api.AigcProjectBlueprintSnapshotPayload;

/** 交付审核策略的唯一判定点：读项目冻结快照，不读当前蓝图。 */
final class AigcDeliveryReviewPolicy {

    private AigcDeliveryReviewPolicy() {}

    /**
     * 冻结快照中该 DeliverableSet 是否需要审核。
     *
     * <p>需要审核 ⇔ {@code processPolicy.reviewRequired} 为 true 且该清单 {@code reviewMode} 为 {@code
     * PROJECT}；快照中找不到该清单时按项目级策略判定。
     */
    static boolean reviewRequired(
            AigcProjectBlueprintSnapshotPayload snapshot, String setTemplateKey) {
        if (!snapshot.processPolicy().reviewRequired()) {
            return false;
        }
        return snapshot.deliverableSets().stream()
                .filter(set -> set.setTemplateKey().equals(setTemplateKey))
                .findFirst()
                .map(set -> "PROJECT".equals(set.reviewMode()))
                .orElse(true);
    }
}
