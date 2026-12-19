package com.xuejiai.aaf.autodev.acp.client;

/** ACP 会话层的协议级问题，如 agent 缺少必需的能力或配置项。传输层的错误由 JsonRpcException 表示。 */
public class AcpException extends RuntimeException {

    public AcpException(String message) {
        super(message);
    }

    public AcpException(String message, Throwable cause) {
        super(message, cause);
    }
}
