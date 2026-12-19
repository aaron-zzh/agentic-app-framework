package com.xuejiai.aaf.framework.intelligent.ai.video;

import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.Map;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientResponseException;

import com.xuejiai.aaf.common.exception.BusinessException;
import com.xuejiai.aaf.common.exception.GlobalErrorCode;
import com.xuejiai.aaf.common.util.JsonUtils;

import lombok.extern.slf4j.Slf4j;

/**
 * 阿里云百炼 {@code wan2.2-s2v}（图 + 音频驱动的数字人口型视频）HTTP 客户端（AAF-144）。
 *
 * <p>流程：{@link #detect} 检测形象图 → {@link #submit} 异步提交 → {@link #query} 轮询；{@link #generate}
 * 串起三步。图片与音频都须为公网可下载地址；音频 wav/mp3、小于 15 MB、短于 20 秒；图片 jpg/png/webp/bmp，宽高 400～7000。结果视频地址 24
 * 小时有效，调用方须立即转存。按生成时长（{@code usage.duration}，秒）计费。
 *
 * <p>接口路径与返回字段按官方文档（wan-s2v-detect-api、wan-s2v-api）编写，需联调核实。API key 取 {@code
 * spring.ai.dashscope.api-key}，与其他 DashScope 能力一致。
 */
@Slf4j
@Component
public class WanS2vClient {

    /** 音频时长上限（毫秒），供应商限制 20 秒，留 1 秒余量。 */
    public static final long MAX_AUDIO_MS = 19_000;

    /** 音频大小上限（字节）。 */
    public static final long MAX_AUDIO_BYTES = 15L * 1024 * 1024;

    private static final String BASE_URL = "https://dashscope.aliyuncs.com";
    private static final String DETECT_PATH = "/api/v1/services/aigc/image2video/face-detect";
    private static final String SUBMIT_PATH = "/api/v1/services/aigc/image2video/video-synthesis";
    private static final String TASK_PATH = "/api/v1/tasks/{taskId}";
    private static final String DETECT_MODEL = "wan2.2-s2v-detect";
    private static final String MODEL = "wan2.2-s2v";
    private static final String DEFAULT_RESOLUTION = "480P";
    private static final Duration POLL_INTERVAL = Duration.ofSeconds(10);
    private static final Duration DEFAULT_TIMEOUT = Duration.ofMinutes(15);

    private final String apiKey;
    private final RestClient restClient;

    public WanS2vClient(@Value("${spring.ai.dashscope.api-key:}") String apiKey) {
        this.apiKey = apiKey;
        this.restClient = RestClient.builder().baseUrl(BASE_URL).build();
    }

    /**
     * 任务状态。
     *
     * @param status PENDING / RUNNING / SUCCEEDED / FAILED / UNKNOWN / CANCELED
     * @param videoUrl 成功时的视频地址（24 小时有效）
     * @param durationSeconds 计费时长（秒）；未成功时为 0
     * @param message 失败原因
     */
    public record TaskState(
            String status, String videoUrl, double durationSeconds, String message) {

        boolean finished() {
            return !"PENDING".equals(status) && !"RUNNING".equals(status);
        }
    }

    /**
     * 生成结果。
     *
     * @param taskId 供应商任务 id
     * @param videoUrl 视频地址（24 小时有效）
     * @param durationSeconds 计费时长（秒）
     */
    public record Clip(String taskId, String videoUrl, double durationSeconds) {}

    /**
     * 检测、提交并等待完成。
     *
     * @param imageUrl 形象图公网地址
     * @param audioUrl 音频公网地址
     * @param heartbeat 每次轮询前调用（如检查任务是否被取消）；可为空
     */
    public Clip generate(String imageUrl, String audioUrl, Runnable heartbeat) {
        detect(imageUrl);
        var taskId = submit(imageUrl, audioUrl, DEFAULT_RESOLUTION);
        var deadline = System.nanoTime() + DEFAULT_TIMEOUT.toNanos();
        while (true) {
            if (heartbeat != null) {
                heartbeat.run();
            }
            var state = query(taskId);
            if ("SUCCEEDED".equals(state.status())) {
                if (state.videoUrl() == null || state.videoUrl().isBlank()) {
                    throw failure("数字人视频生成成功但没有返回视频地址");
                }
                return new Clip(taskId, state.videoUrl(), state.durationSeconds());
            }
            if (state.finished()) {
                throw failure(
                        "数字人视频生成失败："
                                + (state.message() == null ? state.status() : state.message()));
            }
            if (System.nanoTime() > deadline) {
                throw failure("数字人视频生成超时（任务 " + taskId + "）");
            }
            sleep(POLL_INTERVAL);
        }
    }

