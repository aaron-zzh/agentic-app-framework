package com.xuejiai.aaf.framework.engine.document;

/**
 * 版本写入结果。
 *
 * @param docId 文档内部 id
 * @param versionId 新版本 id
 * @param versionNo 新版本号
 * @param created 是否新建了文档
 * @param newObjects 新插入的版本对象数（其余复用已有对象）
 */
public record DocWriteResult(
        Long docId, Long versionId, int versionNo, boolean created, int newObjects) {}
