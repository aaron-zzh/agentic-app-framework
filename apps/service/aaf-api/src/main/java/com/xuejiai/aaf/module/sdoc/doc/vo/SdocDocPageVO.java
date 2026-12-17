package com.xuejiai.aaf.module.sdoc.doc.vo;

import java.util.List;

/**
 * GraphQL {@code SdocDocPage}：一页文档与符合条件的总数。
 *
 * @param items 本页文档
 * @param total 符合条件的总数
 */
public record SdocDocPageVO(List<SdocDocVO> items, int total) {}
