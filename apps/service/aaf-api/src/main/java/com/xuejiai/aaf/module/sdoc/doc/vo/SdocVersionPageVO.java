package com.xuejiai.aaf.module.sdoc.doc.vo;

import java.util.List;

/**
 * 一页版本，新版本在前。
 *
 * @param items 本页版本
 * @param total 版本总数
 */
public record SdocVersionPageVO(List<SdocVersionVO> items, int total) {}
