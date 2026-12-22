package com.xuejiai.aaf.module.sdoc.video;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;

import org.springframework.stereotype.Service;

import com.xuejiai.aaf.common.exception.BusinessException;
import com.xuejiai.aaf.common.exception.GlobalErrorCode;
import com.xuejiai.aaf.framework.security.OperatorContext;
import com.xuejiai.aaf.module.sdoc.doc.service.SdocDocQuery;
import com.xuejiai.aaf.module.sdoc.doc.service.SdocDocService;
import com.xuejiai.aaf.module.sdoc.doc.vo.SdocDocFilterInput;
import com.xuejiai.aaf.module.sdoc.doc.vo.SdocDocVO;
import com.xuejiai.aaf.module.sdoc.job.SdocJobRow;
import com.xuejiai.aaf.module.sdoc.job.SdocJobStore;

import lombok.RequiredArgsConstructor;

/**
 * 视频视图查询（AAF-148 #14801，GraphQL {@code sdocDocVideos}、{@code sdocDocSeries}）。
 *
 * <p>读取权限全部经 {@link SdocDocService}（本人可读的文档）；无权读取的系列文档不返回。
 *
 * <p>视频顺序：取本人对该文档成功的导出成片（至多 {@value #MAX_EXPORTS} 条，{@code current} 为成片版本号等于文档当前版本）， 顺序为：最新成片（主视频）→
 * 内容里的视频单元（按内容顺序）→ 其余旧成片。成片是任务所有者的平台文件，平台文件只能本人读取，所以只列本人的导出。
 *
 * <p>系列：容器取包含本文档的文档（{@link DocVideos#chooseContainer}：课程 → 文件夹 → 空间 → 第一个），条目为容器包含且本人可读的文档，按包含顺序，至多
 * {@value SdocDocQuery#MAX_PAGE_SIZE} 份；没有容器时条目只有本文档。
 */
@Service
@RequiredArgsConstructor
public class SdocVideoService {

    static final int MAX_EXPORTS = 10;

    static final String SOURCE_CONTENT = "content";
    static final String SOURCE_EXPORT = "export";

    private final SdocDocService docService;
    private final SdocJobStore jobStore;
    private final OperatorContext operatorContext;

    /** 文档的视频，按播放顺序。 */
    public List<SdocDocVideoVO> videos(String target) {
        var doc = readable(target);
        var result = new ArrayList<SdocDocVideoVO>();
        var exports = new ArrayList<SdocDocVideoVO>();
        operatorContext
                .currentOwnerId()
                .ifPresent(
                        ownerId ->
                                jobStore.listSucceededExports(ownerId, doc.docId(), MAX_EXPORTS)
                                        .forEach(
                                                job ->
                                                        exports.add(
                                                                exportVideo(
                                                                        job, doc.versionNo()))));
        // 最新成片为主视频排第一，旧成片排在内容视频之后，连播时先看最新内容
        if (!exports.isEmpty()) {
            result.add(exports.getFirst());
        }
        for (var video : DocVideos.contentVideos(snapshotOf(doc))) {
            result.add(
                    new SdocDocVideoVO(
                            SOURCE_CONTENT,
                            video.unitId(),
                            video.fileId(),
                            video.url(),
                            video.title(),
                            video.durationMs(),
                            null,
                            true,
                            null));
        }
        if (exports.size() > 1) {
            result.addAll(exports.subList(1, exports.size()));
        }
        return result;
    }

    /** 文档所在系列。 */
    public SdocDocSeriesVO series(String target) {
        var doc = readable(target);
        var container = DocVideos.chooseContainer(docService.parents(doc)).orElse(null);
        if (container == null) {
            return new SdocDocSeriesVO(null, entries(List.of(doc), doc.uid()));
        }
        var children =
                docService
                        .list(
                                new SdocDocFilterInput(null, null, null, container.uid(), null),
                                SdocDocQuery.MAX_PAGE_SIZE,
                                0)
                        .items();
        return new SdocDocSeriesVO(
                new SdocSeriesContainerVO(container.uid(), container.title(), container.typeName()),
                entries(children, doc.uid()));
    }

    // ---------------------------------------------------------------- 内部

