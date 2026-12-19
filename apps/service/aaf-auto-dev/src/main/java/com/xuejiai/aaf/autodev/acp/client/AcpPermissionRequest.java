package com.xuejiai.aaf.autodev.acp.client;

import java.util.List;
import java.util.Optional;

import com.xuejiai.aaf.autodev.model.PermissionKind;

import tools.jackson.databind.JsonNode;

/**
 * agent 发来的授权请求（{@code session/request_permission}）。
 *
 * @param askId 请求唯一键；{@code toolCallId} 会重复，不能作键
 * @param toolCallId 关联的工具调用
 * @param kind 请求形态
 * @param title 标题，如命令文本或「Write File」
 * @param resource 请求的资源：文件路径、命令文本或 {@code 服务名/工具名}；整轮审阅没有
 * @param files 整轮审阅时本轮改动的文件，其他形态为空列表
 * @param options agent 提供的选项，回应只能从中选择
 * @param raw 完整的原始请求，供落库
 */
public record AcpPermissionRequest(
        String sessionId,
        String askId,
        String toolCallId,
        PermissionKind kind,
        String title,
        String resource,
        List<String> files,
        List<Option> options,
        JsonNode raw) {

    /** 选项种类：一次性允许。 */
    public static final String ALLOW_ONCE = "allow_once";

    /** 选项种类：一次性拒绝。 */
    public static final String REJECT_ONCE = "reject_once";

    /**
     * 一个可选项。
     *
     * @param kind 种类：{@code allow_once}、{@code allow_always}、{@code reject_once}、 {@code
     *     reject_always}
     */
    public record Option(String optionId, String name, String kind) {}

    /** 一次性允许的选项。 */
    public Optional<Option> allowOnce() {
        return optionOfKind(ALLOW_ONCE);
    }

    /** 一次性拒绝的选项。 */
    public Optional<Option> rejectOnce() {
        return optionOfKind(REJECT_ONCE);
    }

    private Optional<Option> optionOfKind(String kind) {
        return options.stream().filter(option -> kind.equals(option.kind())).findFirst();
    }
}
