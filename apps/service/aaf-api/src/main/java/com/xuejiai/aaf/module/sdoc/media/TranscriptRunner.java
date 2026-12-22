package com.xuejiai.aaf.module.sdoc.media;

import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.UnaryOperator;

import org.springframework.stereotype.Component;

import com.xuejiai.aaf.common.exception.BusinessException;
import com.xuejiai.aaf.common.exception.GlobalErrorCode;
import com.xuejiai.aaf.common.util.JsonUtils;
import com.xuejiai.aaf.framework.intelligent.agent.port.SkillCatalogPort;
import com.xuejiai.aaf.framework.intelligent.assistant.application.AssistantCommand;
import com.xuejiai.aaf.framework.intelligent.assistant.application.AssistantInvocation;
import com.xuejiai.aaf.framework.intelligent.assistant.application.InputAttachment;
import com.xuejiai.aaf.framework.intelligent.assistant.application.InvocationProfile;
import com.xuejiai.aaf.framework.intelligent.assistant.model.AssistantDefinition;
import com.xuejiai.aaf.framework.intelligent.assistant.model.CompletionCriteria;
import com.xuejiai.aaf.framework.intelligent.assistant.model.ExecutionIntent;
import com.xuejiai.aaf.framework.intelligent.assistant.model.InvocationPolicy;
import com.xuejiai.aaf.framework.intelligent.assistant.model.TaskModelSelection;
import com.xuejiai.aaf.framework.intelligent.assistant.port.AssistantCommandPort;
import com.xuejiai.aaf.framework.intelligent.assistant.port.AssistantDefinitionPort;
import com.xuejiai.aaf.framework.intelligent.cognition.model.MemoryRecord.MemorySubject;
import com.xuejiai.aaf.framework.intelligent.cognition.model.MemoryRecord.SubjectKind;
import com.xuejiai.aaf.framework.intelligent.shared.event.ExecutionEvent.ControlMode;
import com.xuejiai.aaf.framework.intelligent.shared.event.ExecutionEvent.ExecutionEventStatus;
import com.xuejiai.aaf.framework.intelligent.shared.event.ExecutionEventReducer;
import com.xuejiai.aaf.framework.intelligent.shared.id.StableId.AssistantId;
import com.xuejiai.aaf.framework.intelligent.shared.id.StableId.ConversationId;
import com.xuejiai.aaf.framework.intelligent.shared.id.StableId.CorrelationId;
import com.xuejiai.aaf.framework.intelligent.shared.id.StableId.ExecutionId;
import com.xuejiai.aaf.framework.intelligent.shared.id.StableId.IdempotencyKey;
import com.xuejiai.aaf.framework.intelligent.shared.id.StableId.RunId;
import com.xuejiai.aaf.framework.intelligent.shared.id.StableId.SessionId;
import com.xuejiai.aaf.framework.intelligent.shared.id.StableId.TenantId;
import com.xuejiai.aaf.framework.intelligent.shared.id.StableId.UserId;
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
 * 起草讲稿执行器（{@link SdocJobKind#TRANSCRIPT}，AAF-144 #14402 / #14410）。
 *
 * <p>讲稿由助理生成：按页分批（{@value #BATCH_SIZE} 页一批）调用助理，固定激活内置技能 {@value #SKILL_KEY}、不读写记忆、不开工具；附件为各页页面图（长边
 * {@value #IMAGE_LONG_SIDE} 的 PNG，存为平台文件后给短时访问地址），文本为演示的课程设定段落（#14414，见 {@link
 * CourseSettings#promptBlock()}）、演示标题、章节大纲、各页标题与文字、本页大纲（#14415：所在章节、目标、要点，建议时长作为本页篇幅目标，见 {@link
 * OutlineRunner#pageContexts}）、上一页讲稿摘要与附加要求。助理优先用任务所选数字人（未选时为课程设定中的讲解数字人）关联的助理（须为本人维护）， 否则用本人默认助理。
 *
 * <p>每页记 {@code transcriptMeta.inputHash = hash(页标题 + 页文字 + 页面图 + 技能版本 + 助理与修订 + 附加要求 + 课程设定段落 +
 * 本页大纲)}，未变的页跳过；{@code source = manual} 的页（用户手改过）除非 force 不覆盖。写入讲稿后按字数估算句子时间（{@code timing =
 * estimated}），句子文本未变的 cue 保留 id、停顿与句子音频，变了的去掉旧音频；整页音频作废，数字人标过期。
 *
 * <p>讲稿自检（#14416）：技能每页可返回风险（{@link #RISK_CODES}），存于 {@code
 * transcriptMeta.risks}；重新生成的页审核状态回到待审核（{@code review = {status: pending}}），未重新生成的页不动；一键生成（任务输入
 * {@code autoApprove}，#14419）时无风险且不超时的页直接通过（{@link ReviewState#afterDraft}）。超时不存储，读时推算（{@link
 * ReviewState}）。
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class TranscriptRunner implements SdocJobRunner {

    static final int BATCH_SIZE = 3;
    static final String SKILL_KEY = "builtin-sdoc-transcript";
    static final String SOURCE_AI = "ai";
    static final String SOURCE_MANUAL = "manual";
    static final int IMAGE_LONG_SIDE = 1024;
    private static final String IMAGE_MIME = "image/png";
    private static final Duration IMAGE_URL_EXPIRY = Duration.ofHours(1);
    private static final Duration BATCH_TIMEOUT = Duration.ofMinutes(5);
    private static final int MAX_PAGE_TEXT = 2000;
    private static final int MAX_SUMMARY = 120;
    private static final int MAX_OUTLINE = 60;

    /** 技能可标记的风险（#14416）；超时 OVERTIME 不由 AI 标记，读时按字数推算（见 {@link ReviewState#overtime}）。 */
    static final Set<String> RISK_CODES = Set.of("FABRICATION", "UNREADABLE", "JARGON", "ABRUPT");

    static final int MAX_RISK_NOTE = 40;

    private final SdocMediaWriter writer;
    private final SlidePageImages slideImages;
    private final FileStoragePort fileStorage;
    private final AssistantCommandPort assistants;
    private final AssistantDefinitionPort assistantDefinitions;
    private final SkillCatalogPort skills;
    private final DigitalHumanVideoApi digitalHumans;

    /** 讲稿元数据：生成所用技能与助理。 */
    record DraftMeta(String skill, int skillVersion, String assistantId, long assistantRevision) {}

    /**
     * 技能为一页返回的讲稿与风险（#14416）。
     *
     * @param risks {@code {code, note}}，只含 {@link #RISK_CODES}，按 code 去重；没有时为空列表
     */
    record Draft(String transcript, List<Map<String, Object>> risks) {}

    /** 待起草的页与其页面图、本页大纲（没有时为空）。 */
    private record Todo(
            PresentationPages.Page page,
            byte[] image,
            String inputHash,
            Map<String, Object> outline) {}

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
        var instruction = stringOf(input.get("instruction")).strip();
        var docRef = String.valueOf(input.get("target"));
        var warnings = new ArrayList<String>();
        var snapshot = writer.snapshot(context);
        var all = PresentationPages.read(snapshot);
        var selected = SdocMediaWriter.selectedPages(all, input, warnings);
        var course = CourseSettings.read(snapshot);
        var coursePrompt = course.promptBlock();
        // 大纲（#14415，不论是否已确认）：每页的章节、目标、要点与建议时长
        var outlineContexts = OutlineRunner.pageContexts(snapshot);
        var assistant =
                resolveAssistant(job, input, course, digitalHumans, assistantDefinitions, "起草讲稿");
        var skillVersion =
                skills.findByCode(SKILL_KEY)
                        .map(skill -> skill.version().version())
                        .orElseThrow(
                                () ->
                                        new BusinessException(
                                                GlobalErrorCode.INTERNAL_SERVER_ERROR,
                                                "内置技能「课件讲稿」未安装"));
        var meta =
                new DraftMeta(
                        SKILL_KEY,
                        skillVersion,
                        assistant.assistantId().value(),
                        assistant.version().value());

        // 挑出需要起草的页（页面图参与哈希，须先渲染）
        var todo = new ArrayList<Todo>();
        context.progress(0, selected.size() + 1, "渲染页面图");
        try (var images = slideImages.open(snapshot, Set.of(job.ownerId()), IMAGE_LONG_SIDE)) {
            for (var page : selected) {
                var transcriptMeta = mapOf(page.narration().get("transcriptMeta"));
                if (!force && SOURCE_MANUAL.equals(transcriptMeta.get("source"))) {
                    warnings.add(SdocMediaWriter.label(page) + "的讲稿是手动编写的，未覆盖");
                    continue;
                }
                var image = images.png(page.index(), new ArrayList<>());
                var hashParts =
                        new ArrayList<Object>(
                                Arrays.asList(
                                        page.title(),
                                        page.text(),
                                        NarrationText.hashBytes(image),
                                        meta.skill(),
                                        meta.skillVersion(),
                                        meta.assistantId(),
                                        meta.assistantRevision(),
                                        instruction));
                // 课程设定段落只在设了时参与，没有课程设定的演示哈希不变（#14414）
                if (!coursePrompt.isEmpty()) {
                    hashParts.add(coursePrompt);
                }
                // 本页大纲只在有时参与，没有大纲的演示哈希不变（#14415）
                var pageOutline = outlineContexts.get(page.index());
                if (pageOutline != null) {
                    hashParts.add(JsonUtils.toJsonString(pageOutline));
                }
                var inputHash = NarrationText.hash(hashParts.toArray());
                if (!force
                        && inputHash.equals(transcriptMeta.get("inputHash"))
                        && !isBlank(stringOf(page.narration().get("transcript")))) {
                    continue;
                }
                todo.add(new Todo(page, image, inputHash, pageOutline));
            }
        }

        // 分批起草
        var outline = outlineOf(all);
        var docTitle = stringOf(snapshot.get("title"));
        var generated = new LinkedHashMap<Integer, String>();
        var risks = new HashMap<Integer, List<Map<String, Object>>>();
        String lastFailure = null;
        for (var start = 0; start < todo.size(); start += BATCH_SIZE) {
            context.checkCancelled();
            var batch = todo.subList(start, Math.min(todo.size(), start + BATCH_SIZE));
            context.progress(
                    start, todo.size() + 1, "起草讲稿 第 %d/%d 页".formatted(start + 1, todo.size()));
            Map<Integer, Draft> drafts;
            try {
                drafts =
                        draft(
                                job,
                                assistant,
                                docRef,
                                docTitle,
                                outline,
                                coursePrompt,
                                instruction,
                                batch,
                                all,
                                generated,
                                start);
            } catch (BusinessException failure) {
                lastFailure = failure.getMessage();
                log.warn("起草讲稿一批失败 job={} 起始={}: {}", job.uid(), start, lastFailure);
                drafts = Map.of();
            }
            for (var item : batch) {
                var draft = drafts.get(item.page().index());
                if (draft == null || isBlank(draft.transcript())) {
                    warnings.add(SdocMediaWriter.label(item.page()) + "的讲稿生成失败，已跳过");
                } else {
                    generated.put(item.page().index(), draft.transcript().strip());
                    risks.put(item.page().index(), draft.risks());
                }
            }
        }
        if (!todo.isEmpty() && generated.isEmpty()) {
            throw new BusinessException(
                    GlobalErrorCode.INTERNAL_SERVER_ERROR,
                    "起草讲稿失败" + (lastFailure == null ? "：助理没有返回可用的讲稿" : "：" + lastFailure));
        }
        context.progress(todo.size(), todo.size() + 1, "保存");

        // 写入；一键生成时无风险且不超时的页自动通过（#14419）
        var autoApprove = Boolean.TRUE.equals(input.get("autoApprove"));
        var now = Instant.now();
        var autoApproved = new HashSet<Integer>();
        var updates = new LinkedHashMap<String, UnaryOperator<Map<String, Object>>>();
        var labels = new LinkedHashMap<String, String>();
        for (var item : todo) {
            var page = item.page();
            var transcript = generated.get(page.index());
            if (transcript == null) {
                continue;
            }
            labels.put(page.narrationId(), SdocMediaWriter.label(page));
            updates.put(
                    page.narrationId(),
                    data -> {
                        var latestMeta = mapOf(data.get("transcriptMeta"));
                        if (!force && SOURCE_MANUAL.equals(latestMeta.get("source"))) {
                            warnings.add(SdocMediaWriter.label(page) + "的讲稿在生成期间被手动修改，未覆盖");
                            return data;
                        }
                        var pageRisks = risks.getOrDefault(page.index(), List.of());
                        var applied =
                                applyTranscript(
                                        data,
                                        transcript,
                                        pageRisks,
                                        item.inputHash(),
                                        meta,
                                        page.narrationId());
                        var review =
                                ReviewState.afterDraft(
                                        transcript,
                                        pageRisks,
                                        autoApprove,
                                        ReviewState.rate(applied, course),
                                        ReviewState.targetSeconds(item.outline(), course),
                                        now);
                        applied.put(ReviewState.KEY, review);
                        if (ReviewState.APPROVED.equals(review.get("status"))) {
                            autoApproved.add(page.index());
                        }
                        return applied;
                    });
        }
        var written = writer.save(context, docRef, updates, labels, warnings);
        var result = new LinkedHashMap<String, Object>(context.result());
        result.put("pages", generated.size());
        if (autoApprove) {
            result.put("autoApproved", autoApproved.size());
        }
        result.put("assistantId", meta.assistantId());
        result.put("assistantRevision", meta.assistantRevision());
        if (written.versionNo() != null) {
            result.put("versionNo", written.versionNo());
        }
        log.info(
                "起草讲稿完成 job={} 助理={}@{} 页数={} 版本={}",
                job.uid(),
                meta.assistantId(),
                meta.assistantRevision(),
                generated.size(),
                written.versionNo());
        return new SdocJobOutcome(written.docId(), result, Map.of("warnings", warnings));
    }

    /**
     * 讲稿、大纲任务所用的助理：任务所选数字人（未选时为课程设定中的讲解数字人）关联的助理（已发布、由本人维护），否则本人默认助理（大纲 #14415 同用）。
     *
     * @param purpose 用途，用于报错，如「起草讲稿」
     * @throws BusinessException 都不可用
     */
    static AssistantDefinition resolveAssistant(
            SdocJobRow job,
            Map<String, Object> input,
            CourseSettings course,
            DigitalHumanVideoApi digitalHumans,
            AssistantDefinitionPort assistantDefinitions,
            String purpose) {
        if (job.orgId() == null) {
            throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "任务缺少组织，无法调用助理");
        }
        var tenantId = new TenantId(job.orgId().toString());
        var owner = Long.toString(job.ownerId());
        var inputDigitalHumanId = stringOf(input.get("digitalHumanId"));
        var digitalHumanId =
                SdocMediaService.digitalHumanIdOf(
                        isBlank(inputDigitalHumanId)
                                ? course.digitalHumanId()
                                : inputDigitalHumanId);
        if (digitalHumanId != null) {
            var linked =
                    digitalHumans
                            .linkedAssistantCode(digitalHumanId)
                            .flatMap(
                                    code ->
                                            assistantDefinitions.findById(
                                                    tenantId, new AssistantId(code)));
            if (linked.isPresent() && linkedUsable(linked.get(), owner)) {
                return linked.get();
            }
            log.info("数字人 {} 没有本人可用的关联助理，改用本人默认助理 job={}", digitalHumanId, job.uid());
        }
        return assistantDefinitions
                .findDefaultForUser(tenantId, new UserId(owner))
                .filter(
                        definition ->
                                definition.lifecycle() == AssistantDefinition.Lifecycle.PUBLISHED)
                .orElseThrow(
                        () ->
                                new BusinessException(
                                        GlobalErrorCode.BAD_REQUEST, "没有可用的助理来" + purpose));
    }

    /** 关联助理可用：已发布、非系统模板、由任务所有者维护（与助理执行入口的显式指定规则一致）。 */
    static boolean linkedUsable(AssistantDefinition definition, String ownerId) {
        return definition.lifecycle() == AssistantDefinition.Lifecycle.PUBLISHED
                && definition.ownership() != AssistantDefinition.TemplateOwnership.SYSTEM_MANAGED
                && ownerId.equals(definition.maintainer());
    }

    /** 调助理起草一批页；助理未完成时抛业务异常，输出解析失败时返回空 Map（各页记入报告）。 */
    private Map<Integer, Draft> draft(
            SdocJobRow job,
            AssistantDefinition assistant,
            String docRef,
            String docTitle,
            List<String> outline,
            String coursePrompt,
            String instruction,
            List<Todo> batch,
            List<PresentationPages.Page> all,
            Map<Integer, String> generated,
            int batchStart) {
        var pages = new ArrayList<Map<String, Object>>();
        var attachments = new ArrayList<InputAttachment>();
        var withOutline = false;
        for (var item : batch) {
            var page = item.page();
            var entry = new LinkedHashMap<String, Object>();
            entry.put("index", page.index());
            entry.put("title", page.title() == null ? "" : page.title());
            entry.put("text", truncate(page.text(), MAX_PAGE_TEXT));
            var summary = previousSummary(page.index(), all, generated);
            if (summary != null) {
                entry.put("previousSummary", summary);
            }
            // 本页大纲：章节、目标、要点；建议时长作为本页篇幅目标，取代课程设定的单页时长（#14415）
            var pageOutline = item.outline();
            if (pageOutline != null) {
                withOutline = true;
                pageOutline.forEach(
                        (key, value) ->
                                entry.put("seconds".equals(key) ? "targetSeconds" : key, value));
            }
            pages.add(entry);
            attachments.add(
                    new InputAttachment(
                            IMAGE_MIME,
                            imageUrl(fileStorage, job, "transcript", docRef, item.image()),
                            SdocMediaWriter.label(page)));
        }
        var request = new LinkedHashMap<String, Object>();
        request.put("title", docTitle == null ? "" : docTitle);
        request.put("outline", outline);
        if (!instruction.isEmpty()) {
            request.put("instruction", instruction);
        }
        request.put("pages", pages);
        // 课程设定段落放在页面数据之前（#14414）
        var text =
                "请按「课件讲稿」技能为下列页面写讲稿。附件依次是 pages 中各页的页面图。\n"
                        + (withOutline
                                ? "带 goal、points 的页按其所在章节 chapter、本页目标与要点讲解，篇幅以本页 targetSeconds（秒）为准。\n"
                                : "")
                        + (coursePrompt.isEmpty() ? "" : coursePrompt + "\n")
                        + JsonUtils.toJsonString(request);
        var key = "%s:%d:%d".formatted(job.uid(), job.attempt(), batchStart);
        var command =
                command(
                        SKILL_KEY,
                        "sdoc-transcript",
                        job,
                        assistant,
                        text,
                        InputAttachment.toAgentAttachments(attachments),
                        key);
        return parseDrafts(resultText(assistants, command, BATCH_TIMEOUT));
    }

    /**
     * 执行直答命令并取最终文本。
     *
     * @throws BusinessException 助理没有响应或未完成
     */
    static String resultText(
            AssistantCommandPort assistants, AssistantCommand command, Duration timeout) {
        var events = assistants.execute(command).collectList().block(timeout);
        if (events == null || events.isEmpty()) {
            throw new BusinessException(GlobalErrorCode.INTERNAL_SERVER_ERROR, "助理没有响应");
        }
        var state = ExecutionEventReducer.reduce(events);
        if (!state.terminal() || state.status() != ExecutionEventStatus.COMPLETED) {
            throw new BusinessException(
                    GlobalErrorCode.INTERNAL_SERVER_ERROR, "助理未完成（" + state.status() + "）");
        }
        return state.resultText();
    }

    /**
     * 页面图存为平台文件并给短时访问地址（云存储为签名地址，本地存储为 data URL）。
     *
     * @param folder 存放目录，如 transcript、outline
     */
    static String imageUrl(
            FileStoragePort fileStorage,
            SdocJobRow job,
            String folder,
            String docRef,
            byte[] image) {
        var stored =
                fileStorage.uploadFromBytes(
                        image,
                        "sdoc/%s/%s/%s.png"
                                .formatted(folder, docRef, NarrationText.hashBytes(image)),
                        IMAGE_MIME,
                        job.ownerId());
        return fileStorage.prepareExternalAccessByKey(stored.key(), IMAGE_URL_EXPIRY);
    }

    /**
     * 无 Task 的直答命令：只读、固定技能、不读写记忆、不开工具。
     *
     * @param skillKey 固定激活的技能
     * @param namespace 执行标识的命名空间，如 sdoc-transcript
     */
    static AssistantCommand command(
            String skillKey,
            String namespace,
            SdocJobRow job,
            AssistantDefinition assistant,
            String text,
            List<com.xuejiai.aaf.framework.intelligent.agent.model.AgentMessage.Attachment>
                    attachments,
            String key) {
        var tenantId = new TenantId(job.orgId().toString());
        var userId = new UserId(Long.toString(job.ownerId()));
        var profile =
                new InvocationProfile(
                        skillKey,
                        AssistantInvocation.MemoryMode.DISABLED,
                        InvocationPolicy.COORDINATOR,
                        attachments,
                        ExecutionIntent.conversationalAuto(job.workspaceId(), null),
                        InvocationProfile.ContextPlan.empty(),
                        InvocationProfile.AgentKind.COORDINATOR,
                        "coordinator",
                        assistant.version().value(),
                        true,
                        Set.of());
        var conversation = stable(namespace + "-conversation", job.uid().toString());
        return new AssistantCommand(
                AssistantCommand.Operation.START,
                tenantId,
                userId,
                new MemorySubject(tenantId, SubjectKind.USER, userId.value()),
                assistant.assistantId(),
                new ConversationId(conversation),
                new SessionId(stable(namespace + "-session", key)),
                null,
                new ExecutionId(stable(namespace + "-execution", key)),
                new RunId(stable(namespace + "-run", key)),
                null,
                new CorrelationId(conversation),
                null,
                new IdempotencyKey(stable(namespace + "-idempotency", key)),
                ControlMode.READ_ONLY,
                null,
                null,
                0,
                text,
                CompletionCriteria.responseDelivered(),
                List.of(),
                TaskModelSelection.auto(),
                profile,
                Instant.now());
    }

    /**
     * 写讲稿：transcript、transcriptMeta（含 AI 风险 {@code risks}，#14416）、按字数估算的
     * cues、timing；审核状态回到待审核（{@link ReviewState#pending()}），整页音频作废，数字人标过期。
     *
     * <p>新句子与旧 cue 按文本对齐（各取第一个未用的同文本 cue）：对上的保留 id、停顿与句子音频；对不上的生成新 id，不带音频。
     */
    static Map<String, Object> applyTranscript(
            Map<String, Object> data,
            String transcript,
            List<Map<String, Object>> risks,
            String inputHash,
            DraftMeta meta,
            String narrationId) {
        data.put("transcript", transcript);
        var transcriptMeta = new LinkedHashMap<String, Object>();
        transcriptMeta.put("source", SOURCE_AI);
        transcriptMeta.put("inputHash", inputHash);
        transcriptMeta.put("skill", meta.skill());
        transcriptMeta.put("skillVersion", meta.skillVersion());
        transcriptMeta.put("assistantId", meta.assistantId());
        transcriptMeta.put("assistantRevision", meta.assistantRevision());
        transcriptMeta.put("risks", risks == null ? List.of() : risks);
        data.put("transcriptMeta", transcriptMeta);
        // 讲稿换了，之前的通过不再有效（#14416）
        data.put(ReviewState.KEY, ReviewState.pending());
        data.put(
                "cues",
                mergeCues(
                        listOf(data.get("cues")),
                        NarrationText.estimateCues(transcript, narrationId),
                        narrationId));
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
            List<Map<String, Object>> oldCues,
            List<Map<String, Object>> estimated,
            String narrationId) {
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

    /**
     * 解析技能输出 {@code
     * {"pages":[{"index":n,"transcript":"…","risks":[{"code":"…","note":"…"}]}]}}：容忍代码块与前后文字，取第一个 {
     * 到最后一个 }；键为页序。风险忽略未知 code、按 code 去重（取第一条）、说明去空白并截断到 {@value #MAX_RISK_NOTE} 字。
     */
    static Map<Integer, Draft> parseDrafts(String content) {
        var result = new HashMap<Integer, Draft>();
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
            if (parsed != null && ((Map<?, ?>) parsed).get("pages") instanceof List<?> pages) {
                for (var item : pages) {
                    if (item instanceof Map<?, ?> page
                            && page.get("index") instanceof Number index
                            && page.get("transcript") instanceof String text
                            && !text.isBlank()) {
                        result.put(
                                index.intValue(), new Draft(text, parseRisks(page.get("risks"))));
                    }
                }
            }
        } catch (RuntimeException invalid) {
            log.warn("讲稿 JSON 解析失败: {}", invalid.getMessage());
        }
        return result;
    }

    /** 一页的风险，见 {@link #parseDrafts}；不是列表时为空列表。 */
    static List<Map<String, Object>> parseRisks(Object value) {
        var risks = new ArrayList<Map<String, Object>>();
        if (!(value instanceof List<?> items)) {
            return risks;
        }
        var seen = new HashSet<String>();
        for (var item : items) {
            if (!(item instanceof Map<?, ?> risk) || !(risk.get("code") instanceof String raw)) {
                continue;
            }
            var code = raw.strip();
            if (!RISK_CODES.contains(code) || !seen.add(code)) {
                continue;
            }
            var note = risk.get("note") instanceof String text ? text.strip() : "";
            if (note.codePointCount(0, note.length()) > MAX_RISK_NOTE) {
                note = note.substring(0, note.offsetByCodePoints(0, MAX_RISK_NOTE));
            }
            var entry = new LinkedHashMap<String, Object>();
            entry.put("code", code);
            entry.put("note", note);
            risks.add(entry);
        }
        return risks;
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

    /** 章节大纲：各页标题（无标题为「（无标题）」），过多时截断。 */
    private static List<String> outlineOf(List<PresentationPages.Page> all) {
        var outline = new ArrayList<String>();
        for (var page : all) {
            if (outline.size() >= MAX_OUTLINE) {
                outline.add("……");
                break;
            }
            outline.add(
                    (page.index() + 1)
                            + ". "
                            + (isBlank(page.title()) ? "（无标题）" : page.title().strip()));
        }
        return outline;
    }

    /** 稳定 UUID：同一任务、同一次执行、同一批得到同一组执行标识。 */
    private static String stable(String namespace, String key) {
        return UUID.nameUUIDFromBytes((namespace + ":" + key).getBytes(StandardCharsets.UTF_8))
                .toString();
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
