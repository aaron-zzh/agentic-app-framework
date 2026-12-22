package com.xuejiai.aaf.module.sdoc.imports;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.springframework.stereotype.Component;

import com.xuejiai.aaf.common.exception.BusinessException;
import com.xuejiai.aaf.common.exception.GlobalErrorCode;
import com.xuejiai.aaf.common.util.UuidV7;
import com.xuejiai.aaf.module.sdoc.doc.service.SdocDocService;
import com.xuejiai.aaf.module.sdoc.doc.service.SdocDocWriteService;
import com.xuejiai.aaf.module.sdoc.doc.service.SdocDocWriteService.ImportDraft;
import com.xuejiai.aaf.module.sdoc.doc.vo.SdocTypeVO;
import com.xuejiai.aaf.module.sdoc.job.SdocJobContext;
import com.xuejiai.aaf.module.sdoc.job.SdocJobKind;
import com.xuejiai.aaf.module.sdoc.job.SdocJobOutcome;
import com.xuejiai.aaf.module.sdoc.job.SdocJobRunner;
import com.xuejiai.aaf.module.sdoc.media.CourseSettings;
import com.xuejiai.aaf.module.system.file.api.FileStoragePort;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;

/**
 * 导入任务执行器（{@link SdocJobKind#IMPORT}）：读文件 → 读取器 → 处理器 → 保存版本（AAF-143 design.md「保存与并发」）。
 *
 * <p>输入见 {@link SdocImportService}：{@code {mode, typeName, target, title, position, ratio, course,
 * files[{fileId, name, format}]}}（course 只用于新建演示）。结果：{@code {mode, handlerKey, docUid, versionNo}}。
 *
 * <p>幂等：结果里已有 versionNo 时说明版本已写过，直接返回；新建的文档 uid 首次生成后先记入结果，重试沿用同一 uid；版本幂等键为任务 uid，保存时已有该键的版本即不再写。
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class SdocImportRunner implements SdocJobRunner {

    static final String MODE_CREATE = "create";
    static final String MODE_APPEND = "append";

    /** 进度刻度：每个文件读取占 100，组装与保存各占 文件数 × 10。 */
    private static final int READ_UNITS = 100;

    private final DeckReaders readers;
    private final SdocImportHandlers handlers;
    private final FileStoragePort fileStorage;
    private final SdocDocService docService;
    private final SdocDocWriteService writeService;

    @Override
    public String kind() {
        return SdocJobKind.IMPORT;
    }

    @Override
    public SdocJobOutcome run(SdocJobContext context) {
        var job = context.job();
        var input = context.input();
        var previous = new LinkedHashMap<String, Object>(context.result());
        if (previous.get("versionNo") instanceof Number) {
            return new SdocJobOutcome(job.targetDocId(), previous, job.report());
        }
        var mode = stringOf(input.get("mode"));
        var files = filesOf(input);
        var formats = new LinkedHashSet<String>();
        files.forEach(file -> formats.add(file.format()));

        // 目标与处理器
        String targetRef = null;
        SdocTypeVO type;
        if (MODE_APPEND.equals(mode)) {
            targetRef = stringOf(input.get("target"));
            var doc =
                    docService
                            .find(targetRef)
                            .orElseThrow(
                                    () ->
                                            new BusinessException(
                                                    GlobalErrorCode.NOT_FOUND, "追加的目标文档不存在或无权修改"));
            type =
                    doc.typeUid() == null
                            ? null
                            : docService.typeByUid(UUID.fromString(doc.typeUid())).orElse(null);
        } else {
            type = docService.typeByName(stringOf(input.get("typeName"))).orElse(null);
        }
        var handler =
                handlers.find(type, formats)
                        .orElseThrow(
                                () ->
                                        new BusinessException(
                                                GlobalErrorCode.BAD_REQUEST,
                                                "该类型不支持导入这些格式：" + formats));

        // 读取
        var total = files.size() * (READ_UNITS + 20);
        var entries = new ArrayList<SdocImportContext.Entry>(files.size());
        for (var i = 0; i < files.size(); i++) {
            var spec = files.get(i);
            var stored = fileStorage.get(spec.fileId());
            var file =
                    new ImportFile(
                            stored.fileId(),
                            spec.name(),
                            stored.mimeType(),
                            stored.size(),
                            stored.key());
            var reader =
                    readers.forFormat(spec.format())
                            .orElseThrow(
                                    () ->
                                            new BusinessException(
                                                    GlobalErrorCode.BAD_REQUEST,
                                                    "不支持的格式：" + spec.format()));
            var base = i * READ_UNITS;
            DeckReader.Progress progress =
                    (done, count, step) ->
                            context.progress(
                                    base + (count <= 0 ? 0 : done * READ_UNITS / count),
                                    total,
                                    step);
            entries.add(
                    new SdocImportContext.Entry(file, spec.format(), reader.read(file, progress)));
        }

        // 组装与保存
        var assembleBase = files.size() * READ_UNITS;
        var importContext =
                new SdocImportContext(
                        job.uid(),
                        job.ownerId(),
                        stringOf(input.get("title")),
                        input.get("position") instanceof Number number ? number.intValue() : null,
                        stringOf(input.get("ratio")),
                        MODE_CREATE.equals(mode)
                                ? CourseSettings.of(input.get("course")).toMap()
                                : null,
                        entries,
                        (done, count, step) ->
                                context.progress(
                                        assembleBase
                                                + (count <= 0
                                                        ? 0
                                                        : done * files.size() * 10 / count),
                                        total,
                                        step),
                        context::checkCancelled);
        var idempotencyKey = job.uid().toString();
        var result = new LinkedHashMap<String, Object>(previous);
        result.put("mode", mode);
        result.put("handlerKey", handler.key());
        SdocDocWriteService.ImportWritten written;
        var report = new LinkedHashMap<String, Object>();
        if (MODE_APPEND.equals(mode)) {
            var reportHolder = new ArrayList<List<String>>(1);
            context.progress(assembleBase + files.size() * 10, total, "保存");
            written =
                    writeService.appendFromImport(
                            targetRef,
                            idempotencyKey,
                            snapshot -> {
                                var output = handler.append(importContext, snapshot);
                                reportHolder.add(output.report());
                                return new ImportDraft(
                                        output.meta(), output.content(), output.layouts());
                            });
            report.put(
                    "warnings",
                    reportHolder.isEmpty() ? importContext.warnings() : reportHolder.getFirst());
        } else {
            var docUid = previous.get("docUid") instanceof String uid ? UUID.fromString(uid) : null;
            if (docUid == null) {
                docUid = UuidV7.next();
                result.put("docUid", docUid.toString());
                context.saveResult(null, result);
            }
            var output = handler.create(importContext);
            context.progress(assembleBase + files.size() * 10, total, "保存");
            written =
                    writeService.createFromImport(
                            docUid,
                            type.typeName(),
                            new ImportDraft(output.meta(), output.content(), output.layouts()),
                            idempotencyKey);
            report.put("warnings", output.report());
        }
        report.put("files", fileReports(entries));
        result.put("docUid", written.uid().toString());
        result.put("versionNo", written.versionNo());
        context.saveResult(written.docId(), result);
        log.info(
                "导入完成 job={} doc={} 版本={} 处理器={}",
                job.uid(),
                written.uid(),
                written.versionNo(),
                handler.key());
        return new SdocJobOutcome(written.docId(), result, report);
    }

    /** 每个文件的页数与无文字页，记入报告。 */
    private static List<Map<String, Object>> fileReports(List<SdocImportContext.Entry> entries) {
        var reports = new ArrayList<Map<String, Object>>();
        for (var entry : entries) {
            var item = new LinkedHashMap<String, Object>();
            item.put("name", entry.file().name());
            item.put("format", entry.format());
            item.put("pages", entry.deck().pages().size());
            if (!entry.deck().textlessPages().isEmpty()) {
                item.put("textlessPages", entry.deck().textlessPages());
            }
            reports.add(item);
        }
        return reports;
    }

    /** 输入中的文件。 */
    record FileSpec(Long fileId, String name, String format) {}

    static List<FileSpec> filesOf(Map<String, Object> input) {
        var files = new ArrayList<FileSpec>();
        if (input.get("files") instanceof List<?> list) {
            for (var item : list) {
                if (item instanceof Map<?, ?> map && map.get("fileId") instanceof Number id) {
                    files.add(
                            new FileSpec(
                                    id.longValue(),
                                    stringOf(map.get("name")),
                                    stringOf(map.get("format"))));
                }
            }
        }
        if (files.isEmpty()) {
            throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "导入任务没有文件");
        }
        return files;
    }

    private static String stringOf(Object value) {
        return value == null ? null : value.toString();
    }
}
