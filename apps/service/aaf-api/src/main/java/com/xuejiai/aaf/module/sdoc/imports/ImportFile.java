package com.xuejiai.aaf.module.sdoc.imports;

import java.util.Locale;

/**
 * 待导入的一个平台文件。
 *
 * @param fileId 平台文件 id
 * @param name 原文件名
 * @param mime MIME 类型
 * @param size 字节数
 * @param key 存储 key，经 {@code FileStoragePort.openByKey} 打开
 */
public record ImportFile(Long fileId, String name, String mime, long size, String key) {

    /** 文件名去掉扩展名，用作默认标题。 */
    public String baseName() {
        if (name == null || name.isBlank()) {
            return "未命名";
        }
        var dot = name.lastIndexOf('.');
        var base = dot > 0 ? name.substring(0, dot) : name;
        return base.isBlank() ? name : base;
    }

    /** 小写扩展名，没有时为空串。 */
    public String extension() {
        if (name == null) {
            return "";
        }
        var dot = name.lastIndexOf('.');
        return dot < 0 ? "" : name.substring(dot + 1).toLowerCase(Locale.ROOT);
    }
}
