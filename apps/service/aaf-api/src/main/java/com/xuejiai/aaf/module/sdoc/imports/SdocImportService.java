package com.xuejiai.aaf.module.sdoc.imports;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

import org.springframework.stereotype.Service;

import com.xuejiai.aaf.common.exception.BusinessException;
import com.xuejiai.aaf.common.exception.GlobalErrorCode;
import com.xuejiai.aaf.common.util.JsonUtils;
import com.xuejiai.aaf.framework.engine.document.DocHeadRow;
import com.xuejiai.aaf.framework.engine.document.DocStore;
import com.xuejiai.aaf.framework.security.OperatorContext;
import com.xuejiai.aaf.module.sdoc.doc.service.SdocDocService;
import com.xuejiai.aaf.module.sdoc.doc.vo.SdocTypeVO;
import com.xuejiai.aaf.module.sdoc.job.SdocJobKind;
import com.xuejiai.aaf.module.sdoc.job.SdocJobRow;
import com.xuejiai.aaf.module.sdoc.job.SdocJobService;
import com.xuejiai.aaf.module.sdoc.media.CourseSettings;
import com.xuejiai.aaf.module.sdoc.media.SdocMediaService;
import com.xuejiai.aaf.module.system.file.api.FileRecordApi;

import lombok.RequiredArgsConstructor;

/**
 * 提交导入任务（AAF-143）：校验后写入 {@code sdoc_job}（IMPORT）并入队，解析与保存在 {@link SdocImportRunner} 中异步完成。
 *
 * <p>校验：文件为本人上传、格式可识别且不超过各格式上限、一次至多 20 个；追加目标为本人所有、未进垃圾箱、非内置的文档；目标类型沿继承链能找到处理全部格式的处理器。
 */
@Service
@RequiredArgsConstructor
public class SdocImportService {

    static final int MAX_FILES = 20;
    private static final int MAX_TITLE_LENGTH = 200;
    private static final Set<String> RATIOS =
            Set.of(SdocImportContext.RATIO_STANDARD, SdocImportContext.RATIO_PDF);

    private final FileRecordApi fileRecordApi;
    private final DeckReaders readers;
    private final SdocImportHandlers handlers;
    private final SdocDocService docService;
    private final DocStore docStore;
    private final SdocJobService jobService;
    private final OperatorContext operatorContext;

