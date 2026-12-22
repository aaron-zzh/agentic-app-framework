package com.xuejiai.aaf.module.sdoc.imports;

import java.util.List;

import com.xuejiai.aaf.module.sdoc.media.CourseSettings;

/**
 * 提交导入（GraphQL {@code SdocImportInput}）。
 *
 * @param target 追加目标的 uid 或短码；与 typeName 二选一
 * @param typeName 新建的业务类型名（如「演示」「文档」）；与 target 二选一
 * @param fileIds 平台文件 id，按合并顺序；一次至多 20 个
 * @param title 新建的标题；为空时取第一个文件名
 * @param position 追加位置：演示插在第几页之后（0 为最前）；为空时在末尾
 * @param ratio 舞台比例：standard（默认）/ pdf（跟随 PDF 页面）
 * @param next 导入成功后依次自动提交的任务（AAF-144，逐步审核为 OUTLINE，一键生成为 OUTLINE、TRANSCRIPT）；为空时不串联
 * @param course 课程设定（AAF-144 #14414）：只用于新建演示，写入内容根单元 {@code data.course}；追加时忽略
 * @param autoApprove 一键生成（AAF-144 #14419）：随串联传给大纲、讲稿任务，大纲自动确认、无风险且不超时的页自动通过；串联不得含配音、数字人、导出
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
        CourseSettings course,
        Boolean autoApprove,
        String idempotencyKey) {}
