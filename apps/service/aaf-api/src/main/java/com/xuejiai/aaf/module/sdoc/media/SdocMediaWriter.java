package com.xuejiai.aaf.module.sdoc.media;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.function.BiFunction;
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
 * SdocDocWriteService#mergeFromJob} 校验并写新版本（来源 AI）。大纲执行器（#14415）以同一方式改内容根单元的 data（{@link
 * #saveRoot}）；AI 解读（AAF-145 #14506）以同一方式插入或替换页 section 的子单元（{@link #saveSectionChildren}）。
 *
 * <p>执行器先做完耗时的外部调用（不持锁），最后才调用本组件；回调拿到的是最新的 data，只覆盖本任务处理的字段，其余（包括用户在任务期间的修改）保留。按配音单元 id
 * 而不是页序定位，任务期间页被调序仍改对单元；单元已删除的页跳过并记入报告。
 *
 * <p>幂等：版本幂等键为 {@code media:{任务 uid}}；结果里已有 versionNo 时直接返回。
 *
 * <p>审核门控（#14417）：配音、数字人经 {@link #reviewedPages} 取页，批量生成（{@code reviewedOnly}）时只处理审核通过的页，报告由 {@link
 * #report} 组装。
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

    /** 所选页都未通过审核时写入报告的说明。 */
    static final String ALL_UNREVIEWED = "所选页都未通过审核，请先在审核台通过";

    /**
     * 配音、数字人要处理的页（#14417，12-20 修订）：{@link #selectedPages} 再经审核门控 {@link ReviewState#gate}；只在输入
     * {@code reviewedOnly = true}（审核台「生成课程」及其串联）时开启，force 不绕过门控。开启门控且所选页都未通过时在报告中说明。
     *
     * @param warnings 报告
     */
    static ReviewState.Gated reviewedPages(
            Map<String, Object> snapshot, Map<String, Object> input, List<String> warnings) {
        var gated =
                ReviewState.gate(
                        selectedPages(PresentationPages.read(snapshot), input, warnings),
                        Boolean.TRUE.equals(input.get("reviewedOnly")));
        if (gated.gated() && gated.kept().isEmpty() && !gated.unreviewed().isEmpty()) {
            warnings.add(ALL_UNREVIEWED);
        }
        return gated;
    }

    /** 配音、数字人任务的报告：{@code warnings}，有未审核而跳过的页时加 {@code unreviewed[{page, label}]}。 */
    static Map<String, Object> report(List<String> warnings, ReviewState.Gated gated) {
        var report = new LinkedHashMap<String, Object>();
        report.put("warnings", warnings);
        if (!gated.unreviewed().isEmpty()) {
            report.put("unreviewed", gated.unreviewed());
        }
        return report;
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
        return merge(
                context,
                docRef,
                (units, root) ->
                        updates.forEach(
                                (unitId, update) -> {
                                    var unit = units.get(unitId);
                                    if (!PresentationPages.isNarration(unit)) {
                                        warnings.add(
                                                pageLabels.getOrDefault(unitId, "一页")
                                                        + "的配音单元已被删除，未写入");
                                        return;
                                    }
                                    units.put(unitId, withData(unit, update));
                                }));
    }

    /**
     * 改内容根单元的 data 并保存（大纲 #14415 写 {@code data.outline}）。
     *
     * @param docRef 文档 uid
     * @param update 修改函数（入参为最新根 data 的可变副本，返回新 data）
     * @throws BusinessException 文档没有内容根单元
     */
    Written saveRoot(
            SdocJobContext context, String docRef, UnaryOperator<Map<String, Object>> update) {
        var job = context.job();
        if (context.result().get("versionNo") instanceof Number done) {
            return new Written(job.targetDocId(), done.intValue());
        }
        return merge(
                context,
                docRef,
                (units, root) -> {
                    if (root == null || !(units.get(root) instanceof Map<?, ?> unit)) {
                        throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "演示缺少内容根单元，无法写入");
                    }
                    units.put(root, withData(unit, update));
                });
    }

    /**
     * 页 section 子单元的插入或替换（AI 解读 #14506）。
     *
     * @param semantic 新建子单元的语义
     * @param existing 在 section 的子单元中找要替换的那个（入参为单元表与 section id，返回子单元 id，没有时为空）
     * @param update 入参为已有子单元 data 的可变副本（新建时为空 Map），返回新 data；返回 null 表示不改（如锁内发现已被人工修改）
     */
    record ChildUpsert(
            String semantic,
            BiFunction<Map<?, ?>, String, String> existing,
            UnaryOperator<Map<String, Object>> update) {}

    /** 一次子单元插入或替换的结果。 */
    enum ChildResult {
        /** 替换了已有子单元的 data。 */
        REPLACED,
        /** 追加了新子单元到 section 的 children 末尾。 */
        APPENDED,
        /** 修改函数返回 null，未改。 */
        UNCHANGED,
        /** section 已被删除。 */
        MISSING
    }

    /**
     * 插入或替换页 section 的子单元并保存，与 {@link #save} 同一锁内写入。
     *
     * @param docRef 文档 uid
     * @param upserts section 单元 id → 插入或替换
     * @param pageLabels section 单元 id → 页的说明，section 已删除时写入报告
     * @param warnings 报告
     */
    Written saveSectionChildren(
            SdocJobContext context,
            String docRef,
            Map<String, ChildUpsert> upserts,
            Map<String, String> pageLabels,
            List<String> warnings) {
        var job = context.job();
        if (context.result().get("versionNo") instanceof Number done) {
            return new Written(job.targetDocId(), done.intValue());
        }
        if (upserts.isEmpty()) {
            return new Written(job.targetDocId(), null);
        }
        return merge(
                context,
                docRef,
                (units, root) ->
                        upserts.forEach(
                                (sectionId, upsert) -> {
                                    if (upsertChild(units, sectionId, upsert)
                                            == ChildResult.MISSING) {
                                        warnings.add(
                                                pageLabels.getOrDefault(sectionId, "一页")
                                                        + "已被删除，未写入");
                                    }
                                }));
    }

    /**
     * 在可变单元表中插入或替换 section 的子单元：找到已有子单元时替换其 data，否则新建单元（id 为 {@code
     * {sectionId}-{semantic}}，重名时加序号）追加到 section 的 children 末尾。
     */
    static ChildResult upsertChild(
            Map<String, Object> units, String sectionId, ChildUpsert upsert) {
        if (!(units.get(sectionId) instanceof Map<?, ?> section)) {
            return ChildResult.MISSING;
        }
        var childId = upsert.existing().apply(units, sectionId);
        if (childId != null && units.get(childId) instanceof Map<?, ?> child) {
            var data =
                    upsert.update().apply(PresentationPages.copy(PresentationPages.dataOf(child)));
            if (data == null) {
                return ChildResult.UNCHANGED;
            }
            var copy = PresentationPages.copy(child);
            copy.put("data", data);
            units.put(childId, copy);
            return ChildResult.REPLACED;
        }
        var data = upsert.update().apply(new LinkedHashMap<>());
        if (data == null) {
            return ChildResult.UNCHANGED;
        }
        var base = sectionId + "-" + upsert.semantic();
        var id = base;
        for (var n = 2; units.containsKey(id); n++) {
            id = base + "-" + n;
        }
        var unit = new LinkedHashMap<String, Object>();
        unit.put("id", id);
        unit.put("semantic", upsert.semantic());
        unit.put("data", data);
        unit.put("children", new ArrayList<String>());
        units.put(id, unit);
        var sectionCopy = PresentationPages.copy(section);
        var children = new ArrayList<Object>();
        if (section.get("children") instanceof List<?> list) {
            children.addAll(list);
        }
        children.add(id);
        sectionCopy.put("children", children);
        units.put(sectionId, sectionCopy);
        return ChildResult.APPENDED;
    }

    /** 单元表修改：入参为可变的单元表副本与内容根单元 id（没有时为空）。 */
    @FunctionalInterface
    private interface UnitsUpdate {
        void apply(Map<String, Object> units, String root);
    }

    /** 锁文档头 → 读最新快照 → 修改单元表 → 校验并写新版本，记下结果。 */
    private Written merge(SdocJobContext context, String docRef, UnitsUpdate unitsUpdate) {
        var job = context.job();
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
                            unitsUpdate.apply(
                                    units,
                                    content.get("root") instanceof String root ? root : null);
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

    /** 单元副本，data 换为修改函数的结果。 */
    private static Map<String, Object> withData(
            Object unit, UnaryOperator<Map<String, Object>> update) {
        var copy = PresentationPages.copy((Map<?, ?>) unit);
        copy.put("data", update.apply(PresentationPages.copy(PresentationPages.dataOf(unit))));
        return copy;
    }
}
