package com.xuejiai.aaf.module.ai.aigc.brand.vo;

/** 品牌资料版本引用的文档：固定到精确文档版本，标题随版本冻结。 */
public record AigcBrandProfileDocumentRefVO(
        Long documentId, Long documentVersionId, String title, String role) {}
