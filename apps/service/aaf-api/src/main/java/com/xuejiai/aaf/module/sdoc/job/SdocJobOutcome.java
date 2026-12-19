package com.xuejiai.aaf.module.sdoc.job;

import java.util.Map;

/**
 * 任务执行结果。
 *
 * @param targetDocId 生成或追加的文档内部 id
 * @param result 按种类的结果（如导入的 handlerKey、docUid、versionNo）
 * @param report 报告（跳过、截断、近似的内容）；没有时为空
 */
public record SdocJobOutcome(Long targetDocId, Map<String, Object> result, Object report) {}
