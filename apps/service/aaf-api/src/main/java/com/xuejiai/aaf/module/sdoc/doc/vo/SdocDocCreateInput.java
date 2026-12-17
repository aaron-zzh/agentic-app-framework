package com.xuejiai.aaf.module.sdoc.doc.vo;

/**
 * GraphQL {@code SdocDocCreateInput}：新建一份本人私有文档。短码由服务端生成。
 *
 * @param uid 文档 uid（前端生成的 UUIDv7）
 * @param kind 种类：document、template、space、knowledge、annotation
 * @param typeName 业务类型名；为空时没有类型
 * @param meta 元数据：title、summary、icon、tags、views、defaultView、contains、meta 等
 * @param content 内容层
 * @param layouts 视图层
 * @param derivedFrom 来源文档（套用的模板、导入的来源等）的 uid 或短码，须可读
 * @param source 版本来源：EDIT / IMPORT / TEMPLATE；为空时有来源为 TEMPLATE，否则 EDIT
 */
public record SdocDocCreateInput(
        String uid,
        String kind,
        String typeName,
        Object meta,
        Object content,
        Object layouts,
        String derivedFrom,
        String source) {}
