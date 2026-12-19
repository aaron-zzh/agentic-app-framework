package com.xuejiai.aaf.module.sdoc.media;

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

import lombok.RequiredArgsConstructor;

/**
 * 提交演示的讲稿、配音、数字人任务（AAF-144 #14401）：校验后写入 {@code sdoc_job} 并入队，由 {@link TranscriptRunner}、{@link
 * NarrationRunner}、{@link AvatarRunner} 异步执行。
 *
 * <p>校验：目标为本人所有、未进垃圾箱、非内置的演示（类型继承链含 {@value #PRESENTATION_TYPE}）；页序在范围内且不重复；语速 0.5～2.0；数字人一步须给数字人
 * id；串联的后续任务只能是这三种且不重复。
 *
 * <p>任务输入：{@code {target, targetTitle, pages, force, voice, rate, digitalHumanId, instruction,
 * next, idempotencyKey}}，空值不写； idempotencyKey 只在有 next 时记下，供串联生成后续任务的幂等键 {@code {原键}:{种类}}。
 */
@Service
@RequiredArgsConstructor
public class SdocMediaService {

    static final String PRESENTATION_TYPE = "t-presentation";
    static final Set<String> MEDIA_KINDS =
            Set.of(SdocJobKind.TRANSCRIPT, SdocJobKind.NARRATION, SdocJobKind.AVATAR);
    static final double MIN_RATE = 0.5;
    static final double MAX_RATE = 2.0;
    private static final int MAX_VOICE_LENGTH = 100;
    static final int MAX_INSTRUCTION_LENGTH = 500;
    private static final String NOT_FOUND = "演示不存在或无权修改";

    private final SdocDocService docService;
    private final DocStore docStore;
    private final SdocJobService jobService;
    private final OperatorContext operatorContext;

