package com.xuejiai.aaf.module.sdoc.media;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.function.UnaryOperator;

import org.springframework.stereotype.Component;

import com.xuejiai.aaf.common.exception.BusinessException;
import com.xuejiai.aaf.common.exception.GlobalErrorCode;
import com.xuejiai.aaf.common.util.JsonUtils;
import com.xuejiai.aaf.framework.engine.document.DocStore;
import com.xuejiai.aaf.module.sdoc.doc.service.SdocDocWriteService;
import com.xuejiai.aaf.module.sdoc.doc.service.SdocDocWriteService.ImportDraft;
import com.xuejiai.aaf.module.sdoc.job.SdocJobContext;

import lombok.RequiredArgsConstructor;

/**
 * 讲稿、配音、数字人执行器共用的写入（#14401）：锁文档头 → 读保存时的最新快照 → 按配音单元 id 回调修改其 data → 经 {@link
 * SdocDocWriteService#mergeFromJob} 校验并写新版本（来源 AI）。
 *
 * <p>执行器先做完耗时的外部调用（不持锁），最后才调用本组件；回调拿到的是最新的 data，只覆盖本任务处理的字段，其余（包括用户在任务期间的修改）保留。按配音单元 id
 * 而不是页序定位，任务期间页被调序仍改对单元；单元已删除的页跳过并记入报告。
 *
 * <p>幂等：版本幂等键为 {@code media:{任务 uid}}；结果里已有 versionNo 时直接返回。
 */
@Component
@RequiredArgsConstructor
class SdocMediaWriter {

    private final SdocDocWriteService writeService;
    private final DocStore docStore;

    /**
     * 任务开始时读当前快照（不加锁），供执行器挑选要处理的页与做外部调用；写入时以 {@link #save} 锁内读到的最新快照为准。
     *
     * @throws BusinessException 文档不存在
     */
    @SuppressWarnings("unchecked")
    Map<String, Object> snapshot(SdocJobContext context) {
        var docId = context.job().targetDocId();
        return Optional.ofNullable(docId)
                .flatMap(docStore::findSnapshotJson)
                .map(json -> (Map<String, Object>) JsonUtils.parseObject(json, Map.class))
                .orElseThrow(() -> new BusinessException(GlobalErrorCode.NOT_FOUND, "演示不存在或已被删除"));
    }

    /**
     * 本任务要处理的页：输入 pages 为空时全部页；没有配音单元的页记入报告并排除。
     *
     * @param warnings 报告
     */
    static List<PresentationPages.Page> selectedPages(
            List<PresentationPages.Page> pages, Map<String, Object> input, List<String> warnings) {
        var wanted = new HashSet<Integer>();
        if (input.get("pages") instanceof List<?> list) {
            list.forEach(
                    item -> {
                        if (item instanceof Number number) {
                            wanted.add(number.intValue());
                        }
                    });
        }
        var selected = new ArrayList<PresentationPages.Page>();
        for (var page : pages) {
            if (!wanted.isEmpty() && !wanted.contains(page.index())) {
                continue;
            }
            if (page.narrationId() == null) {
                warnings.add(label(page) + "没有配音单元，已跳过");
                continue;
            }
            selected.add(page);
        }
        return selected;
    }

    /** 页的说明，如「第 3 页」（页序从 0，显示从 1）。 */
    static String label(PresentationPages.Page page) {
        return "第 " + (page.index() + 1) + " 页";
    }

    /**
     * 写入结果。
     *
     * @param docId 文档内部 id
     * @param versionNo 写入（或此前已写入）的版本号；没有可写的修改时为空
     */
    record Written(Long docId, Integer versionNo) {}

    /**
     * 改配音单元并保存。
     *
     * @param docRef 文档 uid
     * @param updates 配音单元 id → 修改函数（入参为最新 data 的可变副本，返回新 data）
     * @param pageLabels 配音单元 id → 页的说明（如「第 3 页」），单元已删除时写入报告
     * @param warnings 报告
     */
    Written save(
            SdocJobContext context,
            String docRef,
            Map<String, UnaryOperator<Map<String, Object>>> updates,
            Map<String, String> pageLabels,
            List<String> warnings) {
        var job = context.job();
        if (context.result().get("versionNo") instanceof Number done) {
            return new Written(job.targetDocId(), done.intValue());
        }
        if (updates.isEmpty()) {
            return new Written(job.targetDocId(), null);
        }
        context.checkCancelled();
        var written =
                writeService.mergeFromJob(
                        docRef,
                        "media:" + job.uid(),
                        snapshot -> {
                            var content =
                                    PresentationPages.copy(
                                            snapshot.get("content") instanceof Map<?, ?> map
                                                    ? map
                                                    : Map.of());
                            var units = PresentationPages.copy(PresentationPages.unitsOf(snapshot));
                            updates.forEach(
                                    (unitId, update) -> {
                                        var unit = units.get(unitId);
                                        if (!PresentationPages.isNarration(unit)) {
                                            warnings.add(
                                                    pageLabels.getOrDefault(unitId, "一页")
                                                            + "的配音单元已被删除，未写入");
                                            return;
                                        }
                                        var copy = PresentationPages.copy((Map<?, ?>) unit);
                                        copy.put(
                                                "data",
                                                update.apply(
                                                        PresentationPages.copy(
                                                                PresentationPages.dataOf(unit))));
                                        units.put(unitId, copy);
                                    });
                            content.put("units", units);
                            var layouts =
                                    snapshot.get("layouts") instanceof Map<?, ?> map
                                            ? PresentationPages.copy(map)
                                            : new LinkedHashMap<String, Object>();
                            return new ImportDraft(snapshot, content, layouts);
                        });
        var result = new LinkedHashMap<String, Object>(context.result());
        result.put("docUid", written.uid().toString());
        result.put("versionNo", written.versionNo());
        context.saveResult(written.docId(), result);
        return new Written(written.docId(), written.versionNo());
    }
}