    /**
     * 检测形象图是否可用于生成（须为单人、正脸清晰等）。
     *
     * @throws BusinessException 未通过检测，message 为可读原因
     */
    public void detect(String imageUrl) {
        var body = Map.of("model", DETECT_MODEL, "input", Map.of("image_url", imageUrl));
        var response = post(DETECT_PATH, body, false, "形象图检测");
        var output = mapOf(response.get("output"));
        // 官方返回 output.check_pass（是否通过）与 output.humanoid（是否为人形）；字段需联调核实
        if (!Boolean.TRUE.equals(output.get("check_pass"))) {
            var reason = stringOf(output.get("message"));
            if (reason == null) {
                reason =
                        Boolean.FALSE.equals(output.get("humanoid"))
                                ? "未检测到人物"
                                : "不满足生成要求（须单人、正脸清晰）";
            }
            throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "形象图未通过检测：" + reason);
        }
    }

    /** 异步提交生成任务，返回供应商任务 id。 */
    public String submit(String imageUrl, String audioUrl, String resolution) {
        var body = new LinkedHashMap<String, Object>();
        body.put("model", MODEL);
        body.put("input", Map.of("image_url", imageUrl, "audio_url", audioUrl));
        body.put(
                "parameters",
                Map.of("resolution", resolution == null ? DEFAULT_RESOLUTION : resolution));
        var response = post(SUBMIT_PATH, body, true, "提交数字人视频");
        var taskId = stringOf(mapOf(response.get("output")).get("task_id"));
        if (taskId == null) {
            throw failure("提交数字人视频失败：没有返回任务 id");
        }
        log.info("wan2.2-s2v 任务已提交 taskId={}", taskId);
        return taskId;
    }

    /** 查询任务状态。 */
    public TaskState query(String taskId) {
        requireKey();
        Map<String, Object> response;
        try {
            var json =
                    restClient
                            .get()
                            .uri(TASK_PATH, taskId)
                            .header("Authorization", "Bearer " + apiKey)
                            .retrieve()
                            .body(String.class);
            response = parse(json);
        } catch (RestClientResponseException e) {
            throw failure("查询数字人视频任务失败：" + errorMessage(e));
        }
        var output = mapOf(response.get("output"));
        var results = mapOf(output.get("results"));
        var usage = mapOf(response.get("usage"));
        var duration = usage.get("duration") instanceof Number number ? number.doubleValue() : 0;
        return new TaskState(
                stringOf(output.get("task_status")),
                stringOf(results.get("video_url")),
                duration,
                stringOf(output.get("message")));
    }

    // ---------------------------------------------------------------- 内部

    private Map<String, Object> post(
            String path, Map<String, ?> body, boolean async, String action) {
        requireKey();
        try {
            var request =
                    restClient
                            .post()
                            .uri(path)
                            .header("Authorization", "Bearer " + apiKey)
                            .contentType(MediaType.APPLICATION_JSON);
            if (async) {
                request = request.header("X-DashScope-Async", "enable");
            }
            var json = request.body(JsonUtils.toJsonString(body)).retrieve().body(String.class);
            return parse(json);
        } catch (RestClientResponseException e) {
            var message = errorMessage(e);
            if (DETECT_PATH.equals(path)) {
                throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "形象图未通过检测：" + message);
            }
            throw failure(action + "失败：" + message);
        }
    }

    private void requireKey() {
        if (apiKey == null || apiKey.isBlank()) {
            throw failure("未配置阿里云百炼 API key，无法生成数字人视频");
        }
    }

    /** 供应商错误体 {@code {code, message}} 中的 message；解析不了时取状态码。 */
    private static String errorMessage(RestClientResponseException e) {
        try {
            var body = parse(e.getResponseBodyAsString());
            var message = stringOf(body.get("message"));
            if (message != null) {
                return message;
            }
        } catch (RuntimeException ignored) {
            // 非 JSON 错误体
        }
        return "HTTP " + e.getStatusCode().value();
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> parse(String json) {
        if (json == null || json.isBlank()) {
            return Map.of();
        }
        var parsed = JsonUtils.parseObject(json, Map.class);
        return parsed == null ? Map.of() : (Map<String, Object>) parsed;
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> mapOf(Object value) {
        return value instanceof Map<?, ?> map ? (Map<String, Object>) map : Map.of();
    }

    private static String stringOf(Object value) {
        return value == null || value.toString().isBlank() ? null : value.toString();
    }

    private static BusinessException failure(String message) {
        return new BusinessException(GlobalErrorCode.INTERNAL_SERVER_ERROR, message);
    }

    private static void sleep(Duration duration) {
        try {
            Thread.sleep(duration);
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
            throw failure("数字人视频生成被中断");
        }
    }
}
