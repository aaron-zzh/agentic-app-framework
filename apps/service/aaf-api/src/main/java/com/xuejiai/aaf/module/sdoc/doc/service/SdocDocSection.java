package com.xuejiai.aaf.module.sdoc.doc.service;

/**
 * 文档列表分区，与 GraphQL 枚举 {@code SdocDocSection}、前端 {@code SDOC_LIST_SECTIONS} 一一对应；语义见 {@link
 * SdocDocQuery}。
 */
public enum SdocDocSection {
    SPACES,
    MINE,
    RECENT,
    TAGS,
    FAVORITES,
    INBOX,
    TRASH,
    APPS,
    SYSTEM;

    /** 应用类型的短码：apps 分区列它及其子类型的文档。 */
    static final String APP_TYPE_CODE = "t-app";

    /** 目录类型的短码：目录是查询，不算普通文档。 */
    static final String DIR_TYPE_CODE = "t-dir";
}
