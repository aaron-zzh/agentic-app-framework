package com.xuejiai.aaf.module.sdoc.media;

import java.time.Duration;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;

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
 * 课件大纲执行器（{@link SdocJobKind#OUTLINE}，AAF-144 #14415）。
 *
 * <p>整份课件按 {@value #BATCH_SIZE} 页一批调用助理（与讲稿同一方式：固定激活内置技能 {@value #SKILL_KEY}、不读写记忆、不开工具，附件为各页页面图，
 * 长边 {@value #IMAGE_LONG_SIDE}），文本为课程设定段落、演示标题、附加要求与各页标题和文字；第二批起附带此前各批的章节续写。助理选择同讲稿（见 {@link
 * TranscriptRunner#resolveAssistant}）。
 *
 * <p>技能输出经 {@link #clean} 校正：去掉不存在的页序，缺目标的页补为空目标，未归入章节的页并入最后一章，建议时长限定在 {@value
 * #MIN_SECONDS}～{@value #MAX_SECONDS} 秒；各批按 {@link #merge} 拼接（下一批第一章与上一批最后一章同名时合并）。结果写入内容根单元 {@code
 * data.outline = {status, inputHash, chapters, pages}} 并生成新版本；status 为待确认 {@value
 * #STATUS_DRAFT}，一键生成（任务输入 {@code autoApprove}，#14419）时直接为已确认 {@value #STATUS_APPROVED}。
 *
 * <p>{@code inputHash = hash(各页标题与文字 + 课程设定段落 + 技能版本 + 附加要求)}；与已有大纲相同且非 force 时跳过，不调用助理。
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class OutlineRunner implements SdocJobRunner {

    static final int BATCH_SIZE = 20;
    static final String SKILL_KEY = "builtin-sdoc-outline";
    static final String KEY = "outline";
    static final String STATUS_DRAFT = "draft";
    static final String STATUS_APPROVED = "approved";
    static final int IMAGE_LONG_SIDE = 512;
    static final int MIN_SECONDS = 5;
    static final int MAX_SECONDS = 600;
    static final int MAX_GOAL = 40;
    static final int MAX_POINTS = 4;
    static final int MAX_POINT = 12;
    static final int MAX_CHAPTER_TITLE = 30;
    static final String UNTITLED_CHAPTER = "未命名章节";
    private static final String IMAGE_MIME = "image/png";
    private static final Duration BATCH_TIMEOUT = Duration.ofMinutes(8);
    private static final int MAX_PAGE_TEXT = 1500;

    private final SdocMediaWriter writer;
    private final SlidePageImages slideImages;
    private final FileStoragePort fileStorage;
    private final AssistantCommandPort assistants;
    private final AssistantDefinitionPort assistantDefinitions;
    private final SkillCatalogPort skills;
    private final DigitalHumanVideoApi digitalHumans;

    /** 章节：标题与所含页序（从 0 起）。 */
    record Chapter(String title, List<Integer> pages) {}

    /** 一页的大纲：目标、要点与建议时长（秒；技能原始输出可能缺失，校正后必有）。 */
    record PageOutline(int index, String goal, List<String> points, Integer seconds) {}

    /** 大纲：章节与每页。 */
    record Outline(List<Chapter> chapters, List<PageOutline> pages) {
        static final Outline EMPTY = new Outline(List.of(), List.of());
    }

    @Override
    public String kind() {
        return SdocJobKind.OUTLINE;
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
        var instruction = stringOf(input.get("instruction")).strip();
        var docRef = String.valueOf(input.get("target"));
        var warnings = new ArrayList<String>();
        var snapshot = writer.snapshot(context);
        var all = PresentationPages.read(snapshot);
        if (all.isEmpty()) {
            throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "演示还没有页");
        }
        var course = CourseSettings.read(snapshot);
        var coursePrompt = course.promptBlock();
        var skillVersion =
                skills.findByCode(SKILL_KEY)
                        .map(skill -> skill.version().version())
                        .orElseThrow(
                                () ->
                                        new BusinessException(
                                                GlobalErrorCode.INTERNAL_SERVER_ERROR,
                                                "内置技能「课件大纲」未安装"));
        var inputHash = inputHash(all, coursePrompt, skillVersion, instruction);
        if (!force && inputHash.equals(rootOutline(snapshot).get("inputHash"))) {
            warnings.add("课件文字与课程设定未变，大纲未重新生成");
            var result = new LinkedHashMap<String, Object>(previous);
            result.put("skipped", Boolean.TRUE);
            return new SdocJobOutcome(job.targetDocId(), result, Map.of("warnings", warnings));
        }
        var assistant =
                TranscriptRunner.resolveAssistant(
                        job, input, course, digitalHumans, assistantDefinitions, "整理大纲");

        // 渲染页面图（渲染器用完即关，不在调用助理期间占用）
        var images = new ArrayList<byte[]>(all.size());
        context.progress(0, all.size() + 1, "渲染页面图");
        try (var pages = slideImages.open(snapshot, Set.of(job.ownerId()), IMAGE_LONG_SIDE)) {
            for (var page : all) {
                context.checkCancelled();
                images.add(pages.png(page.index(), new ArrayList<>()));
            }
        }

        // 分批整理，后一批带前面的章节续写
        var docTitle = stringOf(snapshot.get("title"));
        var defaultSeconds = course.pageSecondsOrDefault();
        var outline = Outline.EMPTY;
        for (var start = 0; start < all.size(); start += BATCH_SIZE) {
            context.checkCancelled();
            var end = Math.min(all.size(), start + BATCH_SIZE);
            context.progress(
                    start,
                    all.size() + 1,
                    "整理大纲 第 %d-%d/%d 页".formatted(start + 1, end, all.size()));
            var batch = all.subList(start, end);
            var raw =
                    draft(
                            job,
                            assistant,
                            docRef,
                            docTitle,
                            coursePrompt,
                            instruction,
                            batch,
                            images.subList(start, end),
                            outline.chapters(),
                            start);
            if (raw.pages().isEmpty() && raw.chapters().isEmpty()) {
                throw new BusinessException(
                        GlobalErrorCode.INTERNAL_SERVER_ERROR,
                        "整理大纲失败：助理没有返回可用的大纲（第 %d-%d 页）".formatted(start + 1, end));
            }
            var expected = batch.stream().map(PresentationPages.Page::index).toList();
            outline = merge(outline, clean(raw, expected, defaultSeconds, warnings));
        }
        context.progress(all.size(), all.size() + 1, "保存");

        // 写入内容根 data.outline；一键生成时直接确认（#14419）
        var value =
                toMap(
                        outline,
                        inputHash,
                        Boolean.TRUE.equals(input.get("autoApprove"))
                                ? STATUS_APPROVED
                                : STATUS_DRAFT);
        var written =
                writer.saveRoot(
                        context,
                        docRef,
                        data -> {
                            data.put(KEY, value);
                            return data;
                        });
        var result = new LinkedHashMap<String, Object>(context.result());
        result.put("pages", outline.pages().size());
        result.put("chapters", outline.chapters().size());
        result.put("assistantId", assistant.assistantId().value());
        result.put("assistantRevision", assistant.version().value());
        if (written.versionNo() != null) {
            result.put("versionNo", written.versionNo());
        }
        log.info(
                "整理大纲完成 job={} 助理={}@{} 页数={} 章节={} 版本={}",
                job.uid(),
                assistant.assistantId().value(),
                assistant.version().value(),
                outline.pages().size(),
                outline.chapters().size(),
                written.versionNo());
        return new SdocJobOutcome(written.docId(), result, Map.of("warnings", warnings));
    }

    /** 调助理整理一批页；助理未完成时抛业务异常，输出解析失败时返回空大纲。 */
    private Outline draft(
            SdocJobRow job,
            AssistantDefinition assistant,
            String docRef,
            String docTitle,
            String coursePrompt,
            String instruction,
            List<PresentationPages.Page> batch,
            List<byte[]> images,
            List<Chapter> previousChapters,
            int batchStart) {
        var pages = new ArrayList<Map<String, Object>>();
        var attachments = new ArrayList<InputAttachment>();
        for (var i = 0; i < batch.size(); i++) {
            var page = batch.get(i);
            var entry = new LinkedHashMap<String, Object>();
            entry.put("index", page.index());
            entry.put("title", page.title() == null ? "" : page.title());
            entry.put("text", truncate(page.text(), MAX_PAGE_TEXT));
            pages.add(entry);
            attachments.add(
                    new InputAttachment(
                            IMAGE_MIME,
                            TranscriptRunner.imageUrl(
                                    fileStorage, job, "outline", docRef, images.get(i)),
                            SdocMediaWriter.label(page)));
        }
        var request = new LinkedHashMap<String, Object>();
        request.put("title", docTitle);
        if (!instruction.isEmpty()) {
            request.put("instruction", instruction);
        }
        if (!previousChapters.isEmpty()) {
            request.put("previousChapters", chaptersToList(previousChapters));
        }
        request.put("pages", pages);
        var text =
                "请按「课件大纲」技能为下列页面整理大纲。附件依次是 pages 中各页的页面图。\n"
                        + (previousChapters.isEmpty()
                                ? ""
                                : "这是课件的后续部分，previousChapters 为前面已划好的章节，只为本批页面输出结果。\n")
                        + (coursePrompt.isEmpty() ? "" : coursePrompt + "\n")
                        + JsonUtils.toJsonString(request);
        var key = "%s:%d:%d".formatted(job.uid(), job.attempt(), batchStart);
        var command =
                TranscriptRunner.command(
                        SKILL_KEY,
                        "sdoc-outline",
                        job,
                        assistant,
                        text,
                        InputAttachment.toAgentAttachments(attachments),
                        key);
        return parseOutline(TranscriptRunner.resultText(assistants, command, BATCH_TIMEOUT));
    }

    /**
     * 大纲输入哈希：页数、各页标题与文字、课程设定段落、技能与版本、附加要求。
     *
     * @param coursePrompt 课程设定段落（{@link CourseSettings#promptBlock()}），未设时为空串
     */
    static String inputHash(
            List<PresentationPages.Page> pages,
            String coursePrompt,
            int skillVersion,
            String instruction) {
        var parts = new ArrayList<Object>();
        parts.add(pages.size());
        for (var page : pages) {
            parts.add(page.title() == null ? "" : page.title());
            parts.add(page.text() == null ? "" : page.text());
        }
        parts.add(coursePrompt == null ? "" : coursePrompt);
        parts.add(SKILL_KEY);
        parts.add(skillVersion);
        parts.add(instruction == null ? "" : instruction);
        return NarrationText.hash(parts.toArray());
    }

    /**
     * 解析技能输出 {@code
     * {"chapters":[{"title","pages"}],"pages":[{"index","goal","points","seconds"}]}}：容忍代码块与前后文字，取第一个
     * { 到最后一个 }； 不做校正（见 {@link #clean}），无法解析时为 {@link Outline#EMPTY}。
     */
    static Outline parseOutline(String content) {
        if (content == null) {
            return Outline.EMPTY;
        }
        var json = content.strip();
        var start = json.indexOf('{');
        var end = json.lastIndexOf('}');
        if (start < 0 || end <= start) {
            return Outline.EMPTY;
        }
        try {
            var parsed = JsonUtils.parseObject(json.substring(start, end + 1), Map.class);
            if (parsed == null) {
                return Outline.EMPTY;
            }
            return new Outline(
                    chaptersOf(((Map<?, ?>) parsed).get("chapters")),
                    pagesOf(((Map<?, ?>) parsed).get("pages")));
        } catch (RuntimeException invalid) {
            log.warn("大纲 JSON 解析失败: {}", invalid.getMessage());
            return Outline.EMPTY;
        }
    }

    /**
     * 校正一批的大纲：只保留 expected 中的页序（不存在的页序丢弃）；每页恰好一项（重复取第一项），缺的页补为空目标、空要点、默认时长；
     * 每页恰好属于一个章节（重复取第一个），未归入的页并入最后一章（没有章节时新建「{@value #UNTITLED_CHAPTER}」）；目标、要点截断，时长限定在范围内。
     *
     * @param expected 本批的页序
     * @param defaultSeconds 缺时长时的默认值（课程设定的单页目标时长）
     * @param warnings 报告（追加）
     */
    static Outline clean(
            Outline raw, List<Integer> expected, int defaultSeconds, List<String> warnings) {
        var wanted = new LinkedHashSet<Integer>(expected);
        var unknown = new TreeSet<Integer>();
        var byIndex = new TreeMap<Integer, PageOutline>();
        for (var page : raw.pages()) {
            if (!wanted.contains(page.index())) {
                unknown.add(page.index());
                continue;
            }
            byIndex.putIfAbsent(
                    page.index(),
                    new PageOutline(
                            page.index(),
                            limit(page.goal(), MAX_GOAL),
                            points(page.points()),
                            seconds(page.seconds(), defaultSeconds)));
        }
        var missing = new ArrayList<Integer>();
        for (var index : wanted) {
            if (!byIndex.containsKey(index)) {
                missing.add(index);
                byIndex.put(
                        index,
                        new PageOutline(index, "", List.of(), seconds(null, defaultSeconds)));
            }
        }

        var assigned = new HashSet<Integer>();
        var chapters = new ArrayList<Chapter>();
        for (var chapter : raw.chapters()) {
            var pages = new ArrayList<Integer>();
            for (var index : chapter.pages()) {
                if (!wanted.contains(index)) {
                    unknown.add(index);
                } else if (assigned.add(index)) {
                    pages.add(index);
                }
            }
            if (!pages.isEmpty()) {
                pages.sort(null);
                var title = limit(chapter.title(), MAX_CHAPTER_TITLE);
                chapters.add(
                        new Chapter(
                                title.isEmpty() ? UNTITLED_CHAPTER : title, List.copyOf(pages)));
            }
        }
        var unassigned =
                wanted.stream().filter(index -> !assigned.contains(index)).sorted().toList();
        if (!unassigned.isEmpty()) {
            if (chapters.isEmpty()) {
                chapters.add(new Chapter(UNTITLED_CHAPTER, unassigned));
            } else {
                var last = chapters.removeLast();
                var pages = new ArrayList<Integer>(last.pages());
                pages.addAll(unassigned);
                chapters.add(new Chapter(last.title(), List.copyOf(pages)));
            }
        }

        if (!unknown.isEmpty()) {
            warnings.add("大纲中有不存在的页序（%s），已忽略".formatted(join(unknown, 0)));
        }
        if (!missing.isEmpty()) {
            warnings.add("第 %s 页没有生成目标，已补为空目标".formatted(join(missing, 1)));
        }
        if (!unassigned.isEmpty()) {
            warnings.add("第 %s 页未归入章节，已并入最后一章".formatted(join(unassigned, 1)));
        }
        return new Outline(List.copyOf(chapters), List.copyOf(byIndex.values()));
    }

    /** 拼接两批大纲：下一批第一章与上一批最后一章同名时视为同一章续写，合并页序。 */
    static Outline merge(Outline previous, Outline next) {
        var chapters = new ArrayList<Chapter>(previous.chapters());
        var rest = next.chapters();
        if (!chapters.isEmpty()
                && !rest.isEmpty()
                && chapters.getLast().title().equals(rest.getFirst().title())) {
            var last = chapters.removeLast();
            var pages = new ArrayList<Integer>(last.pages());
            pages.addAll(rest.getFirst().pages());
            chapters.add(new Chapter(last.title(), List.copyOf(pages)));
            rest = rest.subList(1, rest.size());
        }
        chapters.addAll(rest);
        var pages = new ArrayList<PageOutline>(previous.pages());
        pages.addAll(next.pages());
        return new Outline(List.copyOf(chapters), List.copyOf(pages));
    }

    /** 写入文档的 {@code data.outline}：status 为 {@value #STATUS_DRAFT} 或 {@value #STATUS_APPROVED}。 */
    static Map<String, Object> toMap(Outline outline, String inputHash, String status) {
        var map = new LinkedHashMap<String, Object>();
        map.put("status", status);
        map.put("inputHash", inputHash);
        map.put("chapters", chaptersToList(outline.chapters()));
        var pages = new ArrayList<Map<String, Object>>();
        for (var page : outline.pages()) {
            var entry = new LinkedHashMap<String, Object>();
            entry.put("index", page.index());
            entry.put("goal", page.goal());
            entry.put("points", page.points());
            entry.put("seconds", page.seconds());
            pages.add(entry);
        }
        map.put("pages", pages);
        return map;
    }

    /** 演示快照中的大纲：内容根单元的 {@code data.outline}；没有时为空 Map。 */
    static Map<?, ?> rootOutline(Map<String, Object> snapshot) {
        if (!(snapshot.get("content") instanceof Map<?, ?> content)
                || !(content.get("root") instanceof String root)) {
            return Map.of();
        }
        return TranscriptRunner.mapOf(
                PresentationPages.dataOf(PresentationPages.unitsOf(snapshot).get(root)).get(KEY));
    }

    /**
     * 讲稿用的每页大纲上下文（不论大纲是否已确认）：页序 → {@code {chapter?, goal?, points?,
     * seconds?}}，只含有值的键，按固定顺序；没有大纲或本页没有任何项时不含该页。
     */
    static Map<Integer, Map<String, Object>> pageContexts(Map<String, Object> snapshot) {
        var outline = rootOutline(snapshot);
        var chapterOf = new HashMap<Integer, String>();
        if (outline.get("chapters") instanceof List<?> chapters) {
            for (var chapter : chapters) {
                if (chapter instanceof Map<?, ?> map
                        && map.get("title") instanceof String title
                        && !title.isBlank()
                        && map.get("pages") instanceof List<?> pages) {
                    for (var index : pages) {
                        if (index instanceof Number number) {
                            chapterOf.putIfAbsent(number.intValue(), title.strip());
                        }
                    }
                }
            }
        }
        var byPage = new HashMap<Integer, Map<?, ?>>();
        if (outline.get("pages") instanceof List<?> pages) {
            for (var page : pages) {
                if (page instanceof Map<?, ?> map && map.get("index") instanceof Number index) {
                    byPage.putIfAbsent(index.intValue(), map);
                }
            }
        }
        var indexes = new TreeSet<Integer>(chapterOf.keySet());
        indexes.addAll(byPage.keySet());
        var contexts = new HashMap<Integer, Map<String, Object>>();
        for (var index : indexes) {
            var entry = new LinkedHashMap<String, Object>();
            if (chapterOf.containsKey(index)) {
                entry.put("chapter", chapterOf.get(index));
            }
            var page = byPage.getOrDefault(index, Map.of());
            if (page.get("goal") instanceof String goal && !goal.isBlank()) {
                entry.put("goal", goal.strip());
            }
            var points = points(page.get("points"));
            if (!points.isEmpty()) {
                entry.put("points", points);
            }
            if (page.get("seconds") instanceof Number seconds && seconds.intValue() > 0) {
                entry.put("seconds", seconds.intValue());
            }
            if (!entry.isEmpty()) {
                contexts.put(index, entry);
            }
        }
        return contexts;
    }

    private static List<Map<String, Object>> chaptersToList(List<Chapter> chapters) {
        var list = new ArrayList<Map<String, Object>>();
        for (var chapter : chapters) {
            var entry = new LinkedHashMap<String, Object>();
            entry.put("title", chapter.title());
            entry.put("pages", chapter.pages());
            list.add(entry);
        }
        return list;
    }

    private static List<Chapter> chaptersOf(Object value) {
        var chapters = new ArrayList<Chapter>();
        if (value instanceof List<?> list) {
            for (var item : list) {
                if (item instanceof Map<?, ?> map) {
                    var pages = new ArrayList<Integer>();
                    if (map.get("pages") instanceof List<?> raw) {
                        raw.forEach(
                                index -> {
                                    if (index instanceof Number number) {
                                        pages.add(number.intValue());
                                    }
                                });
                    }
                    chapters.add(new Chapter(stringOf(map.get("title")), List.copyOf(pages)));
                }
            }
        }
        return chapters;
    }

    private static List<PageOutline> pagesOf(Object value) {
        var pages = new ArrayList<PageOutline>();
        if (value instanceof List<?> list) {
            for (var item : list) {
                if (item instanceof Map<?, ?> map && map.get("index") instanceof Number index) {
                    pages.add(
                            new PageOutline(
                                    index.intValue(),
                                    stringOf(map.get("goal")),
                                    points(map.get("points")),
                                    map.get("seconds") instanceof Number seconds
                                            ? (int) Math.round(seconds.doubleValue())
                                            : null));
                }
            }
        }
        return pages;
    }

    /** 要点：去空白、丢空项、每条截断到 {@value #MAX_POINT} 字、至多 {@value #MAX_POINTS} 条。 */
    private static List<String> points(Object value) {
        var points = new ArrayList<String>();
        if (value instanceof List<?> list) {
            for (var item : list) {
                if (points.size() >= MAX_POINTS) {
                    break;
                }
                var point = limit(item == null ? null : item.toString(), MAX_POINT);
                if (!point.isEmpty()) {
                    points.add(point);
                }
            }
        }
        return List.copyOf(points);
    }

    /** 建议时长：缺失时取默认值，限定在 {@value #MIN_SECONDS}～{@value #MAX_SECONDS} 秒。 */
    private static int seconds(Integer value, int defaultSeconds) {
        return Math.clamp(value == null ? defaultSeconds : value, MIN_SECONDS, MAX_SECONDS);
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

    /** 页序列表的说明，如「3、5」；offset 为 1 时按显示页码。 */
    private static String join(Iterable<Integer> indexes, int offset) {
        var parts = new ArrayList<String>();
        indexes.forEach(index -> parts.add(String.valueOf(index + offset)));
        return String.join("、", parts);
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
