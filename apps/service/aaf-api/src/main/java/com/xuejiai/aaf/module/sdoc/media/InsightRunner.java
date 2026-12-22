package com.xuejiai.aaf.module.sdoc.media;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import org.springframework.stereotype.Component;

import com.xuejiai.aaf.common.exception.BusinessException;
import com.xuejiai.aaf.common.exception.GlobalErrorCode;
import com.xuejiai.aaf.common.util.JsonUtils;
import com.xuejiai.aaf.framework.intelligent.agent.port.SkillCatalogPort;
import com.xuejiai.aaf.framework.intelligent.assistant.application.InputAttachment;
import com.xuejiai.aaf.framework.intelligent.assistant.model.AssistantDefinition;
import com.xuejiai.aaf.framework.intelligent.assistant.port.AssistantCommandPort;
import com.xuejiai.aaf.framework.intelligent.assistant.port.AssistantDefinitionPort;
import com.xuejiai.aaf.module.digitalhuman.api.DigitalHumanVideoApi;
import com.xuejiai.aaf.module.sdoc.job.SdocJobContext;
import com.xuejiai.aaf.module.sdoc.job.SdocJobKind;
import com.xuejiai.aaf.module.sdoc.job.SdocJobOutcome;
import com.xuejiai.aaf.module.sdoc.job.SdocJobRow;
import com.xuejiai.aaf.module.sdoc.job.SdocJobRunner;
import com.xuejiai.aaf.module.system.file.api.FileStoragePort;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;

