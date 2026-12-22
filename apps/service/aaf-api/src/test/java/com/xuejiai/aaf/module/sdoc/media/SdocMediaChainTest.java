package com.xuejiai.aaf.module.sdoc.media;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import com.xuejiai.aaf.common.exception.BusinessException;

/** 串联解析单元测试（AAF-144 #14419）：next 的第一项为下一步、其余向后传递；导出只能在最后；一键生成只串联到讲稿。 */
class SdocMediaChainTest {

    @Test
    @DisplayName("Given next 为 [AVATAR, EXPORT] When 解析下一步 Then 下一步为数字人且导出向后传递")
    void should_take_first_and_pass_rest() {
        // 调用
        var step = SdocMediaChain.nextStepOf(Map.of("next", List.of("AVATAR", "EXPORT")));

        // 断言
        assertThat(step.kind()).isEqualTo("AVATAR");
        assertThat(step.rest()).containsExactly("EXPORT");
    }

    @Test
    @DisplayName("Given next 只有 EXPORT When 解析下一步 Then 下一步为导出且没有后续")
    void should_parse_export_as_last_step() {
        // 调用
        var step = SdocMediaChain.nextStepOf(Map.of("next", List.of("EXPORT")));

        // 断言
        assertThat(step.kind()).isEqualTo("EXPORT");
        assertThat(step.rest()).isEmpty();
    }

    @Test
    @DisplayName("Given 没有 next 或为空 When 解析下一步 Then 为空")
    void should_return_null_when_no_next() {
        assertThat(SdocMediaChain.nextStepOf(Map.of())).isNull();
        assertThat(SdocMediaChain.nextStepOf(Map.of("next", List.of()))).isNull();
        assertThat(SdocMediaChain.nextStepOf(null)).isNull();
    }

    @Test
    @DisplayName("Given 后续任务含导出且在最后 When 校验 Then 按原顺序通过")
    void should_accept_export_at_end() {
        assertThat(SdocMediaService.nextOf(List.of("AVATAR", "EXPORT")))
                .containsExactly("AVATAR", "EXPORT");
    }

    @Test
    @DisplayName("Given 导出之后还有任务 When 校验 Then 拒绝")
    void should_reject_kind_after_export() {
        assertThatThrownBy(() -> SdocMediaService.nextOf(List.of("EXPORT", "AVATAR")))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("导出只能是最后");
    }

    @Test
    @DisplayName("Given 后续任务含导入 When 校验 Then 拒绝")
    void should_reject_import_kind() {
        assertThatThrownBy(() -> SdocMediaService.nextOf(List.of("IMPORT")))
                .isInstanceOf(BusinessException.class);
    }

    @Test
    @DisplayName("Given 一键生成串联大纲与讲稿 When 生成导入串联参数 Then 带 next 与 autoApprove")
    void should_carry_auto_approve_in_chain_options() {
        // 调用
        var options = SdocMediaService.chainOptions(List.of("OUTLINE", "TRANSCRIPT"), true, "k1");

        // 断言
        assertThat(options)
                .containsEntry("next", List.of("OUTLINE", "TRANSCRIPT"))
                .containsEntry("autoApprove", true)
                .containsEntry("idempotencyKey", "k1");
    }

    @Test
    @DisplayName("Given 逐步审核只串联大纲 When 生成导入串联参数 Then 不带 autoApprove")
    void should_omit_auto_approve_when_step_by_step() {
        assertThat(SdocMediaService.chainOptions(List.of("OUTLINE"), null, "k1"))
                .containsEntry("next", List.of("OUTLINE"))
                .doesNotContainKey("autoApprove");
    }

    @Test
    @DisplayName("Given 一键生成却串联配音 When 生成导入串联参数 Then 拒绝（扣费前须确认）")
    void should_reject_auto_approve_with_paid_kind() {
        assertThatThrownBy(
                        () ->
                                SdocMediaService.chainOptions(
                                        List.of("OUTLINE", "TRANSCRIPT", "NARRATION"), true, "k1"))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("一键生成只串联到讲稿");
    }
}
