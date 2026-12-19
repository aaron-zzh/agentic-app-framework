package com.xuejiai.aaf.autodev.session;

import java.nio.file.Path;
import java.util.List;
import java.util.Set;

/**
 * 判定授权请求所需的任务上下文。
 *
 * @param workspace 任务的工作目录；非 git 项目就是项目根目录
 * @param writeScope 写入范围，相对于工作目录的 glob 模式
 * @param readOnly 是否只读，规划任务不允许写入
 * @param verifyCommands 项目配置的验证命令，shell 请求与其完全一致时才自动放行
 * @param trustedMcpServers 本模块注入的 MCP 服务名，只有这些服务的工具自动放行
 */
public record TaskContext(
        Path workspace,
        List<String> writeScope,
        boolean readOnly,
        List<String> verifyCommands,
        Set<String> trustedMcpServers) {

    public TaskContext {
        writeScope = List.copyOf(writeScope);
        verifyCommands = List.copyOf(verifyCommands);
        trustedMcpServers = Set.copyOf(trustedMcpServers);
    }
}
