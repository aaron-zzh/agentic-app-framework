package com.xuejiai.aaf.module.sdoc.export;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.List;
import java.util.Map;
import java.util.Set;

import javax.imageio.ImageIO;

import org.springframework.stereotype.Component;

import com.xuejiai.aaf.module.sdoc.export.ExportGeometry.Size;
import com.xuejiai.aaf.module.sdoc.media.PresentationPages;
import com.xuejiai.aaf.module.sdoc.media.SdocAssets;
import com.xuejiai.aaf.module.sdoc.media.SlidePageImages;

import lombok.RequiredArgsConstructor;

/**
 * 演示页面图与素材读取（AAF-144）：导出视频逐页合成与讲稿生成的页面图共用；实现 media 包的 {@link SlidePageImages}，讲稿生成经接口调用。
 *
 * <p>素材经 {@link SdocAssets} 读取：平台文件须由任务或文档所有者上传，外部地址与静态资源只读白名单域名。
 */
@Component
@RequiredArgsConstructor
public class SlideImages implements SlidePageImages {

    private final SdocAssets assets;

    @Override
    public Pages open(Map<String, Object> snapshot, Set<Long> allowedUploaders, int longSide) {
        var paged = ExportRunner.mapOf(ExportRunner.mapOf(snapshot.get("layouts")).get("paged"));
        var design = ExportGeometry.designOf(paged.get("design"));
        var shortSide =
                (int)
                        Math.round(
                                (double) longSide
                                        * Math.min(design.width(), design.height())
                                        / Math.max(design.width(), design.height()));
        Size output = ExportGeometry.outputSize(design, shortSide);
        var renderer =
                new SlideRenderer(
                        PresentationPages.unitsOf(snapshot),
                        design,
                        output,
                        asset -> assets.read(asset, allowedUploaders));
        return new Pages(renderer, ExportRunner.pagesOf(paged.get("pages")));
    }

    /** 一份演示的页面图。 */
    public static final class Pages implements SlidePageImages.Pages {

        private final SlideRenderer renderer;
        private final List<Map<String, Object>> rawPages;

        private Pages(SlideRenderer renderer, List<Map<String, Object>> rawPages) {
            this.renderer = renderer;
            this.rawPages = rawPages;
        }

        @Override
        public byte[] png(int index, List<String> skipped) {
            var raw = index < rawPages.size() ? rawPages.get(index) : Map.<String, Object>of();
            var image = renderer.render(raw, skipped);
            var out = new ByteArrayOutputStream();
            try {
                ImageIO.write(image, "png", out);
            } catch (IOException failure) {
                throw new IllegalStateException("页面图编码失败", failure);
            }
            return out.toByteArray();
        }

        @Override
        public void close() {
            renderer.close();
        }
    }
}
