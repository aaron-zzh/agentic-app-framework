package com.xuejiai.aaf.module.asset.service;

import com.xuejiai.aaf.module.asset.domain.AssetModelFormat;

/**
 * 通过所有者、大小、MIME 与文件头重读校验的模型文件，供资产创建与替换共用。
 *
 * @param filePath 存储对象 key
 * @param contentHash 文件内容 SHA-256（十六进制）
 */
public record ResolvedModelFile(
        Long fileId,
        String filePath,
        String fileName,
        AssetModelFormat format,
        long size,
        String contentHash) {}
