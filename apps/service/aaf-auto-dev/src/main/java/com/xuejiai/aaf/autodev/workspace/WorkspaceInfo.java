package com.xuejiai.aaf.autodev.workspace;

/**
 * 任务的工作区。
 *
 * @param path 工作目录；隔离时是任务专属 worktree，不隔离时就是项目根目录
 * @param branch 任务分支；不隔离时为空
 * @param baseCommit 任务分支的基线提交；不隔离时为空
 * @param isolated 是否在独立 worktree 中。非 git 项目为 false，直接在项目目录里运行
 */
public record WorkspaceInfo(String path, String branch, String baseCommit, boolean isolated) {

    static WorkspaceInfo shared(String projectRoot) {
        return new WorkspaceInfo(projectRoot, null, null, false);
    }
}
