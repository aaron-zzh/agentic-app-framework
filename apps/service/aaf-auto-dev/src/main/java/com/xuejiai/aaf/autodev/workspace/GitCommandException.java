package com.xuejiai.aaf.autodev.workspace;

import lombok.Getter;

/** git 命令行执行失败：退出码非 0、超时或无法启动。 */
@Getter
public class GitCommandException extends RuntimeException {

    /** 进程退出码；超时或无法启动时为 -1。 */
    private final int exitCode;

    /** 命令的合并输出（stdout 与 stderr），可能被截断。 */
    private final String output;

    public GitCommandException(String message, int exitCode, String output) {
        super(message);
        this.exitCode = exitCode;
        this.output = output;
    }
}
