package com.xuejiai.aaf.autodev.acp.client;

import java.util.Set;

import tools.jackson.databind.JsonNode;

/**
 * 握手返回的 agent 能力。可选方法只在 {@code extensionMethods} 里出现时才可调用，不按版本号推断。
 *
 * @param loadSession 是否支持恢复会话
 * @param extensionMethods agent 声明支持的扩展方法
 * @param raw 完整的握手响应
 */
public record AcpAgentCapabilities(
        boolean loadSession, Set<String> extensionMethods, JsonNode raw) {}
