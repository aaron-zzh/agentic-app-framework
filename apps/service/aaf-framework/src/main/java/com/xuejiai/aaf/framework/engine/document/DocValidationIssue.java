package com.xuejiai.aaf.framework.engine.document;

/**
 * 一处结构校验问题。
 *
 * @param layer 所在层：{@code content}（内容层）或 {@code layouts}（视图层）
 * @param path 层内位置（JSON 路径，如 {@code $.blocks[0].text}），层根为 {@code $}
 * @param message 问题说明
 */
public record DocValidationIssue(String layer, String path, String message) {}
