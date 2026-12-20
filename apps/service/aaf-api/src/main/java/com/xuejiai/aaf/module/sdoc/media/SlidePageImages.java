package com.xuejiai.aaf.module.sdoc.media;

import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * 演示页面图（AAF-144）：讲稿生成把每页画成 PNG 发给助理。实现在 export 包（与导出视频共用同一渲染器，见 export.SlideImages）； 接口放在 media
 * 包，media 不依赖 export，依赖方向为 export → media。
 */
public interface SlidePageImages {

    /**
     * 打开一份演示的页面图渲染器，用完须关闭（释放缓存的 PDF）。
     *
     * @param snapshot 演示文档快照
     * @param allowedUploaders 素材允许的上传者
     * @param longSide 输出图长边像素
     */
    Pages open(Map<String, Object> snapshot, Set<Long> allowedUploaders, int longSide);

    /** 一份演示的页面图。 */
    interface Pages extends AutoCloseable {

        /**
         * 画一页为 PNG。
         *
         * @param index 页序（从 0）
         * @param skipped 跳过的元素说明（追加）
         */
        byte[] png(int index, List<String> skipped);

        @Override
        void close();
    }
}
