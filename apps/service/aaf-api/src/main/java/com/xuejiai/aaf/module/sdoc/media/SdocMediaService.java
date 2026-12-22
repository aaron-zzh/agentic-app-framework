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
 * 提交演示的大纲、讲稿、配音、数字人与 AI 解读任务（AAF-144 #14401 / #14415，AAF-145 #14506）：校验后写入 {@code sdoc_job} 并入队，由
 * {@link OutlineRunner}、{@link TranscriptRunner}、{@link NarrationRunner}、{@link
 * AvatarRunner}、{@link InsightRunner} 异步执行。
 *
 * <p>校验：目标为本人所有、未进垃圾箱、非内置的演示（类型继承链含 {@value #PRESENTATION_TYPE}）；页序在范围内且不重复；语速 0.5～2.0；数字人一步须给数字人
 * id
 * 或演示课程设定中有讲解数字人；大纲总是整份课件（忽略页序）；附加要求只用于大纲与讲稿；串联的后续任务只能是这四种与导出（导出在最后，#14419）且不重复；一键生成（autoApprove）只用于大纲与讲稿，串联不含配音、数字人、导出；只处理审核通过的页（reviewedOnly，审核台「生成课程」）只用于配音与数字人，且所指定的页（未指定时全部页）至少一页审核通过（#14417，12-20
 * 修订：单页手动操作不受门控）。
 *
 * <p>任务输入：{@code {target, targetTitle, pages, force, voice, rate, digitalHumanId, instruction,
 * autoApprove, reviewedOnly, next, idempotencyKey}}，空值不写；voice、rate、digitalHumanId
 * 为显式覆盖，未给时执行器取课程设定（#14414）。 idempotencyKey 只在有 next 时记下，供串联生成后续任务的幂等键 {@code {原键}:{种类}}。
 */
@Service
@RequiredArgsConstructor
public class SdocMediaService {

    static final String PRESENTATION_TYPE = "t-presentation";
    static final Set<String> MEDIA_KINDS =
            Set.of(
                    SdocJobKind.OUTLINE,
                    SdocJobKind.TRANSCRIPT,
                    SdocJobKind.NARRATION,
                    SdocJobKind.AVATAR,
                    SdocJobKind.INSIGHT);

    /** 不能串联的种类：AI 解读按需逐页提交（AAF-145 #14506），不作为后续任务，也不带后续任务。 */
    static final Set<String> STANDALONE_KINDS = Set.of(SdocJobKind.INSIGHT);

    /** AI 解读一次至多处理的页数：逐页调用助理、消耗积分，防止误提交整份 */
    static final int MAX_INSIGHT_PAGES = 10;

    /** 扣费或依赖扣费结果的种类：一键生成（autoApprove）的串联不得含这些，扣费前须老师确认（#14419）。 */
    static final Set<String> PAID_KINDS =
            Set.of(SdocJobKind.NARRATION, SdocJobKind.AVATAR, SdocJobKind.EXPORT);

    /** 可自动通过的种类（#14419）。 */
    static final Set<String> AUTO_APPROVE_KINDS =
            Set.of(SdocJobKind.OUTLINE, SdocJobKind.TRANSCRIPT);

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
                    GlobalErrorCode.BAD_REQUEST,
                    "任务种类须为 OUTLINE、TRANSCRIPT、NARRATION、AVATAR 或 INSIGHT");
        }
        var head = presentation(input.target());
        var snapshot = snapshotOf(head);
        var pageCount = pageCount(snapshot);
        // 大纲按整份课件生成，页序不适用（串联沿用上一任务的页序时也忽略）
        var pages =
                SdocJobKind.OUTLINE.equals(kind)
                        ? List.<Integer>of()
                        : pagesOf(input.pages(), pageCount);
        // AI 解读按需逐页生成（消耗积分），须指定页（AAF-145 #14506）
        if (SdocJobKind.INSIGHT.equals(kind) && pages.isEmpty()) {
            throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "AI 解读须指定页");
        }
        if (SdocJobKind.INSIGHT.equals(kind) && pages.size() > MAX_INSIGHT_PAGES) {
            throw new BusinessException(
                    GlobalErrorCode.BAD_REQUEST, "AI 解读一次至多 %d 页".formatted(MAX_INSIGHT_PAGES));
        }
        var voice = voiceOf(input.voice());
        checkRate(input.rate());
        var next = nextOf(input.next());
        if (next.contains(kind)) {
            throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "后续任务不能包含本任务");
        }
        if (STANDALONE_KINDS.contains(kind) && !next.isEmpty()) {
            throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "AI 解读不能带后续任务");
        }
        var autoApprove = Boolean.TRUE.equals(input.autoApprove());
        if (autoApprove) {
            if (!AUTO_APPROVE_KINDS.contains(kind)) {
                throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "自动通过只用于大纲与讲稿");
            }
            checkAutoApproveChain(next);
        }
        // 任务输入未给数字人时取演示课程设定中的讲解数字人（#14414）
        var digitalHumanId = digitalHumanIdOf(input.digitalHumanId());
        if (digitalHumanId == null
                && digitalHumanIdOf(CourseSettings.read(snapshot).digitalHumanId()) == null
                && (SdocJobKind.AVATAR.equals(kind) || next.contains(SdocJobKind.AVATAR))) {
            throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "生成数字人视频须选择数字人");
        }
        var reviewedOnly = Boolean.TRUE.equals(input.reviewedOnly());
        if (reviewedOnly
                && !SdocJobKind.NARRATION.equals(kind)
                && !SdocJobKind.AVATAR.equals(kind)) {
            throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "只处理审核通过的页只用于配音与数字人");
        }
        checkReviewed(snapshot, pages, reviewedOnly);
        var job = new LinkedHashMap<String, Object>();
        job.put("target", head.uid().toString());
        job.put("targetTitle", head.title());
        job.put("pages", pages.isEmpty() ? null : pages);
        job.put("force", Boolean.TRUE.equals(input.force()) ? Boolean.TRUE : null);
        job.put("voice", voice);
        job.put("rate", input.rate());
        job.put("digitalHumanId", digitalHumanId);
        job.put("instruction", instructionOf(kind, input.instruction()));
        job.put("autoApprove", autoApprove ? Boolean.TRUE : null);
        job.put("reviewedOnly", reviewedOnly ? Boolean.TRUE : null);
        if (!next.isEmpty()) {
            job.put("next", next);
            job.put("idempotencyKey", input.idempotencyKey());
        }
        job.values().removeIf(value -> value == null);
        return jobService.submit(kind, head.id(), job, input.idempotencyKey());
    }

    /**
     * 串联的后续任务：只能是大纲、讲稿、配音、数字人与导出（#14419），不重复，按给出的顺序；导出只能在最后（导出之后没有可串联的步骤）。
     *
     * @return 规范化后的列表；为空时为空列表
     */
    public static List<String> nextOf(List<String> next) {
        if (next == null || next.isEmpty()) {
            return List.of();
        }
        var kinds = new LinkedHashSet<String>();
        for (var kind : next) {
            if (kind == null
                    || STANDALONE_KINDS.contains(kind)
                    || (!MEDIA_KINDS.contains(kind) && !SdocJobKind.EXPORT.equals(kind))) {
                throw new BusinessException(
                        GlobalErrorCode.BAD_REQUEST,
                        "后续任务只能是 OUTLINE、TRANSCRIPT、NARRATION、AVATAR、EXPORT");
            }
            if (kinds.contains(SdocJobKind.EXPORT)) {
                throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "导出只能是最后一个后续任务");
            }
            if (!kinds.add(kind)) {
                throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "后续任务重复：" + kind);
            }
        }
        return List.copyOf(kinds);
    }

    /** 一键生成（autoApprove）的串联只到讲稿为止：不得含配音、数字人、导出（扣费前停，#14419）。 */
    static void checkAutoApproveChain(List<String> next) {
        if (next.stream().anyMatch(PAID_KINDS::contains)) {
            throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "一键生成只串联到讲稿，配音与数字人须在审核台确认后生成");
        }
    }

    /**
     * 导入串联的参数（#14406）：校验后续任务，返回写入导入任务输入的键值；没有后续任务时为空 Map。音色、语速与数字人不随串联传递，各任务从演示的课程设定读取（#14414）。
     *
     * @param autoApprove 一键生成（#14419）：随串联传给大纲、讲稿任务；须有后续任务且不含配音、数字人、导出
     * @param idempotencyKey 导入的幂等键，供串联生成后续任务的幂等键
     */
    public static Map<String, Object> chainOptions(
            List<String> next, Boolean autoApprove, String idempotencyKey) {
        var kinds = nextOf(next);
        var auto = Boolean.TRUE.equals(autoApprove);
        if (auto) {
            if (kinds.isEmpty()) {
                throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "一键生成须串联大纲或讲稿");
            }
            checkAutoApproveChain(kinds);
        }
        if (kinds.isEmpty()) {
            return Map.of();
        }
        var options = new LinkedHashMap<String, Object>();
        options.put("next", kinds);
        options.put("autoApprove", auto ? Boolean.TRUE : null);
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

    /** 附加要求：只用于讲稿与大纲，至多 {@value #MAX_INSTRUCTION_LENGTH} 字；为空时为空。 */
    private static String instructionOf(String kind, String raw) {
        var instruction = blankToNull(raw);
        if (instruction == null) {
            return null;
        }
        if (!SdocJobKind.TRANSCRIPT.equals(kind) && !SdocJobKind.OUTLINE.equals(kind)) {
            throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "附加要求只用于起草讲稿与课件大纲");
        }
        if (instruction.codePointCount(0, instruction.length()) > MAX_INSTRUCTION_LENGTH) {
            throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "附加要求不能超过 500 字");
        }
        return instruction;
    }

    /**
     * 审核门控的提交前检查（#14417，12-20 修订）：只在批量生成（{@code
     * reviewedOnly}，审核台「生成课程」及其串联）时检查，所指定的页（未指定时全部页）没有一页审核通过即拒绝；有通过的页即接受，其余页由执行器跳过并记入报告。单页手动操作不带该标记，不检查。
     */
    static void checkReviewed(
            Map<String, Object> snapshot, List<Integer> pages, boolean reviewedOnly) {
        if (!reviewedOnly) {
            return;
        }
        var requested =
                PresentationPages.read(snapshot).stream()
                        .filter(page -> pages.isEmpty() || pages.contains(page.index()))
                        .toList();
        if (ReviewState.gate(requested, true).kept().isEmpty()) {
            throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "所选页还没有在审核台通过，请先审核");
        }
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

    /** 本人可修改的演示的当前快照（课程预估 #14419 用，校验同提交）。 */
    Map<String, Object> ownedSnapshot(String target) {
        return snapshotOf(presentation(target));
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
    private Map<String, Object> snapshotOf(DocHeadRow head) {
        return docStore.findSnapshotJson(head.id())
                .map(json -> (Map<String, Object>) JsonUtils.parseObject(json, Map.class))
                .orElse(Map.of());
    }

    static int pageCount(Map<String, Object> snapshot) {
        var count = PresentationPages.read(snapshot).size();
        if (count == 0) {
            throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "演示还没有页");
        }
        return count;
    }

    static List<Integer> pagesOf(List<Integer> pages, int pageCount) {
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
