package com.xuejiai.aaf.module.sdoc.export;

import java.util.List;

/**
 * 合成描述（AAF-144 #14413）：按顺序排好的片段，交给 {@link CompositionRenderer} 渲染成片。
 *
 * <p>文档按类型展开成合成描述：演示由 {@link ExportRunner}
 * 每页展开一段；课程、视频初剪（AAF-145）以后各加一个展开步骤，渲染、缓存与拼接共用。所有文件名都是任务临时目录中的相对名。
 *
 * @param segments 片段，按播放顺序
 */
record Composition(List<Segment> segments) {

    /**
     * 一段。
     *
     * @param label 步骤说明，如「第 3 页」，用于进度、失败说明与日志
     * @param visual 画面：背景、数字人、字幕与时长（{@code target} 为本段输出文件名）
     * @param audio 本段配音文件名；为空时静音。音轨不进片段缓存，拼接时整片编码一次
     */
    record Segment(String label, FfmpegCommands.PageSpec visual, String audio) {}
}
