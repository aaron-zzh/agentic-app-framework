package com.xuejiai.aaf.autodev.acp.transport;

import tools.jackson.databind.JsonNode;

/** JSON-RPC 错误：对端返回的错误响应，或本地的超时、连接关闭。 */
public class JsonRpcException extends RuntimeException {

    /** 标准错误码：方法不存在或未支持。 */
    public static final int METHOD_NOT_FOUND = -32601;

    /** 标准错误码：内部错误。 */
    public static final int INTERNAL_ERROR = -32603;

    /** 本地错误码：请求超时。 */
    public static final int TIMEOUT = -32001;

    /** 本地错误码：连接已关闭。 */
    public static final int CLOSED = -32002;

    private final int code;
    private final transient JsonNode data;

    public JsonRpcException(int code, String message) {
        this(code, message, null);
    }

    public JsonRpcException(int code, String message, JsonNode data) {
        super(message);
        this.code = code;
        this.data = data;
    }

    public int code() {
        return code;
    }

    /** 错误附带的数据，可能为空。 */
    public JsonNode data() {
        return data;
    }
}
