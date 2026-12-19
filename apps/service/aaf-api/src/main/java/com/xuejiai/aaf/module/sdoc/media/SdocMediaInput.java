package com.xuejiai.aaf.module.sdoc.media;

import java.util.List;

/**
 * 提交讲稿、配音或数字人任务（GraphQL {@code SdocMediaInput}，AAF-144）。
 *
 * @param kind TRANSCRIPT / NARRATION / AVATAR
 * @param target 演示的 uid 或短码
 * @param pages 页序（从 0 起，按分页视图）；为空时全部页
 * @param force 忽略哈希强制重做
 * @param voice 配音音色；为空时用默认音色
 * @param rate 配音语速 0.5～2.0；为空时 1.0
 * @param digitalHumanId 数字人 id（AVATAR 必填；TRANSCRIPT 用其关联助理写讲稿）
 * @param instruction 讲稿附加要求（TRANSCRIPT，至多 500 字）
 * @param next 成功后依次自动提交的任务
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
        String idempotencyKey) {}
