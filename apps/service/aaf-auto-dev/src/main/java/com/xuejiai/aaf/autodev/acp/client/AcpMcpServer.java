package com.xuejiai.aaf.autodev.acp.client;

import java.util.List;
import java.util.Map;

/**
 * 注入会话的 stdio MCP 服务，如本模块提供的任务工具。{@code session/load} 不会保存这个定义，恢复时要重新传入。
 *
 * @param command 可执行文件
 * @param args 命令行参数
 * @param env 额外环境变量
 */
public record AcpMcpServer(
        String name, String command, List<String> args, Map<String, String> env) {

    public AcpMcpServer {
        args = args == null ? List.of() : List.copyOf(args);
        env = env == null ? Map.of() : Map.copyOf(env);
    }
}
