package com.xuejiai.aaf.module.sdoc.media;

import com.xuejiai.aaf.module.sdoc.job.SdocJobRow;

/**
 * 串联末尾的导出（AAF-144 #14419）：「生成课程」配音 → 数字人之后自动导出视频。实现在 export 包（{@code
 * export.SdocExportService}）；接口放在 media 包，media 不依赖 export，依赖方向为 export → media（同 {@link
 * SlidePageImages}）。
 */
public interface ChainedExport {

    /**
     * 以导出默认选项（烧录字幕、1080p）提交导出任务；校验同手动导出，不通过时抛业务异常。
     *
     * @param target 演示的 uid
     * @param avatar 是否叠加数字人：取课程设定的 {@code avatarEnabled}（默认关闭，12-20）
     * @param idempotencyKey 串联生成的幂等键
     */
    SdocJobRow submitDefault(String target, boolean avatar, String idempotencyKey);
}
