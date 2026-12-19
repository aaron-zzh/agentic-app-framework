package com.xuejiai.aaf.module.sdoc.imports;

import java.util.List;

/**
 * 提交导入（GraphQL {@code SdocImportInput}）。
 *
 * @param target 追加目标的 uid 或短码；与 typeName 二选一
 * @param typeName 新建的业务类型名（如「演示」「文档」）；与 target 二选一
 * @param fileIds 平台文件 id，按合并顺序；一次至多 20 个
 * @param title 新建的标题；为空时取第一个文件名
 * @param position 追加位置：演示插在第几页之后（0 为最前）；为空时在末尾
 * @param ratio 舞台比例：standard（默认）/ pdf（跟随 PDF 页面）
 * @param next 导入成功后依次自动提交的任务（AAF-144，如 TRANSCRIPT、NARRATION、AVATAR）；为空时不串联
 * @param voice 串联配音的音色
 * @param rate 串联配音的语速
 * @param digitalHumanId 串联数字人一步的数字人 id
 * @param idempotencyKey 幂等键，同一次提交重复调用返回同一任务
 */
public record SdocImportInput(
        String target,
        String typeName,
        List<String> fileIds,
        String title,
        Integer position,
        String ratio,
        List<String> next,
        String voice,
        Double rate,
        String digitalHumanId,
        String idempotencyKey) {}
