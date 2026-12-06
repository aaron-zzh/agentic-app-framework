package com.xuejiai.aaf.module.ai.aigc.project.service;

import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.List;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import com.xuejiai.aaf.common.exception.BusinessException;
import com.xuejiai.aaf.module.ai.aigc.configuration.api.AigcBlueprintActionSpec;
import com.xuejiai.aaf.module.ai.aigc.configuration.api.AigcBlueprintProcessPolicy;
import com.xuejiai.aaf.module.ai.aigc.configuration.api.AigcDeliverableSetSpec;
import com.xuejiai.aaf.module.ai.aigc.configuration.api.AigcExecutionBindingVersionRef;
import com.xuejiai.aaf.module.ai.aigc.configuration.api.AigcProjectInitializationSpec;
import com.xuejiai.aaf.module.ai.aigc.configuration.api.AigcResolvedObjectSpec;
import com.xuejiai.aaf.module.ai.aigc.project.api.AigcBlueprintSourceType;
import com.xuejiai.aaf.module.ai.aigc.project.api.AigcProjectBlueprintSnapshotPayload;
import com.xuejiai.aaf.module.ai.aigc.project.api.AigcProjectSpecification;

class BlueprintSnapshotValidatorTest {

    private final BlueprintSnapshotValidator validator = new BlueprintSnapshotValidator();

    @ParameterizedTest
    @DisplayName("Given 门键属于词汇 When 校验快照 Then 通过")
    @ValueSource(
            strings = {
                "image.generate",
                "page.adopt",
                "page.publish",
                "project.archive",
                "project.complete"
            })
    void should_accept_gate_key_in_vocabulary(String gateKey) {
        // 调用 + 断言
        assertThatCode(() -> validator.validate(snapshot(List.of(), List.of(gateKey))))
                .doesNotThrowAnyException();
    }

    @ParameterizedTest
    @DisplayName("Given 门键引用未知槽位或不属于词汇 When 校验快照 Then 拒绝")
    @ValueSource(strings = {"concept.adopt", "page.review", "copy.generate", "project.delete"})
    void should_reject_gate_key_outside_vocabulary(String gateKey) {
        // 调用 + 断言
        assertThatThrownBy(() -> validator.validate(snapshot(List.of(), List.of(gateKey))))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("confirmationGateKeys");
    }

    @Test
    @DisplayName("Given autoActionKeys 引用槽位门键 When 校验快照 Then 拒绝非动作键")
    void should_reject_auto_action_key_that_is_not_action() {
        // 调用 + 断言
        assertThatThrownBy(() -> validator.validate(snapshot(List.of("page.adopt"), List.of())))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("autoActionKeys");
    }

    @Test
    @DisplayName("Given reviewRequired=false 但清单要求 PROJECT 审核 When 校验快照 Then 拒绝")
    void should_reject_project_review_mode_when_review_not_required() {
        // 调用 + 断言
        assertThatThrownBy(() -> validator.validate(snapshotWithSet(false, "PROJECT")))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("reviewRequired=false");
    }

    @ParameterizedTest
    @DisplayName("Given 审核开关与清单审核模式一致 When 校验快照 Then 通过")
    @org.junit.jupiter.params.provider.CsvSource({"true,PROJECT", "true,NONE", "false,NONE"})
    void should_accept_consistent_review_policy(boolean reviewRequired, String reviewMode) {
        // 调用 + 断言
        assertThatCode(() -> validator.validate(snapshotWithSet(reviewRequired, reviewMode)))
                .doesNotThrowAnyException();
    }

    @Test
    @DisplayName("Given 非法 reviewMode When 校验快照 Then 拒绝")
    void should_reject_unknown_review_mode() {
        // 调用 + 断言
        assertThatThrownBy(() -> validator.validate(snapshotWithSet(true, "MANUAL")))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("reviewMode");
    }

    private AigcProjectBlueprintSnapshotPayload snapshot(
            List<String> autoActionKeys, List<String> confirmationGateKeys) {
        return snapshot(autoActionKeys, confirmationGateKeys, true, null);
    }

    private AigcProjectBlueprintSnapshotPayload snapshotWithSet(
            boolean reviewRequired, String reviewMode) {
        return snapshot(List.of(), List.of(), reviewRequired, reviewMode);
    }

    /** reviewMode 非空时追加一个 COMPOSITE_MANIFEST 交付包根及其 DeliverableSet。 */
    private AigcProjectBlueprintSnapshotPayload snapshot(
            List<String> autoActionKeys,
            List<String> confirmationGateKeys,
            boolean reviewRequired,
            String reviewMode) {
        var object =
                new AigcResolvedObjectSpec(
                        "page.01",
                        "page",
                        1,
                        "image_deliverable",
                        "宣传页 01",
                        null,
                        10,
                        "REQUIRED",
                        "DELIVERABLE",
                        "MEDIA_VERSION",
                        "MANUAL",
                        "image.generate",
                        null,
                        "{}",
                        null);
        var objects = new java.util.ArrayList<>(List.of(object));
        var outputContracts =
                new java.util.ArrayList<>(
                        List.of(
                                new AigcProjectBlueprintSnapshotPayload.OutputContractSpec(
                                        "page.01", "MEDIA_VERSION")));
        var deliverableSets = new java.util.ArrayList<AigcDeliverableSetSpec>();
        if (reviewMode != null) {
            objects.add(
                    new AigcResolvedObjectSpec(
                            "package",
                            "package",
                            1,
                            "deliverable_set",
                            "交付包",
                            null,
                            5,
                            "REQUIRED",
                            "DELIVERABLE",
                            "COMPOSITE_MANIFEST",
                            "MANUAL",
                            null,
                            null,
                            "{}",
                            null));
            outputContracts.add(
                    new AigcProjectBlueprintSnapshotPayload.OutputContractSpec(
                            "package", "COMPOSITE_MANIFEST"));
            deliverableSets.add(
                    new AigcDeliverableSetSpec(
                            "package",
                            List.of(),
                            List.of(),
                            "OPTIONAL",
                            "ALL_REQUIRED",
                            reviewMode,
                            "OPTIONAL"));
        }
        var action =
                new AigcBlueprintActionSpec(
                        "image.generate", "page", List.of(), List.of(), "OPTIONAL", true, null);
        return new AigcProjectBlueprintSnapshotPayload(
                AigcBlueprintSourceType.CATALOG,
                "blueprint:1@1.0.0",
                new AigcProjectSpecification(
                        "service_promo",
                        "1.0.0",
                        "standard",
                        List.of(),
                        List.of(new AigcExecutionBindingVersionRef("image.generate", 1L)),
                        null,
                        null,
                        null,
                        List.of(),
                        List.of(),
                        List.of(),
                        List.of(),
                        null,
                        List.of(),
                        null,
                        null,
                        null,
                        List.of()),
                AigcProjectInitializationSpec.empty(),
                List.of(),
                objects,
                List.of(),
                outputContracts,
                List.of(action),
                deliverableSets,
                new AigcBlueprintProcessPolicy(
                        reviewRequired, "OPTIONAL", autoActionKeys, confirmationGateKeys),
                2);
    }
}
