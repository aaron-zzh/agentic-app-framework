package com.xuejiai.aaf.module.sdoc.export;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.List;
import java.util.Map;
import java.util.Set;

import javax.imageio.ImageIO;

import org.springframework.stereotype.Component;

import com.xuejiai.aaf.common.exception.BusinessException;
import com.xuejiai.aaf.module.sdoc.export.ExportGeometry.Size;
import com.xuejiai.aaf.module.sdoc.media.PresentationPages;
import com.xuejiai.aaf.module.system.file.api.FileStoragePort;
import com.xuejiai.aaf.module.system.file.api.StoredFile;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;

/**
 * 演示页面图与素材读取（AAF-144）：导出视频逐页合成与讲稿生成的页面图共用。
 *
 * <p>素材只认平台文件，且上传者须在允许集合内（任务所有者或文档所有者），不满足即视为不可读。
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class SlideImages {

    /** 单个素材上限，超过不参与渲染。 */
    static final long MAX_ASSET_BYTES = 100L * 1024 * 1024;

    private final FileStoragePort fileStorage;

    /**
     * 打开一份演示的页面图渲染器，用完须关闭（释放缓存的 PDF）。
     *
     * @param snapshot 演示文档快照
     * @param allowedUploaders 素材允许的上传者
     * @param longSide 输出图长边像素
     */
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
                        fileId -> assetBytes(fileId, allowedUploaders));
        return new Pages(renderer, ExportRunner.pagesOf(paged.get("pages")));
    }

    /** 平台文件：上传者须在允许集合内；不满足或不存在时为空。 */
    StoredFile allowedFile(String fileId, Set<Long> allowedUploaders) {
        try {
            var stored = fileStorage.get(Long.valueOf(fileId));
            if (stored == null
                    || stored.uploaderId() == null
                    || !allowedUploaders.contains(stored.uploaderId())) {
                log.warn("跳过不属于文档或任务所有者的文件 fileId={}", fileId);
                return null;
            }
            return stored;
        } catch (NumberFormatException | BusinessException unavailable) {
            return null;
        }
    }

    /** 素材字节（供页面渲染）；超过上限或不可读时为空。 */
    byte[] assetBytes(String fileId, Set<Long> allowedUploaders) {
        var stored = allowedFile(fileId, allowedUploaders);
        if (stored == null || stored.size() > MAX_ASSET_BYTES) {
            return null;
        }
        try (var in = fileStorage.openByKey(stored.key())) {
            return in.readAllBytes();
        } catch (IOException | RuntimeException unreadable) {
            log.warn("读取素材失败 fileId={}: {}", fileId, unreadable.getMessage());
            return null;
        }
    }

    /** 一份演示的页面图。 */
    public static final class Pages implements AutoCloseable {

        private final SlideRenderer renderer;
        private final List<Map<String, Object>> rawPages;

        private Pages(SlideRenderer renderer, List<Map<String, Object>> rawPages) {
            this.renderer = renderer;
            this.rawPages = rawPages;
        }

        /**
         * 画一页为 PNG。
         *
         * @param index 页序（从 0）
         * @param skipped 跳过的元素说明（追加）
         */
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
