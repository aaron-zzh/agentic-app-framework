package com.xuejiai.aaf.autodev.model;

/** 授权请求形态，由 kiro-cli 请求的 {@code _meta.kiro} 区分。 */
public enum PermissionKind {
    FS_READ,
    FS_WRITE,
    SHELL,
    MCP,
    /** 一轮结束时的整体变更审阅，只有允许一次和拒绝一次两个选项。 */
    TURN_APPROVAL
}
