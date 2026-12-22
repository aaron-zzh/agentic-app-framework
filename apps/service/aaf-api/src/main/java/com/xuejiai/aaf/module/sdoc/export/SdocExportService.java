package com.xuejiai.aaf.module.sdoc.export;

import java.util.LinkedHashMap;
import java.util.Map;

import org.springframework.stereotype.Service;

import com.xuejiai.aaf.common.exception.BusinessException;
import com.xuejiai.aaf.common.exception.GlobalErrorCode;
import com.xuejiai.aaf.common.util.JsonUtils;
import com.xuejiai.aaf.framework.engine.document.DocHeadRow;
import com.xuejiai.aaf.framework.engine.document.DocStore;
import com.xuejiai.aaf.framework.security.OperatorContext;
import com.xuejiai.aaf.module.sdoc.doc.service.SdocDocService;
import com.xuejiai.aaf.module.sdoc.job.SdocJobKind;
import com.xuejiai.aaf.module.sdoc.job.SdocJobRow;
import com.xuejiai.aaf.module.sdoc.job.SdocJobService;
import com.xuejiai.aaf.module.sdoc.media.ChainedExport;
import com.xuejiai.aaf.module.sdoc.media.FfmpegCli;
import com.xuejiai.aaf.module.sdoc.media.PresentationPages;
import com.xuejiai.aaf.module.sdoc.media.SdocMediaService;

import lombok.RequiredArgsConstructor;

/**
 * 提交导出讲解视频任务（AAF-144 #14407）：校验后写入 {@code sdoc_job}（种类 {@link SdocJobKind#EXPORT}）并入队，由 {@link
 * ExportRunner} 异步执行。
 *
 * <p>校验：目标本人可读（内置示例也可）、未进垃圾箱、类型为演示且至少一页；分辨率为 1080p / 720p；服务器能运行 ffmpeg（检测不到即「服务器未安装 ffmpeg」）。
 *
 * <p>任务输入：{@code {target, targetTitle, burnSubtitles, avatar, resolution}}。
 */
@Service
@RequiredArgsConstructor
public class SdocExportService implements ChainedExport {

    private static final String NOT_FOUND = "演示不存在或无权读取";

    private final SdocDocService docService;
    private final DocStore docStore;
    private final SdocJobService jobService;
    private final OperatorContext operatorContext;
    private final FfmpegCli ffmpeg;

    /** 校验并提交；同一幂等键重复提交返回同一任务。 */
    public SdocJobRow submit(SdocExportInput input) {
        if (input == null) {
            throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "缺少导出参数");
        }
        operatorContext
                .currentOwnerId()
                .orElseThrow(() -> new BusinessException(GlobalErrorCode.UNAUTHORIZED, "未登录"));
        var resolution =
                input.resolution() == null || input.resolution().isBlank()
                        ? ExportGeometry.RESOLUTION_1080P
                        : input.resolution().trim();
        ExportGeometry.shortSideOf(resolution);
        var head = readablePresentation(input.target());
        ffmpeg.requireAvailable();

        var job = new LinkedHashMap<String, Object>();
        job.put("target", head.uid().toString());
        job.put("targetTitle", head.title());
        job.put("burnSubtitles", !Boolean.FALSE.equals(input.burnSubtitles()));
        job.put("avatar", !Boolean.FALSE.equals(input.avatar()));
        job.put("resolution", resolution);
        job.values().removeIf(value -> value == null);
        return jobService.submit(SdocJobKind.EXPORT, head.id(), job, input.idempotencyKey());
    }

    /** 串联末尾的导出（#14419）：烧录字幕、1080p 取默认值，叠加数字人取课程设定的 avatarEnabled（12-20）。 */
    @Override
    public SdocJobRow submitDefault(String target, boolean avatar, String idempotencyKey) {
        return submit(new SdocExportInput(target, null, avatar, null, idempotencyKey));
    }

    /** 目标演示：本人可读、未进垃圾箱、类型为演示、至少一页。 */
    @SuppressWarnings("unchecked")
    private DocHeadRow readablePresentation(String ref) {
        if (ref == null || ref.isBlank()) {
            throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "缺少目标演示");
        }
        var doc =
                docService
                        .find(ref.trim())
                        .orElseThrow(
                                () -> new BusinessException(GlobalErrorCode.NOT_FOUND, NOT_FOUND));
        var head =
                docStore.findHead(doc.uid())
                        .orElseThrow(
                                () -> new BusinessException(GlobalErrorCode.NOT_FOUND, NOT_FOUND));
        if (!"ACTIVE".equals(head.status())) {
            throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "垃圾箱中的文档不能导出，请先恢复");
        }
        var type =
                head.typeUid() == null ? null : docService.typeByUid(head.typeUid()).orElse(null);
        if (!SdocMediaService.isPresentation(type)) {
            throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "只有演示可以导出讲解视频");
        }
        var snapshot =
                docStore.findSnapshotJson(head.id())
                        .map(json -> (Map<String, Object>) JsonUtils.parseObject(json, Map.class))
                        .orElse(Map.of());
        if (PresentationPages.read(snapshot).isEmpty()) {
            throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "演示还没有页");
        }
        return head;
    }
}
