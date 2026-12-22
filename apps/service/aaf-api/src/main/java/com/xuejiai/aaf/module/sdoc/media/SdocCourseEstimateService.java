package com.xuejiai.aaf.module.sdoc.media;

import java.util.List;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import com.xuejiai.aaf.common.exception.BusinessException;
import com.xuejiai.aaf.common.exception.GlobalErrorCode;
import com.xuejiai.aaf.framework.engine.cache.ConfigCacheManager;
import com.xuejiai.aaf.framework.engine.credit.AiCreditGuard;
import com.xuejiai.aaf.framework.intelligent.ai.speech.SpeechService;
import com.xuejiai.aaf.framework.intelligent.ai.video.WanS2vClient;
import com.xuejiai.aaf.framework.intelligent.core.registry.AiServiceRegistry;
import com.xuejiai.aaf.module.digitalhuman.api.DigitalHumanVideoApi;

/**
 * 「生成课程」扣费前预估（AAF-144 #14419，GraphQL {@code
 * estimateSdocCourse}）：校验同提交配音（本人所有、未进垃圾箱、非内置的演示，页序在范围内），默认同「生成课程」的审核门控（reviewedOnly）只计通过的页，再由
 * {@link CourseEstimate} 计算。 {@code reviewedOnly = false} 时不按审核筛选，计所给的全部页（AAF-145「更新配音与数字人」确认）。
 *
 * <p>计价与实际结算同源：配音取 {@code ai_model} 中 {@value SpeechService#REALTIME_TTS_MODEL_ID} 的按字符单价，经 {@link
 * SpeechService#estimateCost}（与配音逐句预检同一公式：单价 × 字符数 ÷ 1000 × 积分倍率，四舍五入、每句至少 1 积分）逐句相加；数字人经 {@link
 * DigitalHumanVideoApi#estimateVideoCredits} 按段计价。配音待更新页的句子复用判断用模型名与默认音色，与配音执行器一致。
 */
@Service
public class SdocCourseEstimateService {

    private final SdocMediaService mediaService;
    private final ConfigCacheManager configCacheManager;
    private final AiServiceRegistry aiServiceRegistry;
    private final AiCreditGuard creditGuard;
    private final DigitalHumanVideoApi digitalHumanVideoApi;
    private final String defaultVoice;

    public SdocCourseEstimateService(
            SdocMediaService mediaService,
            ConfigCacheManager configCacheManager,
            AiServiceRegistry aiServiceRegistry,
            AiCreditGuard creditGuard,
            DigitalHumanVideoApi digitalHumanVideoApi,
            @Value("${aaf.speech.tts.voice:longanhuan_v3}") String defaultVoice) {
        this.mediaService = mediaService;
        this.configCacheManager = configCacheManager;
        this.aiServiceRegistry = aiServiceRegistry;
        this.creditGuard = creditGuard;
        this.digitalHumanVideoApi = digitalHumanVideoApi;
        this.defaultVoice = defaultVoice;
    }

    /**
     * 预估。
     *
     * @param target 演示的 uid 或短码
     * @param pages 页序（从 0 起）；为空时全部页
     * @param reviewedOnly 只计审核通过的页；为空时按 true
     */
    public SdocCourseEstimateVO estimate(String target, List<Integer> pages, Boolean reviewedOnly) {
        var snapshot = mediaService.ownedSnapshot(target);
        var selected = SdocMediaService.pagesOf(pages, SdocMediaService.pageCount(snapshot));
        var all = PresentationPages.read(snapshot);
        var requested =
                selected.isEmpty()
                        ? all
                        : all.stream().filter(page -> selected.contains(page.index())).toList();
        // 「生成课程」带 reviewedOnly 提交，预估默认同样只计审核通过的页
        var kept = ReviewState.gate(requested, !Boolean.FALSE.equals(reviewedOnly)).kept();
        var model = configCacheManager.getAiModelByModelId(SpeechService.REALTIME_TTS_MODEL_ID);
        if (model == null) {
            throw new BusinessException(
                    GlobalErrorCode.SERVICE_UNAVAILABLE,
                    "配音模型未配置：" + SpeechService.REALTIME_TTS_MODEL_ID);
        }
        var speech = aiServiceRegistry.get(SpeechService.class, model);
        var markup = creditGuard.getMarkupRate();
        var result =
                CourseEstimate.estimate(
                        kept,
                        CourseSettings.read(snapshot),
                        sentence -> speech.estimateCost(model, sentence, markup),
                        digitalHumanVideoApi::estimateVideoCredits,
                        WanS2vClient.MAX_AUDIO_MS,
                        model.getModelName(),
                        defaultVoice);
        return new SdocCourseEstimateVO(
                result.pages(),
                result.narrationSeconds(),
                result.avatarSeconds(),
                result.credits());
    }

    /**
     * 预估（GraphQL {@code SdocCourseEstimate}）。
     *
     * @param pages 计入的页数（有讲稿；默认只计通过审核的）
     * @param narrationSeconds 配音总时长（秒）
     * @param avatarSeconds 需生成数字人的时长（秒）
     * @param credits 预计积分（配音 + 数字人）
     */
    public record SdocCourseEstimateVO(
            int pages, long narrationSeconds, long avatarSeconds, long credits) {}
}
