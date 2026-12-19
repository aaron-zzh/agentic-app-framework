package com.xuejiai.aaf.module.sdoc.export;

/**
 * 提交导出讲解视频（GraphQL {@code SdocExportInput}，AAF-144 #14407）。
 *
 * @param target 演示的 uid 或短码；本人可读即可
 * @param burnSubtitles 烧录字幕；为空时 true，为 false 时另输出 .srt
 * @param avatar 叠加数字人；为空时 true
 * @param resolution 1080p（默认）/ 720p
 * @param idempotencyKey 幂等键
 */
public record SdocExportInput(
        String target,
        Boolean burnSubtitles,
        Boolean avatar,
        String resolution,
        String idempotencyKey) {}
