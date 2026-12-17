package com.xuejiai.aaf.module.sdoc.doc.vo;

import java.util.List;

import com.xuejiai.aaf.module.sdoc.doc.service.SdocDocSection;

/**
 * GraphQL {@code SdocDocFilter}：各项为空时不参与筛选，可组合。
 *
 * @param section 分区
 * @param type 类型短码，含其子类型，如 {@code t-presentation}
 * @param parent 上级文档的 uid 或短码：列它 contains 的文档，按包含顺序
 * @param tag 标签
 * @param refs 按 uid 或短码批量取，至多 200 个
 */
public record SdocDocFilterInput(
        SdocDocSection section, String type, String parent, String tag, List<String> refs) {}
