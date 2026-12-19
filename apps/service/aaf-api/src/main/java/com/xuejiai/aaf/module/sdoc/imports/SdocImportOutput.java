package com.xuejiai.aaf.module.sdoc.imports;

import java.util.List;
import java.util.Map;

/**
 * 处理器的产出：整份文档的元数据、内容层与视图层，以及导入报告。
 *
 * @param meta 元数据（title、icon、summary、tags、views、defaultView 等），不含身份键
 * @param content 内容层
 * @param layouts 视图层；没有时为空
 * @param report 导入报告：跳过、截断、近似的内容
 */
public record SdocImportOutput(
        Map<String, Object> meta,
        Object content,
        Map<String, Object> layouts,
        List<String> report) {

    public SdocImportOutput {
        report = report == null ? List.of() : List.copyOf(report);
    }
}
