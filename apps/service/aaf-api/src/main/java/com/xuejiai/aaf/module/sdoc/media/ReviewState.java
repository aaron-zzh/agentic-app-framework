package com.xuejiai.aaf.module.sdoc.media;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 讲稿审核状态的读取（AAF-144 #14416）：配音单元 {@code data.review = {status, transcriptHash?, by?, at?}}，status 为
 * {@value #PENDING} 或 {@value #APPROVED}；通过绑定当时的讲稿哈希（{@link
 * NarrationText#transcriptHash}），讲稿改了即视为未通过。
 *
 * <p>超时风险不存储，读时按当前讲稿、语速与本页目标时长推算（{@link #overtime}），与前端 {@code presentation/review.ts}
 * 同一规则。审核门控（#14417，只用于批量生成）见 {@link #gate}。
 */
final class ReviewState {

    static final String KEY = "review";
    static final String PENDING = "pending";
    static final String APPROVED = "approved";

    /** 估算朗读时长超过目标时长的该倍数即超时。 */
    static final double OVERTIME_FACTOR = 1.3;

    /** 自动通过时记的通过人（#14419），前端显示为「自动通过」。 */
    static final String AUTO_REVIEWER = "auto";

    private ReviewState() {}

    /** 讲稿由 AI 重新生成后的审核状态：待审核，不带通过人、时间与哈希。 */
    static Map<String, Object> pending() {
        return new LinkedHashMap<>(Map.of("status", PENDING));
    }

    /**
     * AI 生成讲稿后本页的审核状态（#14416 / #14419）：一键生成（autoApprove）且本页没有 AI 风险、不超时即自动通过（绑定本稿哈希，通过人 {@value
     * #AUTO_REVIEWER}）；否则待审核。
     *
     * @param risks 本页 AI 风险
     * @param rate 估算语速（{@link #rate}）
     * @param targetSeconds 本页目标时长（{@link #targetSeconds}）
     */
    static Map<String, Object> afterDraft(
            String transcript,
            List<?> risks,
            boolean autoApprove,
            double rate,
            int targetSeconds,
            Instant now) {
        if (!autoApprove
                || (risks != null && !risks.isEmpty())
                || overtime(transcript, rate, targetSeconds)) {
            return pending();
        }
        var review = new LinkedHashMap<String, Object>();
        review.put("status", APPROVED);
        review.put("transcriptHash", NarrationText.transcriptHash(transcript));
        review.put("by", AUTO_REVIEWER);
        review.put("at", now.truncatedTo(ChronoUnit.MILLIS).toString());
        return review;
    }

    /** 本页已通过：{@code review.status = approved} 且 {@code review.transcriptHash} 等于当前讲稿的哈希。 */
    static boolean approved(Map<?, ?> narrationData) {
        if (narrationData == null
                || !(narrationData.get(KEY) instanceof Map<?, ?> review)
                || !APPROVED.equals(review.get("status"))
                || !(review.get("transcriptHash") instanceof String hash)) {
            return false;
        }
        var transcript = narrationData.get("transcript");
        return hash.equals(
                NarrationText.transcriptHash(transcript == null ? "" : transcript.toString()));
    }

    /**
     * 审核门控的结果（#14417）。
     *
     * @param gated 是否开启门控（任务输入 {@code reviewedOnly}）
     * @param kept 要处理的页：未开启门控时为全部所选页，开启时只含已通过的页
     * @param unreviewed 未通过而跳过的页，每项 {@code {page, label}}（page 为页序，从 0 起），写入任务报告「未审核」
     */
    record Gated(
            boolean gated,
            List<PresentationPages.Page> kept,
            List<Map<String, Object>> unreviewed) {}

    /**
     * 审核门控（12-20 修订）：只在批量生成（审核台「生成课程」，任务输入 {@code reviewedOnly = true}）时开启，只保留 {@link #approved}
     * 的页；与演示有无课程设定、force 无关。单页手动操作（时间线、编辑态）不带该标记，视为老师已审过，原样保留。
     *
     * @param reviewedOnly 是否只处理审核通过的页
     */
    static Gated gate(List<PresentationPages.Page> pages, boolean reviewedOnly) {
        if (!reviewedOnly) {
            return new Gated(false, pages, List.of());
        }
        var kept = new ArrayList<PresentationPages.Page>();
        var unreviewed = new ArrayList<Map<String, Object>>();
        for (var page : pages) {
            if (approved(page.narration())) {
                kept.add(page);
            } else {
                var entry = new LinkedHashMap<String, Object>();
                entry.put("page", page.index());
                entry.put("label", SdocMediaWriter.label(page));
                unreviewed.add(entry);
            }
        }
        return new Gated(true, kept, unreviewed);
    }

    /**
     * 本页目标时长（秒）：本页大纲的建议时长 {@code seconds} 优先，其次课程设定的单页时长，都没有时 {@value
     * CourseSettings#DEFAULT_PAGE_SECONDS}。
     *
     * @param outlineContext 本页大纲上下文（{@link OutlineRunner#pageContexts} 的一项），没有时为空
     */
    static int targetSeconds(Map<String, Object> outlineContext, CourseSettings course) {
        if (outlineContext != null
                && outlineContext.get("seconds") instanceof Number seconds
                && seconds.intValue() > 0) {
            return seconds.intValue();
        }
        return (course == null ? CourseSettings.EMPTY : course).pageSecondsOrDefault();
    }

    /** 估算所用语速：课程设定的语速优先，其次本页上次配音的语速，都没有时 1.0。 */
    static double rate(Map<?, ?> narrationData, CourseSettings course) {
        if (course != null && course.rate() != null) {
            return course.rate();
        }
        if (narrationData != null
                && narrationData.get("voice") instanceof Map<?, ?> voice
                && voice.get("rate") instanceof Number rate
                && rate.doubleValue() > 0) {
            return rate.doubleValue();
        }
        return CourseSettings.DEFAULT_RATE;
    }

    /** 超时：按字数估算的朗读秒数超过目标时长的 {@value #OVERTIME_FACTOR} 倍。 */
    static boolean overtime(String transcript, double rate, int targetSeconds) {
        return NarrationText.estimateSeconds(transcript, rate) > targetSeconds * OVERTIME_FACTOR;
    }
}
