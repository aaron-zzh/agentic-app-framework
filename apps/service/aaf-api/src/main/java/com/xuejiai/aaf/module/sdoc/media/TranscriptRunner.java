package com.xuejiai.aaf.module.sdoc.media;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.UnaryOperator;

import org.springframework.ai.chat.messages.Message;
import org.springframework.ai.chat.messages.SystemMessage;
import org.springframework.ai.chat.messages.UserMessage;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import com.xuejiai.aaf.common.exception.BusinessException;
import com.xuejiai.aaf.common.exception.GlobalErrorCode;
import com.xuejiai.aaf.common.util.JsonUtils;
import com.xuejiai.aaf.framework.intelligent.ai.chat.ResilientChatService;
import com.xuejiai.aaf.module.sdoc.job.SdocJobContext;
import com.xuejiai.aaf.module.sdoc.job.SdocJobKind;
import com.xuejiai.aaf.module.sdoc.job.SdocJobOutcome;
import com.xuejiai.aaf.module.sdoc.job.SdocJobRunner;

import lombok.extern.slf4j.Slf4j;

/**
 * 起草讲稿执行器（{@link SdocJobKind#TRANSCRIPT}，AAF-144 #14402）。
 *
 * <p>按页分批（{@value #BATCH_SIZE} 页一批）调对话模型：每页只送本页提取的文字，另附演示标题、章节大纲（各页标题）与上一页讲稿摘要；模型按页序输出 JSON。
 * 每页记 {@code transcriptMeta.inputHash = hash(页标题 + 页文字 + 提示词版本 + 模型)}，未变的页跳过；{@code source = manual}
 * 的页（用户手改过）除非 force 不覆盖。写入讲稿后按字数估算句子时间（{@code timing = estimated}），句子文本未变的 cue 保留 id、停顿与句子音频，变了的去掉旧音频；整页音频作废，数字人标过期。
 *
 * <p>模型默认走系统默认对话模型，可用 {@code aaf.sdoc.transcript.model} 单独指定（ai_model 的 model_id）。
 */
@Slf4j
@Component
public class TranscriptRunner implements SdocJobRunner {

    static final int BATCH_SIZE = 5;
    static final String PROMPT_VERSION = "1";
    static final String SOURCE_AI = "ai";
    static final String SOURCE_MANUAL = "manual";
    private static final int MAX_PAGE_TEXT = 2000;
    private static final int MAX_SUMMARY = 120;
    private static final int MAX_OUTLINE = 60;

    /** 提示词（版本 {@value #PROMPT_VERSION}）；改动内容时须同时改版本号，使已生成的页按新提示词重做。 */
    static final String SYSTEM_PROMPT =
            """
            你是课件讲解稿撰写助手。用户会给出一份演示的标题、章节大纲，以及若干页的页序、页标题、页上提取的文字和上一页讲稿摘要。
            请为每一页写一段讲解稿：
            - 面向听众口语化讲述，自然衔接上一页，不要逐字朗读页面文字，不要编造页面之外的事实；
            - 每页 2～6 句，每句以句号、问号或叹号结尾，不用列表、不用 Markdown；
            - 页面几乎没有文字时，根据页标题和上下文写一两句过渡。
            只输出一个 JSON 对象：键为页序（字符串），值为该页讲稿文本。不要输出任何解释或代码块标记。
            """;

    private final ResilientChatService chatService;
    private final SdocMediaWriter writer;
    private final String modelId;

    public TranscriptRunner(
            ResilientChatService chatService,
            SdocMediaWriter writer,
            @Value("${aaf.sdoc.transcript.model:}") String modelId) {
        this.chatService = chatService;
        this.writer = writer;
        this.modelId = modelId == null || modelId.isBlank() ? null : modelId.trim();
    }