    private SdocDocVO readable(String target) {
        return docService
                .find(target)
                .orElseThrow(() -> new BusinessException(GlobalErrorCode.NOT_FOUND, "文档不存在或无权读取"));
    }

    private Map<?, ?> snapshotOf(SdocDocVO doc) {
        return docService.snapshots(List.of(doc)).get(doc) instanceof Map<?, ?> map
                ? map
                : Map.of();
    }

    /** 标出有视频（本人有成片，或内容有视频单元）与本文档。 */
    private List<SdocSeriesItemVO> entries(List<SdocDocVO> docs, String selfUid) {
        var withVideo = new HashSet<String>();
        docService
                .snapshots(docs)
                .forEach(
                        (doc, snapshot) -> {
                            if (snapshot instanceof Map<?, ?> map
                                    && DocVideos.hasContentVideo(map)) {
                                withVideo.add(doc.uid());
                            }
                        });
        operatorContext
                .currentOwnerId()
                .ifPresent(
                        ownerId -> {
                            var exported =
                                    jobStore.docIdsWithSucceededExport(
                                            ownerId,
                                            docs.stream()
                                                    .map(SdocDocVO::docId)
                                                    .filter(Objects::nonNull)
                                                    .toList());
                            docs.stream()
                                    .filter(d -> exported.contains(d.docId()))
                                    .forEach(d -> withVideo.add(d.uid()));
                        });
        return DocVideos.seriesItems(docs, selfUid, withVideo).stream()
                .map(
                        entry ->
                                new SdocSeriesItemVO(
                                        entry.doc().uid(),
                                        entry.doc().title(),
                                        entry.doc().typeName(),
                                        entry.hasVideo(),
                                        entry.current()))
                .toList();
    }

    /** 导出任务结果 → 视频：{@code fileId, durationMs, versionNo, pages}。 */
    static SdocDocVideoVO exportVideo(SdocJobRow job, int headVersionNo) {
        var result = job.result() == null ? Map.<String, Object>of() : job.result();
        var fileId = String.valueOf(result.get("fileId"));
        var versionNo = result.get("versionNo") instanceof Number number ? number.intValue() : null;
        var duration =
                result.get("durationMs") instanceof Number number ? number.longValue() : null;
        return new SdocDocVideoVO(
                SOURCE_EXPORT,
                null,
                fileId,
                DocVideos.FILE_URL.formatted(fileId),
                versionNo == null ? "讲解视频" : "讲解视频（第 %d 版）".formatted(versionNo),
                duration,
                versionNo,
                versionNo != null && versionNo == headVersionNo,
                DocVideos.pagesOf(result.get("pages")).stream()
                        .map(page -> new SdocVideoPageVO(page.index(), page.startMs()))
                        .toList());
    }

    /**
     * 一个视频（GraphQL {@code SdocDocVideo}）。
     *
     * @param source {@code content}（内容里的视频单元）或 {@code export}（演示导出的成片）
     * @param unitId 视频单元 id；成片为空
     * @param fileId 平台文件 id；外部地址时为空
     * @param url 播放地址
     * @param title 标题
     * @param durationMs 时长；未知时为空
     * @param versionNo 成片对应的文档版本；内容视频为空
     * @param current 成片是否为当前版本导出；内容视频恒为 true
     * @param pages 成片每页起点；内容视频为空
     */
    public record SdocDocVideoVO(
            String source,
            String unitId,
            String fileId,
            String url,
            String title,
            Long durationMs,
            Integer versionNo,
            boolean current,
            List<SdocVideoPageVO> pages) {}

    /** 成片中一页的起点（GraphQL {@code SdocVideoPage}）。 */
    public record SdocVideoPageVO(int index, long startMs) {}

    /** 文档所在系列（GraphQL {@code SdocDocSeries}）；没有容器时 container 为空、items 只有本文档。 */
    public record SdocDocSeriesVO(SdocSeriesContainerVO container, List<SdocSeriesItemVO> items) {}

    /** 系列容器（GraphQL {@code SdocSeriesContainer}）。 */
    public record SdocSeriesContainerVO(String uid, String title, String typeName) {}

    /** 系列中的一份文档（GraphQL {@code SdocSeriesItem}）。 */
    public record SdocSeriesItemVO(
            String uid, String title, String typeName, boolean hasVideo, boolean current) {}
}
