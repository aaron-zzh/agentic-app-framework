package com.xuejiai.aaf.autodev.doc.vo;

import jakarta.validation.constraints.NotBlank;

/** 按需导入开发文档请求：path 为 docs/ 下的单个 md 文件或目录，相对项目根目录。 */
public record AutodevDocImportDTO(@NotBlank String path) {}
