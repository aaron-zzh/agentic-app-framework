package com.xuejiai.aaf.module.sdoc.media;

import java.util.List;

/**
 * 提交大纲、讲稿、配音或数字人任务（GraphQL {@code SdocMediaInput}，AAF-144）。
 *
 * @param kind OUTLINE / TRANSCRIPT / NARRATION / AVATAR
 * @param target 演示的 uid 或短码
 * @param pages 页序（从 0 起，按分页视图）；为空时全部页；OUTLINE 忽略
 * @param force 忽略哈希强制重做
 * @param voice 配音音色；为空时取课程设定，再无则用本页已有或默认音色
 * @param rate 配音语速 0.5～2.0；为空时取课程设定，再无则用本页已有或 1.0
 * @param digitalHumanId 数字人 id（为空时取课程设定中的讲解数字人；AVATAR 两者都没有时报错；TRANSCRIPT、OUTLINE 用其关联助理）
 * @param instruction 附加要求（TRANSCRIPT、OUTLINE，至多 500 字）
 * @param next 成功后依次自动提交的任务（NARRATION、AVATAR 之后可接 EXPORT，#14419）
 * @param autoApprove 一键生成（#14419）：大纲写为已确认、无风险且不超时的讲稿页自动通过；只用于 OUTLINE、TRANSCRIPT，串联不得含配音、数字人、导出
 * @param reviewedOnly 只处理审核通过的页（审核台「生成课程」，12-20 修订）：只用于 NARRATION、AVATAR，随串联传给后续数字人与导出；单页手动操作不带
 * @param idempotencyKey 幂等键
 */
public record SdocMediaInput(
        String kind,
        String target,
        List<Integer> pages,
        Boolean force,
        String voice,
        Double rate,
        String digitalHumanId,
        String instruction,
        List<String> next,
        Boolean autoApprove,
        Boolean reviewedOnly,
        String idempotencyKey) {}
