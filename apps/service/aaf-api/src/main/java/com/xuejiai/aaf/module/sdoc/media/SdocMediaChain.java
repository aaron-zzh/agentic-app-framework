package com.xuejiai.aaf.module.sdoc.media;

import java.util.ArrayList;
import java.util.List;

import org.springframework.stereotype.Component;

import com.xuejiai.aaf.module.sdoc.job.SdocJobKind;
import com.xuejiai.aaf.module.sdoc.job.SdocJobOutcome;
import com.xuejiai.aaf.module.sdoc.job.SdocJobRow;
import com.xuejiai.aaf.module.sdoc.job.SdocJobSuccessor;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;

/**
 * 导入、讲稿、配音成功后自动提交下一步（AAF-144 #14406）：取 {@code input.next} 的第一项为下一种任务，其余继续向后传递。
 *
 * <p>目标：导入取结果中的文档 uid（新建或追加），其他取本任务的目标。页范围、force、音色、语速、数字人沿用本任务输入（导入不传页范围，即全部页；未变的页按哈希跳过）。幂等键为
 * {@code {原键}:{种类}}，超长时改用 {@code {任务 uid}:{种类}}；同一任务重复成功不会重复提交。
 */
@Slf4j
@Component
@RequiredArgsConstructor
class SdocMediaChain implements SdocJobSuccessor {

    private static final int MAX_KEY_LENGTH = 100;

    private final SdocMediaService mediaService;

    @Override
    public void submitNext(SdocJobRow job, SdocJobOutcome outcome) {
        var input = job.input();
        if (input == null || !(input.get("next") instanceof List<?> raw) || raw.isEmpty()) {
            return;
        }
        var next = new ArrayList<String>();
        raw.forEach(item -> next.add(String.valueOf(item)));
        var kind = next.getFirst();
        var rest = List.copyOf(next.subList(1, next.size()));
        var target =
                SdocJobKind.IMPORT.equals(job.kind())
                        ? stringOf(outcome.result() == null ? null : outcome.result().get("docUid"))
                        : stringOf(input.get("target"));
        if (target == null) {
            log.warn("串联下一任务缺少目标文档 uid={}", job.uid());
            return;
        }
        var key = stringOf(input.get("idempotencyKey"));
        var nextKey = key == null ? null : key + ":" + kind;
        if (nextKey == null || nextKey.length() > MAX_KEY_LENGTH) {
            nextKey = job.uid() + ":" + kind;
        }
        var submitted =
                mediaService.submit(
                        new SdocMediaInput(
                                kind,
                                target,
                                SdocJobKind.IMPORT.equals(job.kind())
                                        ? null
                                        : pagesOf(input.get("pages")),
                                Boolean.TRUE.equals(input.get("force")),
                                stringOf(input.get("voice")),
                                input.get("rate") instanceof Number rate
                                        ? rate.doubleValue()
                                        : null,
                                stringOf(input.get("digitalHumanId")),
                                SdocJobKind.TRANSCRIPT.equals(kind)
                                        ? stringOf(input.get("instruction"))
                                        : null,
                                rest,
                                nextKey));
        log.info("已串联下一任务 from={} kind={} next={}", job.uid(), kind, submitted.uid());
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
