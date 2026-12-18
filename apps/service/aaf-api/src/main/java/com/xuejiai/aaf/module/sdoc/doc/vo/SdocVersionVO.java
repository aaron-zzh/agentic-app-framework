package com.xuejiai.aaf.module.sdoc.doc.vo;

/**
 * 文档的一个版本（GraphQL {@code SdocVersion}）。
 *
 * <p>{@code doc} 由控制器 {@code @SchemaMapping} 按对象树拼装，只在请求时读取；{@code rootHash} 只供拼装，不在 schema 中暴露。
 *
 * @param docUid 文档 uid
 * @param versionNo 版本号
 * @param current 是否为当前版本
 * @param source 来源：BUILTIN / EDIT / SOURCE / IMPORT / TEMPLATE / COPY
 * @param authorType 作者类型：USER / SYSTEM
 * @param authorId 作者 id；系统写入时为空
 * @param createdAt 保存时间（ISO-8601）
 * @param rootHash 根对象哈希（十六进制）
 */
public record SdocVersionVO(
        String docUid,
        int versionNo,
        boolean current,
        String source,
        String authorType,
        String authorId,
        String createdAt,
        String rootHash) {}