    /** 校验并提交导入任务；同一幂等键重复提交返回同一任务。 */
    public SdocJobRow submit(SdocImportInput input) {
        if (input == null) {
            throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "缺少导入参数");
        }
        var target = blankToNull(input.target());
        var typeName = blankToNull(input.typeName());
        if ((target == null) == (typeName == null)) {
            throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "追加目标与新建类型须二选一");
        }
        var ratio = blankToNull(input.ratio());
        if (ratio != null && !RATIOS.contains(ratio)) {
            throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "舞台比例不合法：" + ratio);
        }
        var title = blankToNull(input.title());
        if (title != null && title.length() > MAX_TITLE_LENGTH) {
            throw new BusinessException(
                    GlobalErrorCode.BAD_REQUEST, "标题不超过 " + MAX_TITLE_LENGTH + " 个字符");
        }
        if (input.position() != null && input.position() < 0) {
            throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "追加位置不能为负数");
        }

        var files = filesOf(input.fileIds());
        var formats = new LinkedHashSet<String>();
        files.forEach(file -> formats.add(stringOf(file.get("format"))));

        var job = new LinkedHashMap<String, Object>();
        Long targetDocId = null;
        SdocTypeVO type;
        if (target != null) {
            var head = appendTarget(target);
            targetDocId = head.id();
            type =
                    head.typeUid() == null
                            ? null
                            : docService.typeByUid(head.typeUid()).orElse(null);
            job.put("mode", SdocImportRunner.MODE_APPEND);
            job.put("target", head.uid().toString());
            job.put("targetTitle", head.title());
            job.put("position", input.position());
        } else {
            type =
                    docService
                            .typeByName(typeName)
                            .orElseThrow(
                                    () ->
                                            new BusinessException(
                                                    GlobalErrorCode.BAD_REQUEST,
                                                    "类型不存在：" + typeName));
            job.put("mode", SdocImportRunner.MODE_CREATE);
            job.put("typeName", type.typeName());
            job.put("title", title);
        }
        if (handlers.find(type, formats).isEmpty()) {
            var allowed = handlers.formatsFor(type);
            var typeTitle = type == null ? "该文档" : "「" + type.title() + "」";
            throw new BusinessException(
                    GlobalErrorCode.BAD_REQUEST,
                    allowed.isEmpty()
                            ? typeTitle + "不支持导入"
                            : typeTitle + "可导入的格式：" + String.join("、", allowed));
        }
        job.put("ratio", ratio);
        job.put("files", files);
        // 课程设定（AAF-144 #14414）：只用于新建演示，追加时忽略（沿用目标演示已有的设定）
        var course = CourseSettings.EMPTY;
        if (target == null && input.course() != null) {
            course = input.course().sanitized();
            if (!course.isEmpty() && !SdocMediaService.isPresentation(type)) {
                throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "只有演示可以填写课程设定");
            }
            SdocMediaService.digitalHumanIdOf(course.digitalHumanId());
            job.put("course", course.isEmpty() ? null : course.toMap());
        }
        // 导入后自动串联（AAF-144 #14406）；音色、语速与数字人由各任务从课程设定读取。一键生成带 autoApprove，只串联到讲稿（#14419）
        var chain =
                SdocMediaService.chainOptions(
                        input.next(), input.autoApprove(), input.idempotencyKey());
        if (!chain.isEmpty() && !SdocMediaService.isPresentation(type)) {
            throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "只有演示可以在导入后自动生成讲稿、配音与数字人");
        }
        if (input.next() != null && input.next().contains(SdocJobKind.AVATAR)) {
            var courseOfDoc = targetDocId == null ? course : courseOf(targetDocId);
            if (courseOfDoc.digitalHumanId() == null) {
                throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "生成数字人视频须在课程设定中选择讲解数字人");
            }
        }
        job.putAll(chain);
        job.values().removeIf(value -> value == null);
        return jobService.submit(SdocJobKind.IMPORT, targetDocId, job, input.idempotencyKey());
    }

    /** 本人上传的文件：识别格式并校验大小，按提交顺序。 */
    private List<Map<String, Object>> filesOf(List<String> fileIds) {
        if (fileIds == null || fileIds.isEmpty()) {
            throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "没有选择文件");
        }
        if (fileIds.size() > MAX_FILES) {
            throw new BusinessException(
                    GlobalErrorCode.BAD_REQUEST, "一次至多导入 " + MAX_FILES + " 个文件");
        }
        if (new LinkedHashSet<>(fileIds).size() != fileIds.size()) {
            throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "文件重复");
        }
        var files = new ArrayList<Map<String, Object>>(fileIds.size());
        for (var raw : fileIds) {
            var stored = fileRecordApi.requireCurrentOwner(parseFileId(raw));
            var reader =
                    readers.forFile(stored.originalName(), stored.mimeType())
                            .orElseThrow(
                                    () ->
                                            new BusinessException(
                                                    GlobalErrorCode.BAD_REQUEST,
                                                    stored.originalName()
                                                            + "：不支持的文件格式（支持 PDF、PNG、JPEG、WEBP、Markdown）"));
            if (stored.size() > reader.maxBytes()) {
                throw new BusinessException(
                        GlobalErrorCode.BAD_REQUEST,
                        "%s：超过 %d MB"
                                .formatted(stored.originalName(), reader.maxBytes() / 1024 / 1024));
            }
            var file = new LinkedHashMap<String, Object>();
            file.put("fileId", stored.fileId());
            file.put("name", stored.originalName());
            file.put("format", reader.format());
            files.add(file);
        }
        return files;
    }

    /** 追加目标：可读、本人所有、未进垃圾箱、非内置。 */
    private DocHeadRow appendTarget(String ref) {
        var userId =
                operatorContext
                        .currentOwnerId()
                        .orElseThrow(
                                () -> new BusinessException(GlobalErrorCode.UNAUTHORIZED, "未登录"));
        var doc =
                docService
                        .find(ref)
                        .orElseThrow(
                                () ->
                                        new BusinessException(
                                                GlobalErrorCode.NOT_FOUND, "追加的目标文档不存在或无权修改"));
        var head =
                docStore.findHead(doc.uid())
                        .orElseThrow(
                                () ->
                                        new BusinessException(
                                                GlobalErrorCode.NOT_FOUND, "追加的目标文档不存在或无权修改"));
        if (head.builtin()) {
            throw new BusinessException(
                    GlobalErrorCode.FORBIDDEN, "内置文档只读：「" + head.title() + "」，可先创建副本");
        }
        if (!userId.equals(head.ownerId())) {
            throw new BusinessException(GlobalErrorCode.NOT_FOUND, "追加的目标文档不存在或无权修改");
        }
        if (!"ACTIVE".equals(head.status())) {
            throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "垃圾箱中的文档不能追加导入，请先恢复");
        }
        return head;
    }

    /** 追加目标演示已有的课程设定。 */
    @SuppressWarnings("unchecked")
    private CourseSettings courseOf(Long docId) {
        return docStore.findSnapshotJson(docId)
                .map(json -> (Map<String, Object>) JsonUtils.parseObject(json, Map.class))
                .map(CourseSettings::read)
                .orElse(CourseSettings.EMPTY);
    }

    private static Long parseFileId(String raw) {
        try {
            return Long.valueOf(raw.trim());
        } catch (NumberFormatException | NullPointerException e) {
            throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "文件 id 不合法：" + raw);
        }
    }

    private static String stringOf(Object value) {
        return value == null ? null : value.toString();
    }

    private static String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }
}