    @Override
    public String kind() {
        return SdocJobKind.TRANSCRIPT;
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
        var warnings = new ArrayList<String>();
        var snapshot = writer.snapshot(context);
        var all = PresentationPages.read(snapshot);
        var selected = SdocMediaWriter.selectedPages(all, input, warnings);
        var modelToken = modelId == null ? "default" : modelId;

        // 挑出需要起草的页
        var todo = new ArrayList<PresentationPages.Page>();
        var hashes = new HashMap<String, String>();
        for (var page : selected) {
            var meta = mapOf(page.narration().get("transcriptMeta"));
            if (!force && SOURCE_MANUAL.equals(meta.get("source"))) {
                warnings.add(SdocMediaWriter.label(page) + "的讲稿是手动编写的，未覆盖");
                continue;
            }
            if (isBlank(page.title()) && isBlank(page.text())) {
                warnings.add(SdocMediaWriter.label(page) + "没有可提取的文字，已跳过");
                continue;
            }
            var inputHash = NarrationText.hash(page.title(), page.text(), PROMPT_VERSION, modelToken);
            if (!force
                    && inputHash.equals(meta.get("inputHash"))
                    && !isBlank(stringOf(page.narration().get("transcript")))) {
                continue;
            }
            hashes.put(page.narrationId(), inputHash);
            todo.add(page);
        }

        // 分批起草
        var outline = outlineOf(all);
        var docTitle = stringOf(snapshot.get("title"));
        var generated = new LinkedHashMap<Integer, String>();
        for (var start = 0; start < todo.size(); start += BATCH_SIZE) {
            var batch = todo.subList(start, Math.min(todo.size(), start + BATCH_SIZE));
            context.progress(start, todo.size(), "起草讲稿 第 %d/%d 页".formatted(start + 1, todo.size()));
            var drafts = draft(job.ownerId(), docTitle, outline, batch, all, generated);
            for (var page : batch) {
                var transcript = drafts.get(page.index());
                if (isBlank(transcript)) {
                    warnings.add(SdocMediaWriter.label(page) + "的讲稿生成失败，已跳过");
                } else {
                    generated.put(page.index(), transcript.strip());
                }
            }
        }
        context.progress(todo.size(), todo.size() + 1, "保存");

        // 写入
        var updates = new LinkedHashMap<String, UnaryOperator<Map<String, Object>>>();
        var labels = new LinkedHashMap<String, String>();
        for (var page : todo) {
            var transcript = generated.get(page.index());
            if (transcript == null) {
                continue;
            }
            var inputHash = hashes.get(page.narrationId());
            labels.put(page.narrationId(), SdocMediaWriter.label(page));
            updates.put(
                    page.narrationId(),
                    data -> {
                        var latestMeta = mapOf(data.get("transcriptMeta"));
                        if (!force && SOURCE_MANUAL.equals(latestMeta.get("source"))) {
                            warnings.add(SdocMediaWriter.label(page) + "的讲稿在生成期间被手动修改，未覆盖");
                            return data;
                        }
                        return applyTranscript(data, transcript, inputHash, modelToken, page.narrationId());
                    });
        }
        var written = writer.save(context, String.valueOf(input.get("target")), updates, labels, warnings);
        var result = new LinkedHashMap<String, Object>(context.result());
        result.put("pages", generated.size());
        if (written.versionNo() != null) {
            result.put("versionNo", written.versionNo());
        }
        log.info("起草讲稿完成 job={} 页数={} 版本={}", job.uid(), generated.size(), written.versionNo());
        return new SdocJobOutcome(written.docId(), result, Map.of("warnings", warnings));
    }

    /**
     * 写讲稿：transcript、transcriptMeta、按字数估算的 cues、timing；整页音频作废，数字人标过期。
     *
     * <p>新句子与旧 cue 按文本对齐（各取第一个未用的同文本 cue）：对上的保留 id、停顿与句子音频；对不上的生成新 id，不带音频。
     */
    static Map<String, Object> applyTranscript(
            Map<String, Object> data, String transcript, String inputHash, String model, String narrationId) {
        data.put("transcript", transcript);
        var meta = new LinkedHashMap<String, Object>();
        meta.put("source", SOURCE_AI);
        meta.put("inputHash", inputHash);
        meta.put("promptVersion", PROMPT_VERSION);
        meta.put("model", model);
        data.put("transcriptMeta", meta);
        data.put("cues", mergeCues(listOf(data.get("cues")), NarrationText.estimateCues(transcript, narrationId), narrationId));
        data.put("timing", "estimated");
        data.remove("audio");
        data.remove("audioHash");
        if (data.get("avatar") instanceof Map<?, ?> avatar) {
            var copy = PresentationPages.copy(avatar);
            copy.put("stale", Boolean.TRUE);
            data.put("avatar", copy);
        }
        return data;
    }

    /** 新估算的 cue 与旧 cue 对齐，见 {@link #applyTranscript}。 */
    static List<Map<String, Object>> mergeCues(
            List<Map<String, Object>> oldCues, List<Map<String, Object>> estimated, String narrationId) {
        var used = new boolean[oldCues.size()];
        var ids = new HashSet<String>();
        oldCues.forEach(cue -> ids.add(stringOf(cue.get("id"))));
        var counter = 0;
        var merged = new ArrayList<Map<String, Object>>(estimated.size());
        for (var cue : estimated) {
            var text = stringOf(cue.get("text"));
            var match = -1;
            for (var i = 0; i < oldCues.size(); i++) {
                if (!used[i] && text.equals(stringOf(oldCues.get(i).get("text")))) {
                    match = i;
                    break;
                }
            }
            var next = new LinkedHashMap<String, Object>(cue);
            if (match >= 0) {
                used[match] = true;
                var old = oldCues.get(match);
                next.put("id", old.get("id"));
                if (old.get("pauseMs") != null) {
                    next.put("pauseMs", old.get("pauseMs"));
                }
                if (old.get("audio") != null) {
                    next.put("audio", old.get("audio"));
                }
            } else {
                String id;
                do {
                    id = narrationId + "-c" + (++counter);
                } while (ids.contains(id));
                ids.add(id);
                next.put("id", id);
            }
            merged.add(next);
        }
        return merged;
    }

