package com.xuejiai.aaf.module.asset.controller;

import java.nio.charset.StandardCharsets;

import org.springframework.core.io.InputStreamResource;
import org.springframework.core.io.Resource;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;

import com.xuejiai.aaf.module.asset.service.AssetModelFileContent;

/** 模型文件响应：glTF MIME、inline、nosniff，流式写出；管理后台与知识库侧预览共用。 */
final class AssetModelFileResponses {

    private AssetModelFileResponses() {}

    static ResponseEntity<Resource> inline(AssetModelFileContent content) {
        var disposition =
                ContentDisposition.inline()
                        .filename(content.fileName(), StandardCharsets.UTF_8)
                        .build();
        var response =
                ResponseEntity.ok()
                        .header(HttpHeaders.CONTENT_DISPOSITION, disposition.toString())
                        .header("X-Content-Type-Options", "nosniff")
                        .contentType(MediaType.parseMediaType(content.contentType()));
        if (content.size() != null) {
            response.contentLength(content.size());
        }
        return response.body(new InputStreamResource(content.input()));
    }
}