/**
 * AI 解读本页执行器（{@link SdocJobKind#INSIGHT}，AAF-145 #14506）。
 *
 * <p>按需、逐页：每个所选页调用一次助理（与讲稿同一方式：固定激活内置技能 {@value #SKILL_KEY}、不读写记忆、不开工具；助理选择同讲稿，见 {@link
 * TranscriptRunner#resolveAssistant}），附件为本页页面图（长边 {@value
 * #IMAGE_LONG_SIDE}），文本为课程设定段落、演示标题、本页标题与文字、本页大纲（章节、目标、要点）与本页讲稿。
 *
 * <p>结果存为页 section 的子单元 {@code {semantic: annotation, data: {kind: insight, source: ai, inputHash,
 * summary, points, terms, generatedAt}}}：已有解读注释时替换其 data，否则追加到 section 的 children 末尾（{@link
 * SdocMediaWriter#saveSectionChildren}）。注释不是页上的文字，不参与页文字（{@link PresentationPages}）、导出与字幕。
 *
 * <p>{@code inputHash = hash(页标题 + 页文字 + 本页讲稿 + 课程设定段落 + 本页大纲 + 技能与版本)}；与已有解读相同且非 force 时跳过；已有解读
 * {@code source = manual}（老师改过）时除非 force 不覆盖。跳过的页记入报告 {@code skipped[{page, label, reason}]}。
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class InsightRunner implements SdocJobRunner {

    static final String SKILL_KEY = "builtin-sdoc-page-insight";
    static final String KIND = "insight";
    static final String SOURCE_AI = "ai";
    static final String SOURCE_MANUAL = "manual";
    static final int IMAGE_LONG_SIDE = 1024;
    static final int MAX_SUMMARY = 120;
    static final int MAX_POINTS = 5;
    static final int MAX_POINT = 30;
    static final int MAX_TERMS = 5;
    static final int MAX_TERM = 20;
    static final int MAX_EXPLAIN = 40;

    /** 跳过原因：输入未变。 */
    static final String SKIP_UNCHANGED = "unchanged";

    /** 跳过原因：已人工修改。 */
    static final String SKIP_MANUAL = "manual";

    /** 跳过原因：生成失败。 */
    static final String SKIP_FAILED = "failed";

    /** 跳过原因：页没有 section 单元。 */
    static final String SKIP_NO_SECTION = "noSection";

    private static final String IMAGE_MIME = "image/png";
    private static final Duration PAGE_TIMEOUT = Duration.ofMinutes(3);
    private static final int MAX_PAGE_TEXT = 2000;
    private static final int MAX_TRANSCRIPT = 2000;

    private final SdocMediaWriter writer;
    private final SlidePageImages slideImages;
    private final FileStoragePort fileStorage;
    private final AssistantCommandPort assistants;
    private final AssistantDefinitionPort assistantDefinitions;
    private final SkillCatalogPort skills;
    private final DigitalHumanVideoApi digitalHumans;

    /** 术语与解释。 */
    record Term(String term, String explain) {}

    /** 一页的解读：摘要、要点与术语。 */
    record Insight(String summary, List<String> points, List<Term> terms) {
        static final Insight EMPTY = new Insight("", List.of(), List.of());

        boolean isEmpty() {
            return summary.isEmpty() && points.isEmpty();
        }
    }

    /** 待解读的页与输入哈希、本页大纲（没有时为空）。 */
    private record Todo(
            PresentationPages.Page page, String inputHash, Map<String, Object> outline) {}

    @Override
    public String kind() {
        return SdocJobKind.INSIGHT;
    }

    @Override
    public SdocJobOutcome run(SdocJobContext context) {
        var job = context.job();
        var previous = context.result();
        if (previous.get("versionNo") instanceof Number) {
            return new SdocJobOutcome(job.targetDocId(), previous, job.report());
        }
        var input = context.input();
        var force = Boolean.TRUE.equals(input.get("force"));
        var docRef = String.valueOf(input.get("target"));
        var warnings = new ArrayList<String>();
        var skipped = new ArrayList<Map<String, Object>>();
        var snapshot = writer.snapshot(context);
        var units = PresentationPages.unitsOf(snapshot);
        var course = CourseSettings.read(snapshot);
        var coursePrompt = course.promptBlock();
        var outlineContexts = OutlineRunner.pageContexts(snapshot);
        var skillVersion =
                skills.findByCode(SKILL_KEY)
                        .map(skill -> skill.version().version())
                        .orElseThrow(
                                () ->
                                        new BusinessException(
                                                GlobalErrorCode.INTERNAL_SERVER_ERROR,
                                                "内置技能「本页解读」未安装"));

        // 挑出需要解读的页：输入未变或已人工修改的页跳过
        var wanted = pagesOf(input.get("pages"));
        var todo = new ArrayList<Todo>();
        for (var page : PresentationPages.read(snapshot)) {
            if (!wanted.contains(page.index())) {
                continue;
            }
            if (page.sectionId() == null) {
                skip(skipped, warnings, page, SKIP_NO_SECTION, "没有页单元，无法保存解读");
                continue;
            }
            var pageOutline = outlineContexts.get(page.index());
            var inputHash = inputHash(page, coursePrompt, pageOutline, skillVersion);
            var annotationId = PresentationPages.findAnnotation(units, page.sectionId(), KIND);
            var existing =
                    annotationId == null
                            ? Map.of()
                            : PresentationPages.dataOf(units.get(annotationId));
            if (!force && SOURCE_MANUAL.equals(existing.get("source"))) {
                skip(skipped, warnings, page, SKIP_MANUAL, "的解读已人工修改，未覆盖");
                continue;
            }
            if (!force && inputHash.equals(existing.get("inputHash"))) {
                skip(skipped, warnings, page, SKIP_UNCHANGED, "的内容未变，解读未重新生成");
                continue;
            }
            todo.add(new Todo(page, inputHash, pageOutline));
        }
        if (todo.isEmpty()) {
            var result = new LinkedHashMap<String, Object>(previous);
            result.put("pages", 0);
            result.put("skipped", skipped.size());
            return new SdocJobOutcome(job.targetDocId(), result, report(warnings, skipped));
        }
        var assistant =
                TranscriptRunner.resolveAssistant(
                        job, input, course, digitalHumans, assistantDefinitions, "解读本页");

        // 渲染页面图（渲染器用完即关，不在调用助理期间占用）
        var images = new ArrayList<byte[]>(todo.size());
        context.progress(0, todo.size() + 1, "渲染页面图");
        try (var pages = slideImages.open(snapshot, Set.of(job.ownerId()), IMAGE_LONG_SIDE)) {
            for (var item : todo) {
                context.checkCancelled();
                images.add(pages.png(item.page().index(), new ArrayList<>()));
            }
        }

        // 逐页解读
        var docTitle = stringOf(snapshot.get("title"));
        var now = Instant.now();
        var upserts = new LinkedHashMap<String, SdocMediaWriter.ChildUpsert>();
        var labels = new LinkedHashMap<String, String>();
        var generated = new ArrayList<Integer>();
        String lastFailure = null;
        for (var i = 0; i < todo.size(); i++) {
            context.checkCancelled();
            var item = todo.get(i);
            var page = item.page();
            context.progress(i, todo.size() + 1, "解读 第 %d/%d 页".formatted(i + 1, todo.size()));
            Insight insight;
            try {
                insight =
                        clean(
                                parseInsight(
                                        explain(
                                                job,
                                                assistant,
                                                docRef,
                                                docTitle,
                                                coursePrompt,
                                                item,
                                                images.get(i))));
            } catch (BusinessException failure) {
                lastFailure = failure.getMessage();
                log.warn("解读本页失败 job={} 页={}: {}", job.uid(), page.index(), lastFailure);
                insight = Insight.EMPTY;
            }
            if (insight.isEmpty()) {
                skip(skipped, warnings, page, SKIP_FAILED, "的解读生成失败，已跳过");
                continue;
            }
            generated.add(page.index());
            labels.put(page.sectionId(), SdocMediaWriter.label(page));
            upserts.put(
                    page.sectionId(),
                    upsert(
                            insight,
                            item.inputHash(),
                            force,
                            SdocMediaWriter.label(page),
                            warnings,
                            now));
        }
        if (generated.isEmpty()) {
            throw new BusinessException(
                    GlobalErrorCode.INTERNAL_SERVER_ERROR,
                    "解读本页失败" + (lastFailure == null ? "：助理没有返回可用的解读" : "：" + lastFailure));
        }
        context.progress(todo.size(), todo.size() + 1, "保存");

        var written = writer.saveSectionChildren(context, docRef, upserts, labels, warnings);
        var result = new LinkedHashMap<String, Object>(context.result());
        result.put("pages", generated.size());
        result.put("insightPages", generated);
        result.put("skipped", skipped.size());
        result.put("assistantId", assistant.assistantId().value());
        result.put("assistantRevision", assistant.version().value());
        if (written.versionNo() != null) {
            result.put("versionNo", written.versionNo());
        }
        log.info(
                "解读本页完成 job={} 助理={}@{} 页数={} 跳过={} 版本={}",
                job.uid(),
                assistant.assistantId().value(),
                assistant.version().value(),
                generated.size(),
                skipped.size(),
                written.versionNo());
        return new SdocJobOutcome(written.docId(), result, report(warnings, skipped));
    }

    /** 调助理解读一页，返回技能原始输出。 */
    private String explain(
            SdocJobRow job,
            AssistantDefinition assistant,
            String docRef,
            String docTitle,
            String coursePrompt,
            Todo item,
            byte[] image) {
        var page = item.page();
        var entry = new LinkedHashMap<String, Object>();
        entry.put("index", page.index());
        entry.put("title", page.title() == null ? "" : page.title());
        entry.put("text", truncate(page.text(), MAX_PAGE_TEXT));
        // 本页大纲：章节、目标、要点（建议时长与解读无关，不带）
        if (item.outline() != null) {
            item.outline()
                    .forEach(
                            (key, value) -> {
                                if (!"seconds".equals(key)) {
                                    entry.put(key, value);
                                }
                            });
        }
        var transcript = stringOf(page.narration().get("transcript")).strip();
        if (!transcript.isEmpty()) {
            entry.put("transcript", truncate(transcript, MAX_TRANSCRIPT));
        }
        var request = new LinkedHashMap<String, Object>();
        request.put("title", docTitle);
        request.put("page", entry);
        var text =
                "请按「本页解读」技能解读下面这一页。附件是本页的页面图。\n"
                        + (coursePrompt.isEmpty() ? "" : coursePrompt + "\n")
                        + JsonUtils.toJsonString(request);
        var attachments =
                List.of(
                        new InputAttachment(
                                IMAGE_MIME,
                                TranscriptRunner.imageUrl(
                                        fileStorage, job, "insight", docRef, image),
                                SdocMediaWriter.label(page)));
        var key = "%s:%d:%d".formatted(job.uid(), job.attempt(), page.index());
        var command =
                TranscriptRunner.command(
                        SKILL_KEY,
                        "sdoc-insight",
                        job,
                        assistant,
                        text,
                        InputAttachment.toAgentAttachments(attachments),
                        key);
        return TranscriptRunner.resultText(assistants, command, PAGE_TIMEOUT);
    }

    /**
     * 解读输入哈希：页标题、页文字、本页讲稿、课程设定段落、本页大纲、技能与版本。
     *
     * @param pageOutline 本页大纲（{@link OutlineRunner#pageContexts}），没有时为空
     */
    static String inputHash(
            PresentationPages.Page page,
            String coursePrompt,
            Map<String, Object> pageOutline,
            int skillVersion) {
        return NarrationText.hash(
                page.title() == null ? "" : page.title(),
                page.text() == null ? "" : page.text(),
                stringOf(page.narration().get("transcript")).strip(),
                coursePrompt == null ? "" : coursePrompt,
                pageOutline == null ? "" : JsonUtils.toJsonString(pageOutline),
                SKILL_KEY,
                skillVersion);
    }

    /**
     * 解析技能输出 {@code
     * {"summary":"…","points":["…"],"terms":[{"term":"…","explain":"…"}]}}：容忍代码块与前后文字，取第一个 { 到最后一个
     * }；缺的字段为空，不做截断（见 {@link #clean}）；无法解析时为 {@link Insight#EMPTY}。
     */
    static Insight parseInsight(String content) {
        if (content == null) {
            return Insight.EMPTY;
        }
        var json = content.strip();
        var start = json.indexOf('{');
        var end = json.lastIndexOf('}');
        if (start < 0 || end <= start) {
            return Insight.EMPTY;
        }
        try {
            var parsed = JsonUtils.parseObject(json.substring(start, end + 1), Map.class);
            if (!(parsed instanceof Map<?, ?> map)) {
                return Insight.EMPTY;
            }
            var points = new ArrayList<String>();
            if (map.get("points") instanceof List<?> list) {
                for (var item : list) {
                    if (item instanceof String point) {
                        points.add(point);
                    }
                }
            }
            var terms = new ArrayList<Term>();
            if (map.get("terms") instanceof List<?> list) {
                for (var item : list) {
                    if (item instanceof Map<?, ?> term) {
                        terms.add(
                                new Term(
                                        stringOf(term.get("term")), stringOf(term.get("explain"))));
                    }
                }
            }
            return new Insight(stringOf(map.get("summary")), points, terms);
        } catch (RuntimeException invalid) {
            log.warn("解读 JSON 解析失败: {}", invalid.getMessage());
            return Insight.EMPTY;
        }
    }

    /**
     * 校正解读：去空白；摘要截断到 {@value #MAX_SUMMARY} 字；要点丢空项、每条截断到 {@value #MAX_POINT} 字、至多 {@value
     * #MAX_POINTS} 条；术语丢术语为空的项、按术语去重、术语截断到 {@value #MAX_TERM} 字、解释截断到 {@value #MAX_EXPLAIN} 字、至多
     * {@value #MAX_TERMS} 条。
     */
    static Insight clean(Insight raw) {
        var points = new ArrayList<String>();
        for (var item : raw.points()) {
            if (points.size() >= MAX_POINTS) {
                break;
            }
            var point = limit(item, MAX_POINT);
            if (!point.isEmpty()) {
                points.add(point);
            }
        }
        var terms = new ArrayList<Term>();
        var seen = new HashSet<String>();
        for (var item : raw.terms()) {
            if (terms.size() >= MAX_TERMS) {
                break;
            }
            var term = limit(item.term(), MAX_TERM);
            if (!term.isEmpty() && seen.add(term)) {
                terms.add(new Term(term, limit(item.explain(), MAX_EXPLAIN)));
            }
        }
        return new Insight(
                limit(raw.summary(), MAX_SUMMARY), List.copyOf(points), List.copyOf(terms));
    }

    /** 解读注释单元的 data：{@code {kind, source, inputHash, summary, points, terms, generatedAt}}。 */
    static Map<String, Object> toData(Insight insight, String inputHash, Instant generatedAt) {
        var data = new LinkedHashMap<String, Object>();
        data.put("kind", KIND);
        data.put("source", SOURCE_AI);
        data.put("inputHash", inputHash);
        data.put("summary", insight.summary());
        data.put("points", insight.points());
        var terms = new ArrayList<Map<String, Object>>();
        for (var term : insight.terms()) {
            var entry = new LinkedHashMap<String, Object>();
            entry.put("term", term.term());
            entry.put("explain", term.explain());
            terms.add(entry);
        }
        data.put("terms", terms);
        data.put("generatedAt", generatedAt.toString());
        return data;
    }

    /**
     * 写入一页解读的插入或替换：替换 section 下已有的解读注释，没有时追加；锁内读到的最新解读为人工修改（{@code source = manual}）且非 force
     * 时不覆盖，记入报告。
     *
     * @param label 页的说明，如「第 3 页」
     * @param warnings 报告（追加）
     */
    static SdocMediaWriter.ChildUpsert upsert(
            Insight insight,
            String inputHash,
            boolean force,
            String label,
            List<String> warnings,
            Instant generatedAt) {
        return new SdocMediaWriter.ChildUpsert(
                PresentationPages.ANNOTATION,
                (units, sectionId) -> PresentationPages.findAnnotation(units, sectionId, KIND),
                latest -> {
                    if (!force && SOURCE_MANUAL.equals(latest.get("source"))) {
                        warnings.add(label + "的解读在生成期间被人工修改，未覆盖");
                        return null;
                    }
                    return toData(insight, inputHash, generatedAt);
                });
    }

    /** 报告：{@code warnings}，有跳过的页时加 {@code skipped[{page, label, reason}]}。 */
    private static Map<String, Object> report(
            List<String> warnings, List<Map<String, Object>> skipped) {
        var report = new LinkedHashMap<String, Object>();
        report.put("warnings", warnings);
        if (!skipped.isEmpty()) {
            report.put("skipped", skipped);
        }
        return report;
    }

    private static void skip(
            List<Map<String, Object>> skipped,
            List<String> warnings,
            PresentationPages.Page page,
            String reason,
            String message) {
        var label = SdocMediaWriter.label(page);
        var entry = new LinkedHashMap<String, Object>();
        entry.put("page", page.index());
        entry.put("label", label);
        entry.put("reason", reason);
        skipped.add(entry);
        warnings.add(label + message);
    }

    private static Set<Integer> pagesOf(Object value) {
        var pages = new HashSet<Integer>();
        if (value instanceof List<?> list) {
            for (var item : list) {
                if (item instanceof Number number) {
                    pages.add(number.intValue());
                }
            }
        }
        return pages;
    }

    /** 去空白后截断到 max 个字符（按码点）；空为空串。 */
    private static String limit(String value, int max) {
        if (value == null) {
            return "";
        }
        var trimmed = value.strip();
        return trimmed.codePointCount(0, trimmed.length()) <= max
                ? trimmed
                : trimmed.substring(0, trimmed.offsetByCodePoints(0, max));
    }

    private static String truncate(String text, int max) {
        if (text == null) {
            return "";
        }
        return text.length() <= max ? text : text.substring(0, max) + "…";
    }

    private static String stringOf(Object value) {
        return value == null ? "" : value.toString();
    }
}
