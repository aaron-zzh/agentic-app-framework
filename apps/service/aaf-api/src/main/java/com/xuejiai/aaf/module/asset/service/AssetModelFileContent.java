package com.xuejiai.aaf.module.asset.service;

import java.io.InputStream;

/**
 * 资产模型文件流，供预览接口流式写出。
 *
 * @param contentType 按格式规范化的 MIME，不取登记值
 */
public record AssetModelFileContent(
        InputStream input, String fileName, String contentType, Long size) {}
