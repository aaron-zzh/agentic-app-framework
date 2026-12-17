package com.xuejiai.aaf.module.sdoc.doc.vo;

/**
 * GraphQL {@code SdocDocSaveInput}：保存一个新版本（整份元数据、内容层与视图层）。
 *
 * @param ref 文档 uid 或短码
 * @param baseVersionNo 基线版本号：修改所基于的版本，须等于当前版本号
 * @param meta 元数据：title、summary、icon、tags、views、defaultView、contains、meta 等
 * @param content 内容层
 * @param layouts 视图层
 * @param source 版本来源：EDIT / SOURCE / IMPORT / TEMPLATE；为空时为 EDIT
 * @param idempotencyKey 幂等键：重试同一次保存时不变，同文档内唯一
 */
public record SdocDocSaveInput(
        String ref,
        Integer baseVersionNo,
        Object meta,
        Object content,
        Object layouts,
        String source,
        String idempotencyKey) {}