    /** 调模型起草一批页；解析失败时返回空 Map（各页记入报告）。 */
    private Map<Integer, String> draft(
            long ownerId,
            String docTitle,
            List<String> outline,
            List<PresentationPages.Page> batch,
            List<PresentationPages.Page> all,
            Map<Integer, String> generated) {
        var pages = new ArrayList<Map<String, Object>>();
        for (var page : batch) {
            var item = new LinkedHashMap<String, Object>();
            item.put("index", page.index());
            item.put("title", page.title() == null ? "" : page.title());
            item.put("text", truncate(page.text(), MAX_PAGE_TEXT));
            var summary = previousSummary(page.index(), all, generated);
            if (summary != null) {
                item.put("previousSummary", summary);
            }
            pages.add(item);
        }
        var request = new LinkedHashMap<String, Object>();
        request.put("title", docTitle == null ? "" : docTitle);
        request.put("outline", outline);
        request.put("pages", pages);
        var messages =
                List.<Message>of(new SystemMessage(SYSTEM_PROMPT), new UserMessage(JsonUtils.toJsonString(request)));
        String content;
        try {
            var response = chatService.call(messages, modelId, ownerId);
            content = response.getResult().getOutput().getText();
        } catch (BusinessException business) {
            throw business;
        } catch (RuntimeException failure) {
            log.warn("起草讲稿调用模型失败: {}", failure.getMessage(), failure);
            throw new BusinessException(GlobalErrorCode.INTERNAL_SERVER_ERROR, "起草讲稿失败：模型调用出错，请稍后重试");
        }
        return parseDrafts(content);
    }

    /** 解析模型输出：去掉代码块标记，取第一个 { 到最后一个 }；键为页序。 */
    static Map<Integer, String> parseDrafts(String content) {
        var result = new HashMap<Integer, String>();
        if (content == null) {
            return result;
        }
        var json = content.strip();
        var start = json.indexOf('{');
        var end = json.lastIndexOf('}');
        if (start < 0 || end <= start) {
            return result;
        }
        try {
            var parsed = JsonUtils.parseObject(json.substring(start, end + 1), Map.class);
            if (parsed != null) {
                ((Map<?, ?>) parsed)
                        .forEach(
                                (key, value) -> {
                                    try {
                                        var index = Integer.parseInt(String.valueOf(key).trim());
                                        if (value instanceof String text && !text.isBlank()) {
                                            result.put(index, text);
                                        }
                                    } catch (NumberFormatException ignored) {
                                        // 不是页序的键忽略
                                    }
                                });
            }
        } catch (RuntimeException invalid) {
            log.warn("讲稿 JSON 解析失败: {}", invalid.getMessage());
        }
        return result;
    }

    /** 上一页讲稿摘要：本次已生成的优先，否则取已有讲稿；截断。 */
    private static String previousSummary(
            int index, List<PresentationPages.Page> all, Map<Integer, String> generated) {
        if (index <= 0) {
            return null;
        }
        var text = generated.get(index - 1);
        if (text == null && index - 1 < all.size()) {
            text = stringOf(all.get(index - 1).narration().get("transcript"));
        }
        return isBlank(text) ? null : truncate(text, MAX_SUMMARY);
    }

    /** 章节大纲：各页标题（无标题为「第 N 页」），过多时截断。 */
    private static List<String> outlineOf(List<PresentationPages.Page> all) {
        var outline = new ArrayList<String>();
        for (var page : all) {
            if (outline.size() >= MAX_OUTLINE) {
                outline.add("……");
                break;
            }
            outline.add((page.index() + 1) + ". " + (isBlank(page.title()) ? "（无标题）" : page.title().strip()));
        }
        return outline;
    }

    static List<Map<String, Object>> listOf(Object value) {
        var list = new ArrayList<Map<String, Object>>();
        if (value instanceof List<?> items) {
            for (var item : items) {
                if (item instanceof Map<?, ?> map) {
                    list.add(PresentationPages.copy(map));
                }
            }
        }
        return list;
    }

    static Map<?, ?> mapOf(Object value) {
        return value instanceof Map<?, ?> map ? map : Map.of();
    }

    private static String truncate(String text, int max) {
        if (text == null) {
            return "";
        }
        return text.length() <= max ? text : text.substring(0, max) + "…";
    }

    private static boolean isBlank(String value) {
        return value == null || value.isBlank();
    }

    private static String stringOf(Object value) {
        return value == null ? "" : value.toString();
    }
}
