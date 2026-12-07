package com.xuejiai.aaf.module.asset.vo;

/** 模型文件上传结果：与通用上传结果对齐，fileId 必有；模型文件不提供直链，不返回 url/key。 */
public record AssetModelFileVO(
        Long fileId, String fileName, String format, long fileSize, String contentHash) {}
