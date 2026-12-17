package com.xuejiai.aaf.module.sdoc.doc.service;

import java.util.Map;
import java.util.UUID;

/**
 * 解析后的内置文档 Markdown（{@code resources/sdoc/builtin/**}）。正文只供仓库中阅读，不入库。
 *
 * @param path 资源路径（相对 sdoc/builtin/），用于报错与排序
 * @param uid 文档 uid
 * @param shortCode 短码
 * @param kind 种类
 * @param typeName 类型名；可为空
 * @param revision 文件头 revision
 * @param meta 其余文件头字段：title、summary、icon、tags、views、defaultView、contains、meta 等，保持文件中的顺序
 * @param content {@code json content} 代码块；没有时为空
 * @param layouts {@code json layouts} 代码块；没有时为空
 */
public record SdocBuiltinDocument(
        String path,
        UUID uid,
        String shortCode,
        String kind,
        String typeName,
        int revision,
        Map<String, Object> meta,
        Object content,
        Map<String, Object> layouts) {}
