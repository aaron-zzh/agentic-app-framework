package com.xuejiai.aaf.module.sdoc.media;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.springframework.stereotype.Component;

import com.xuejiai.aaf.common.exception.BusinessException;
import com.xuejiai.aaf.module.sdoc.job.SdocJobKind;
import com.xuejiai.aaf.module.sdoc.job.SdocJobOutcome;
import com.xuejiai.aaf.module.sdoc.job.SdocJobRow;
import com.xuejiai.aaf.module.sdoc.job.SdocJobStore;
import com.xuejiai.aaf.module.sdoc.job.SdocJobSuccessor;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;

/**
 * 导入、大纲、讲稿、配音、数字人成功后自动提交下一步（AAF-144 #14406 / #14419）：取 {@code input.next} 的第一项为下一种任务，其余继续向后传递。
 *
 * <p>目标：导入取结果中的文档
 * uid（新建或追加），其他取本任务的目标。页范围、force、音色、语速、数字人沿用本任务输入（导入不带这些参数，即全部页；音色、语速与数字人由各任务从演示的课程设定读取，#14414；未变的页按哈希跳过）；一键生成的
 * {@code autoApprove} 与「生成课程」的 {@code reviewedOnly} 随串联传递（#14419 /
 * #14417）；导出不受审核门控，仍导出整份演示。下一步为导出（EXPORT）时经 {@link ChainedExport}（实现在 export
 * 包）提交，选项取导出默认值（烧录字幕、1080p），叠加数字人取课程设定的 {@code avatarEnabled}（默认关闭，12-20）。幂等键为 {@code
 * {原键}:{种类}}，超长时改用 {@code {任务 uid}:{种类}}；同一任务重复成功不会重复提交。
 *
 * <p>下一步提交失败（如审核门控拒绝、参数校验不通过）时，在本任务的报告中记 {@code chainStopped: {kind, reason}}，任务列表据此提示「已停止串联」。
 */
@Slf4j
@Component
@RequiredArgsConstructor
class SdocMediaChain implements SdocJobSuccessor {

    private static final int MAX_KEY_LENGTH = 100;
    static final String CHAIN_STOPPED = "chainStopped";

    private final SdocMediaService mediaService;
    private final ChainedExport chainedExport;
    private final SdocJobStore jobStore;

    /**
     * 下一步：种类与之后继续传递的种类。
     *
     * @param kind 下一种任务
     * @param rest 下一任务的 next
     */
    record NextStep(String kind, List<String> rest) {}

    /** 解析 {@code input.next}：没有或为空时为空。 */
    static NextStep nextStepOf(Map<String, Object> input) {
        if (input == null || !(input.get("next") instanceof List<?> raw) || raw.isEmpty()) {
            return null;
        }
        var next = new ArrayList<String>();
        raw.forEach(item -> next.add(String.valueOf(item)));
        return new NextStep(next.getFirst(), List.copyOf(next.subList(1, next.size())));
    }

    @Override
    public void submitNext(SdocJobRow job, SdocJobOutcome outcome) {
        var input = job.input();
        var step = nextStepOf(input);
        if (step == null) {
            return;
        }
        var kind = step.kind();
        var target =
                SdocJobKind.IMPORT.equals(job.kind())
                        ? stringOf(outcome.result() == null ? null : outcome.result().get("docUid"))
                        : stringOf(input.get("target"));
        if (target == null) {
            log.warn("串联下一任务缺少目标文档 uid={}", job.uid());
            stop(job, kind, "缺少目标文档");
            return;
        }
        var key = stringOf(input.get("idempotencyKey"));
        var nextKey = key == null ? null : key + ":" + kind;
        if (nextKey == null || nextKey.length() > MAX_KEY_LENGTH) {
            nextKey = job.uid() + ":" + kind;
        }
        try {
            var submitted =
                    SdocJobKind.EXPORT.equals(kind)
                            ? chainedExport.submitDefault(
                                    target,
                                    CourseSettings.read(mediaService.ownedSnapshot(target))
                                            .avatarOn(),
                                    nextKey)
                            : mediaService.submit(
                                    mediaInput(job, input, kind, step, target, nextKey));
            log.info("已串联下一任务 from={} kind={} next={}", job.uid(), kind, submitted.uid());
        } catch (BusinessException rejected) {
            log.info("串联停止 from={} kind={}: {}", job.uid(), kind, rejected.getMessage());
            stop(job, kind, rejected.getMessage());
        } catch (RuntimeException failure) {
            log.warn("串联下一任务失败 from={} kind={}", job.uid(), kind, failure);
            stop(job, kind, "提交失败，请稍后重试");
        }
    }

    /** 下一媒体任务的输入：沿用本任务的页范围、force、音色、语速、数字人、一键生成与只处理审核通过的页（reviewedOnly）标记。 */
    private static SdocMediaInput mediaInput(
            SdocJobRow job,
            Map<String, Object> input,
            String kind,
            NextStep step,
            String target,
            String nextKey) {
        return new SdocMediaInput(
                kind,
                target,
                SdocJobKind.IMPORT.equals(job.kind()) ? null : pagesOf(input.get("pages")),
                Boolean.TRUE.equals(input.get("force")),
                stringOf(input.get("voice")),
                input.get("rate") instanceof Number rate ? rate.doubleValue() : null,
                stringOf(input.get("digitalHumanId")),
                SdocJobKind.TRANSCRIPT.equals(kind) ? stringOf(input.get("instruction")) : null,
                step.rest(),
                Boolean.TRUE.equals(input.get("autoApprove")) ? Boolean.TRUE : null,
                Boolean.TRUE.equals(input.get("reviewedOnly")) ? Boolean.TRUE : null,
                nextKey);
    }

    /** 记串联停止到本任务报告；记不上只记日志。 */
    private void stop(SdocJobRow job, String kind, String reason) {
        var stopped = new LinkedHashMap<String, Object>();
        stopped.put("kind", kind);
        stopped.put("reason", reason == null || reason.isBlank() ? "提交失败" : reason);
        try {
            jobStore.mergeReport(job.id(), Map.of(CHAIN_STOPPED, stopped));
        } catch (RuntimeException failure) {
            log.warn("记录串联停止失败 uid={}", job.uid(), failure);
        }
    }

    private static List<Integer> pagesOf(Object value) {
        if (!(value instanceof List<?> list)) {
            return null;
        }
        var pages = new ArrayList<Integer>();
        list.forEach(
                item -> {
                    if (item instanceof Number number) {
                        pages.add(number.intValue());
                    }
                });
        return pages;
    }

    private static String stringOf(Object value) {
        return value == null || value.toString().isBlank() ? null : value.toString();
    }
}
