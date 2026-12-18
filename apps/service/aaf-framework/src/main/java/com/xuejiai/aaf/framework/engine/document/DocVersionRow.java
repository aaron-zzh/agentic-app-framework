package com.xuejiai.aaf.framework.engine.document;

import java.time.Instant;

/**
 * 一个文档版本（{@code sdoc_version}）。
 *
 * @param id 内部 id
 * @param versionNo 文档内版本号，从 1 递增
 * @param rootHash 根对象哈希（十六进制）
 * @param source 来源：BUILTIN / EDIT / SOURCE / IMPORT / TEMPLATE / COPY …
 * @param authorType 作者类型：USER / SYSTEM …
 * @param authorId 作者 id；系统写入时为空
 * @param createTime 保存时间
 */
public record DocVersionRow(
        long id,
        int versionNo,
        String rootHash,
        String source,
        String authorType,
        Long authorId,
        Instant createTime) {}
