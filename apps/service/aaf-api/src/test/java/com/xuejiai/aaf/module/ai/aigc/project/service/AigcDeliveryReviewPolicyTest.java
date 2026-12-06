package com.xuejiai.aaf.module.ai.aigc.project.service;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import java.util.Map;

import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import com.xuejiai.aaf.module.ai.aigc.configuration.api.AigcBlueprintProcessPolicy;
import com.xuejiai.aaf.module.ai.aigc.configuration.api.AigcDeliverableSetSpec;
import com.xuejiai.aaf.module.ai.aigc.configuration.api.AigcProjectInitializationSpec;
import com.xuejiai.aaf.module.ai.aigc.project.api.AigcBlueprintSourceType;
import com.xuejiai.aaf.module.ai.aigc.project.api.AigcProjectBlueprintSnapshotPayload;
import com.xuejiai.aaf.module.ai.aigc.project.api.AigcProjectSpecification;

class AigcDeliveryReviewPolicyTest {

    @ParameterizedTest(name = "reviewRequired={0}, reviewMode={1} → {2}")
    @org.junit.jupiter.api.DisplayName("Given 项目级审核开关与清单审核模式 When 判定 Then 仅两者都要求审核时需要审核")
    @CsvSource({"true,PROJECT,true", "true,NONE,false", "false,NONE,false", "false,PROJECT,false"})
    void should_require_review_only_when_both_policies_require(
            boolean reviewRequired, String reviewMode, boolean expected) {
        // 准备参数
        var snapshot = snapshot(reviewRequired, reviewMode);

        // 调用 + 断言
        assertThat(AigcDeliveryReviewPolicy.reviewRequired(snapshot, "package"))
                .isEqualTo(expected);
    }

    private AigcProjectBlueprintSnapshotPayload snapshot(
            boolean reviewRequired, String reviewMode) {
        return new AigcProjectBlueprintSnapshotPayload(
                AigcBlueprintSourceType.CATALOG,
                "blueprint:1@1.0.0",
                new AigcProjectSpecification(
                        "content",
                        "1.0.0",
                        "standard",
                        List.of(),
                        List.of(),
                        null,
                        null,
                        null,
                        List.of(),
                        List.of(),
                        List.of(),
                        List.of(),
                        null,
                        List.of(),
                        Map.of(),
                        null,
                        null,
                        List.of()),
                AigcProjectInitializationSpec.empty(),
                List.of(),
                List.of(),
                List.of(),
                List.of(),
                List.of(),
                List.of(
                        new AigcDeliverableSetSpec(
                                "package",
                                List.of(),
                                List.of(),
                                "OPTIONAL",
                                "ALL_REQUIRED",
                                reviewMode,
                                "OPTIONAL")),
                new AigcBlueprintProcessPolicy(reviewRequired, "OPTIONAL", List.of(), List.of()),
                2);
    }
}
