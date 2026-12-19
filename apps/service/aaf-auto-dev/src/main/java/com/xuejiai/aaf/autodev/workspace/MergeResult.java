package com.xuejiai.aaf.autodev.workspace;

import java.util.List;

/**
 * 合并任务分支的结果。
 *
 * @param merged 是否合并成功
 * @param commit 合并成功后集成分支的提交；失败时为空
 * @param conflictFiles 冲突文件；成功时为空
 */
public record MergeResult(boolean merged, String commit, List<String> conflictFiles) {

    static MergeResult success(String commit) {
        return new MergeResult(true, commit, List.of());
    }

    static MergeResult conflict(List<String> files) {
        return new MergeResult(false, null, List.copyOf(files));
    }
}