    /** 校验并提交；同一幂等键重复提交返回同一任务。 */
    public SdocJobRow submit(SdocMediaInput input) {
        if (input == null) {
            throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "缺少任务参数");
        }
        var kind = input.kind();
        if (kind == null || !MEDIA_KINDS.contains(kind)) {
            throw new BusinessException(
                    GlobalErrorCode.BAD_REQUEST, "任务种类须为 TRANSCRIPT、NARRATION 或 AVATAR");
        }
        var head = presentation(input.target());
        var pageCount = pageCount(head);
        var pages = pagesOf(input.pages(), pageCount);
        var voice = voiceOf(input.voice());
        checkRate(input.rate());
        var next = nextOf(input.next());
        if (next.contains(kind)) {
            throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "后续任务不能包含本任务");
        }
        var digitalHumanId = digitalHumanIdOf(input.digitalHumanId());
        if (digitalHumanId == null
                && (SdocJobKind.AVATAR.equals(kind) || next.contains(SdocJobKind.AVATAR))) {
            throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "生成数字人视频须选择数字人");
        }

        var job = new LinkedHashMap<String, Object>();
        job.put("target", head.uid().toString());
        job.put("targetTitle", head.title());
        job.put("pages", pages.isEmpty() ? null : pages);
        job.put("force", Boolean.TRUE.equals(input.force()) ? Boolean.TRUE : null);
        job.put("voice", voice);
        job.put("rate", input.rate());
        job.put("digitalHumanId", digitalHumanId);
        job.put("instruction", instructionOf(kind, input.instruction()));
        if (!next.isEmpty()) {
            job.put("next", next);
            job.put("idempotencyKey", input.idempotencyKey());
        }
        job.values().removeIf(value -> value == null);
        return jobService.submit(kind, head.id(), job, input.idempotencyKey());
    }

    /**
     * 串联的后续任务：只能是讲稿、配音、数字人，不重复，按给出的顺序。
     *
     * @return 规范化后的列表；为空时为空列表
     */
    public static List<String> nextOf(List<String> next) {
        if (next == null || next.isEmpty()) {
            return List.of();
        }
        var kinds = new LinkedHashSet<String>();
        for (var kind : next) {
            if (kind == null || !MEDIA_KINDS.contains(kind)) {
                throw new BusinessException(
                        GlobalErrorCode.BAD_REQUEST, "后续任务只能是 TRANSCRIPT、NARRATION、AVATAR");
            }
            if (!kinds.add(kind)) {
                throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "后续任务重复：" + kind);
            }
        }
        return List.copyOf(kinds);
    }

    /**
     * 导入串联的参数（#14406）：校验后续任务、音色、语速与数字人，返回写入导入任务输入的键值（空值不含）；没有后续任务时为空 Map。
     *
     * @param idempotencyKey 导入的幂等键，供串联生成后续任务的幂等键
     */
    public static Map<String, Object> chainOptions(
            List<String> next,
            String voice,
            Double rate,
            String digitalHumanId,
            String idempotencyKey) {
        var kinds = nextOf(next);
        if (kinds.isEmpty()) {
            return Map.of();
        }
        var options = new LinkedHashMap<String, Object>();
        options.put("next", kinds);
        options.put("voice", voiceOf(voice));
        checkRate(rate);
        options.put("rate", rate);
        var id = digitalHumanIdOf(digitalHumanId);
        if (id == null && kinds.contains(SdocJobKind.AVATAR)) {
            throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "生成数字人视频须选择数字人");
        }
        options.put("digitalHumanId", id);
        options.put("idempotencyKey", idempotencyKey);
        options.values().removeIf(value -> value == null);
        return options;
    }

    /** 类型是否为演示（继承链含 {@value #PRESENTATION_TYPE}）。 */
    public static boolean isPresentation(SdocTypeVO type) {
        return type != null && type.lineage() != null && type.lineage().contains(PRESENTATION_TYPE);
    }

    private static String voiceOf(String raw) {
        var voice = blankToNull(raw);
        if (voice != null && voice.length() > MAX_VOICE_LENGTH) {
            throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "音色名称过长");
        }
        return voice;
    }

    /** 讲稿附加要求：只用于讲稿，至多 {@value #MAX_INSTRUCTION_LENGTH} 字；为空时为空。 */
    private static String instructionOf(String kind, String raw) {
        var instruction = blankToNull(raw);
        if (instruction == null) {
            return null;
        }
        if (!SdocJobKind.TRANSCRIPT.equals(kind)) {
            throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "附加要求只用于起草讲稿");
        }
        if (instruction.codePointCount(0, instruction.length()) > MAX_INSTRUCTION_LENGTH) {
            throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "附加要求不能超过 500 字");
        }
        return instruction;
    }

    private static void checkRate(Double rate) {
        if (rate != null && (rate < MIN_RATE || rate > MAX_RATE)) {
            throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "语速须在 0.5～2.0 之间");
        }
    }

    /** 数字人 id；为空时为空。 */
    public static Long digitalHumanIdOf(String raw) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        try {
            return Long.valueOf(raw.trim());
        } catch (NumberFormatException invalid) {
            throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "数字人 id 不合法：" + raw);
        }
    }

    /** 目标演示：可读、本人所有、未进垃圾箱、非内置、类型为演示。 */
    private DocHeadRow presentation(String ref) {
        var userId =
                operatorContext
                        .currentOwnerId()
                        .orElseThrow(
                                () -> new BusinessException(GlobalErrorCode.UNAUTHORIZED, "未登录"));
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
        if (head.builtin()) {
            throw new BusinessException(
                    GlobalErrorCode.FORBIDDEN, "内置文档只读：「" + head.title() + "」，可先创建副本");
        }
        if (!userId.equals(head.ownerId())) {
            throw new BusinessException(GlobalErrorCode.NOT_FOUND, NOT_FOUND);
        }
        if (!"ACTIVE".equals(head.status())) {
            throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "垃圾箱中的文档不能修改，请先恢复");
        }
        var type =
                head.typeUid() == null ? null : docService.typeByUid(head.typeUid()).orElse(null);
        if (!isPresentation(type)) {
            throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "只有演示可以生成讲稿、配音与数字人");
        }
        return head;
    }

    @SuppressWarnings("unchecked")
    private int pageCount(DocHeadRow head) {
        var snapshot =
                docStore.findSnapshotJson(head.id())
                        .map(json -> (Map<String, Object>) JsonUtils.parseObject(json, Map.class))
                        .orElse(Map.of());
        var count = PresentationPages.read(snapshot).size();
        if (count == 0) {
            throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "演示还没有页");
        }
        return count;
    }

    private static List<Integer> pagesOf(List<Integer> pages, int pageCount) {
        if (pages == null || pages.isEmpty()) {
            return List.of();
        }
        var result = new ArrayList<Integer>(pages.size());
        var seen = new LinkedHashSet<Integer>();
        for (var page : pages) {
            if (page == null || page < 0 || page >= pageCount) {
                throw new BusinessException(
                        GlobalErrorCode.BAD_REQUEST,
                        "页序须在 0～%d 之间：%s".formatted(pageCount - 1, page));
            }
            if (seen.add(page)) {
                result.add(page);
            }
        }
        return result;
    }

    private static String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }
}
