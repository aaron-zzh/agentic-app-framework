package com.xuejiai.aaf.autodev.task.vo;

import java.util.List;

import com.xuejiai.aaf.autodev.model.TaskKind;
import com.xuejiai.aaf.autodev.task.DevTaskService;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/**
 * 创建或编辑草稿任务的请求。
 *
 * @param kind 缺省为 OTHER
 * @param writeScope 写入范围，相对于项目根目录的 glob 模式；除规划任务外必须非空
 * @param dependsOn 依赖的任务 ID，必须在同一项目内
 */
public record TaskSaveDTO(
        @NotBlank @Size(max = 200) String title,
        String description,
        String acceptance,
        TaskKind kind,
        @Size(max = 50) List<@NotBlank @Size(max = 300) String> writeScope,
        @Size(max = 50) List<@NotBlank @Size(max = 500) String> refs,
        @Size(max = 50) List<Long> dependsOn) {

    public DevTaskService.Draft toDraft() {
        return new DevTaskService.Draft(
                title, description, acceptance, kind, writeScope, refs, dependsOn);
    }
}
