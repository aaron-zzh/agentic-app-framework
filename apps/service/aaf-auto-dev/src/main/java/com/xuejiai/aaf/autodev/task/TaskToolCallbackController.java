package com.xuejiai.aaf.autodev.task;

import java.net.InetAddress;
import java.net.UnknownHostException;
import java.util.List;

import org.springframework.boot.autoconfigure.condition.ConditionalOnBooleanProperty;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.xuejiai.aaf.common.exception.BusinessException;
import com.xuejiai.aaf.common.model.Result;

import io.swagger.v3.oas.annotations.Hidden;
import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;
import tools.jackson.databind.JsonNode;

/**
 * 任务工具的回调端点，只给 {@link TaskToolServer} 子进程用。
 *
 * <p>它不要求登录（见 {@code AutodevSecurityConfig}），所以靠两层限制：请求必须来自本机，且带有效的一次性令牌。 手机等远程客户端调用管理接口走 {@link
 * DevTaskController}，不经过这里。
 */
@Hidden
@RestController
@RequestMapping(TaskToolBridge.CALLBACK_PATH)
@ConditionalOnBooleanProperty(name = "aaf.autodev.enabled")
@RequiredArgsConstructor
public class TaskToolCallbackController {

    /** 经反向代理转发的请求带有这些头。代理在本机时请求的来源地址也是本机，不能据此放行。 */
    private static final List<String> PROXY_HEADERS =
            List.of("X-Forwarded-For", "Forwarded", "X-Real-IP");

    private final TaskToolBridge bridge;

    /**
     * @param token 会话令牌
     * @param tool 工具名
     * @param arguments 工具参数
     */
    public record ToolCallRequest(String token, String tool, JsonNode arguments) {}

    @PostMapping
    public Result<TaskToolBridge.ToolResult> call(
            @RequestBody ToolCallRequest body, HttpServletRequest request) {
        if (!fromSameHost(request)) {
            throw new BusinessException(403, "只允许本机调用");
        }
        return Result.success(bridge.call(body.token(), body.tool(), body.arguments()));
    }

    /** 请求来自本机：回环地址，或来源地址就是服务自己监听的地址（服务绑定在局域网地址时的本机调用）。 */
    private static boolean fromSameHost(HttpServletRequest request) {
        for (var header : PROXY_HEADERS) {
            if (request.getHeader(header) != null) {
                return false;
            }
        }
        var remote = request.getRemoteAddr();
        try {
            return InetAddress.getByName(remote).isLoopbackAddress()
                    || remote.equals(request.getLocalAddr());
        } catch (UnknownHostException e) {
            return false;
        }
    }
}
