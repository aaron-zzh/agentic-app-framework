package com.xuejiai.aaf.autodev.acp.client;

/** 对授权请求的回应：选中某个选项，或取消。 */
public sealed interface AcpPermissionOutcome {

    /** 选中 agent 提供的某个选项。{@code optionId} 必须来自请求的选项列表。 */
    record Selected(String optionId) implements AcpPermissionOutcome {}

    /** 取消，等同于没有作出选择。 */
    record Cancelled() implements AcpPermissionOutcome {}
}
