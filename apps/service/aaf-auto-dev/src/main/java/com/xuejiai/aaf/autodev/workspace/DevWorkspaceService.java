package com.xuejiai.aaf.autodev.workspace;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.InvalidPathException;
import java.nio.file.Path;
import java.time.Duration;
import java.util.Arrays;
import java.util.List;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.locks.ReentrantLock;
import java.util.regex.Pattern;

import org.springframework.boot.autoconfigure.condition.ConditionalOnBooleanProperty;
import org.springframework.stereotype.Service;

import com.xuejiai.aaf.autodev.config.AutodevProperties;
import com.xuejiai.aaf.autodev.model.DevProject;
import com.xuejiai.aaf.autodev.model.DevTask;
import com.xuejiai.aaf.common.exception.BusinessException;
import com.xuejiai.aaf.common.exception.GlobalErrorCode;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;

/**
 * 任务工作区：git worktree 的创建与清理、提交、改动查询、串行合并。
 *
 * <p>只有 git 仓库项目才隔离。非 git 项目返回的工作区就是项目根目录本身，没有分支和基线，调用方据此判断（见 {@link
 * WorkspaceInfo#isolated()}）。其他方法都只对隔离的工作区有意义，且路径必须位于 {@code aaf.autodev.worktree-root} 之下。
 */
@Slf4j
@Service
@ConditionalOnBooleanProperty(name = "aaf.autodev.enabled")
@RequiredArgsConstructor
public class DevWorkspaceService {

    private static final String TASK_BRANCH_PREFIX = "aaf/task-";
    private static final String INTEGRATION_DIR = "_integration";

    /** worktree 检出整个仓库，大仓库实测约 44 秒，留足余量。 */
    private static final Duration WORKTREE_TIMEOUT = Duration.ofMinutes(5);

    private static final Duration DEFAULT_TIMEOUT = Duration.ofSeconds(60);

    /** diff 文本上限，超出截断，避免一次返回过大的内容。 */
    private static final int MAX_DIFF_CHARS = 500_000;

    private static final int MAX_DIR_NAME_LENGTH = 40;

    private static final Pattern REF_NAME = Pattern.compile("[A-Za-z0-9][A-Za-z0-9._/-]{0,98}");
    private static final Pattern TASK_BRANCH = Pattern.compile("aaf/task-\\d{1,9}");
    private static final Pattern COMMIT_SHA = Pattern.compile("[0-9a-f]{7,64}");
    private static final Pattern UNSAFE_DIR_CHARS = Pattern.compile("[^A-Za-z0-9_-]+");

    /** 系统自己产生的提交使用的身份，不依赖本机 git 的全局配置。 */
    private static final String[] IDENTITY = {
        "-c", "user.name=aaf-autodev", "-c", "user.email=aaf-autodev@localhost"
    };

    private final AutodevProperties properties;
    private final ConcurrentHashMap<Long, ReentrantLock> mergeLocks = new ConcurrentHashMap<>();

    /** 项目根目录本身是 git 仓库的顶层目录时为 true。子目录、非仓库、本机没有 git 都返回 false。 */
    public boolean isGitRepository(String projectRoot) {
        try {
            var root = Path.of(projectRoot);
            var top = GitCommand.run(root, DEFAULT_TIMEOUT, "rev-parse", "--show-toplevel");
            return Path.of(top).toRealPath().equals(root.toRealPath());
        } catch (GitCommandException | IOException | InvalidPathException e) {
            return false;
        }
    }

    /** 为任务准备工作区。git 项目创建 worktree 和任务分支，基线取集成分支（不存在时先从主分支创建）；非 git 项目直接使用项目根目录。 */
    public WorkspaceInfo prepare(DevProject project, int seq) {
        if (!isGitRepository(project.rootPath())) {
            return WorkspaceInfo.shared(project.rootPath());
        }
        var repo = Path.of(project.rootPath());
        ensureIntegrationBranch(project, repo);
        var baseCommit =
                GitCommand.run(
                        repo,
                        DEFAULT_TIMEOUT,
                        "rev-parse",
                        "refs/heads/" + requireRef(project.integrationBranch()) + "^{commit}");
        var branch = TASK_BRANCH_PREFIX + seq;
        var path = projectDir(project).resolve("task-" + seq);
        createParent(path);
        GitCommand.run(
                repo,
                WORKTREE_TIMEOUT,
                "worktree",
                "add",
                "-b",
                branch,
                path.toString(),
                baseCommit);
        return new WorkspaceInfo(path.toString(), branch, baseCommit, true);
    }

    /** 移除任务的 worktree 并删除任务分支。非隔离的任务不做任何事，绝不会触碰项目目录。 */
    public void remove(DevProject project, DevTask task) {
        if (task.branch() == null || task.worktreePath() == null) {
            return;
        }
        requireTaskBranch(task.branch());
        var path = managed(task.worktreePath());
        var repo = Path.of(project.rootPath());
        try {
            GitCommand.run(repo, DEFAULT_TIMEOUT, "worktree", "remove", "--force", path.toString());
        } catch (GitCommandException e) {
            log.warn("移除 worktree 失败，尝试清理失效记录：{}", e.getMessage());
            runQuietly(repo, "worktree", "prune");
        }
        runQuietly(repo, "branch", "-D", task.branch());
    }

    /** 把工作区里的全部改动提交一次（无改动则不提交），返回当前 HEAD。会话结束后调用，使 {@code base..HEAD} 能看到全部改动。 */
    public String commitAll(String worktreePath, String message) {
        var dir = managed(worktreePath);
        GitCommand.run(dir, DEFAULT_TIMEOUT, "add", "-A");
        if (!GitCommand.run(dir, DEFAULT_TIMEOUT, "status", "--porcelain").isEmpty()) {
            GitCommand.run(
                    dir, DEFAULT_TIMEOUT, withIdentity("commit", "--no-verify", "-m", message));
        }
        return GitCommand.run(dir, DEFAULT_TIMEOUT, "rev-parse", "HEAD");
    }

    /** 相对基线的改动文件，路径以 {@code /} 分隔，供写入范围校验。 */
    public List<String> changedFiles(String worktreePath, String baseCommit) {
        var output =
                GitCommand.run(
                        managed(worktreePath),
                        DEFAULT_TIMEOUT,
                        "diff",
                        "--name-only",
                        requireSha(baseCommit) + "..HEAD");
        return output.isEmpty() ? List.of() : Arrays.stream(output.split("\\R")).toList();
    }

    /** 相对基线的完整 diff，超过上限时截断并在末尾标注。 */
    public String diff(String worktreePath, String baseCommit) {
        var output =
                GitCommand.run(
                        managed(worktreePath),
                        DEFAULT_TIMEOUT,
                        "diff",
                        requireSha(baseCommit) + "..HEAD");
        return output.length() <= MAX_DIFF_CHARS
                ? output
                : output.substring(0, MAX_DIFF_CHARS) + "\n…（diff 过长，已截断）";
    }

    /**
     * 把任务分支以普通合并（保留任务提交）并入集成分支。同一项目一次只合并一个。
     *
     * <p>在项目目录之外的专用 worktree 里检出集成分支操作。冲突时中止合并并返回冲突文件，不自动解决。
     */
    public MergeResult merge(DevProject project, String taskBranch) {
        requireTaskBranch(taskBranch);
        var lock = mergeLocks.computeIfAbsent(project.id(), id -> new ReentrantLock());
        lock.lock();
        try {
            var repo = Path.of(project.rootPath());
            ensureIntegrationBranch(project, repo);
            var dir = ensureIntegrationWorktree(project, repo);
            return mergeInto(dir, taskBranch);
        } finally {
            lock.unlock();
        }
    }

    private MergeResult mergeInto(Path dir, String taskBranch) {
        try {
            GitCommand.run(
                    dir,
                    DEFAULT_TIMEOUT,
                    withIdentity("merge", "--no-ff", "--no-edit", taskBranch));
        } catch (GitCommandException e) {
            var conflicts = conflictFiles(dir);
            abortMerge(dir);
            if (conflicts.isEmpty()) {
                throw e;
            }
            return MergeResult.conflict(conflicts);
        }
        return MergeResult.success(GitCommand.run(dir, DEFAULT_TIMEOUT, "rev-parse", "HEAD"));
    }

    private List<String> conflictFiles(Path dir) {
        var output = GitCommand.run(dir, DEFAULT_TIMEOUT, "diff", "--name-only", "--diff-filter=U");
        return output.isEmpty() ? List.of() : Arrays.stream(output.split("\\R")).toList();
    }

    private void abortMerge(Path dir) {
        try {
            GitCommand.run(dir, DEFAULT_TIMEOUT, "merge", "--abort");
        } catch (GitCommandException e) {
            log.warn("中止合并失败：{}", e.getMessage());
        }
    }

    /** 集成分支不存在时，从主分支（也不存在则从当前 HEAD）创建。只建分支，不动主目录的工作区。 */
    private void ensureIntegrationBranch(DevProject project, Path repo) {
        var integration = requireRef(project.integrationBranch());
        if (branchExists(repo, integration)) {
            return;
        }
        var start =
                branchExists(repo, requireRef(project.defaultBranch()))
                        ? project.defaultBranch()
                        : "HEAD";
        GitCommand.run(repo, DEFAULT_TIMEOUT, "branch", integration, start);
    }

    private Path ensureIntegrationWorktree(DevProject project, Path repo) {
        var dir = projectDir(project).resolve(INTEGRATION_DIR);
        if (!Files.isDirectory(dir)) {
            createParent(dir);
            GitCommand.run(
                    repo,
                    WORKTREE_TIMEOUT,
                    "worktree",
                    "add",
                    dir.toString(),
                    requireRef(project.integrationBranch()));
        }
        return dir;
    }

    private boolean branchExists(Path repo, String branch) {
        try {
            GitCommand.run(
                    repo,
                    DEFAULT_TIMEOUT,
                    "rev-parse",
                    "--verify",
                    "--quiet",
                    "refs/heads/" + requireRef(branch));
            return true;
        } catch (GitCommandException e) {
            if (e.getExitCode() == 1) {
                return false;
            }
            throw e;
        }
    }

    private void runQuietly(Path repo, String... args) {
        try {
            GitCommand.run(repo, DEFAULT_TIMEOUT, args);
        } catch (GitCommandException e) {
            log.warn("清理失败，已忽略：{}", e.getMessage());
        }
    }

    private static String[] withIdentity(String... args) {
        var all = new String[IDENTITY.length + args.length];
        System.arraycopy(IDENTITY, 0, all, 0, IDENTITY.length);
        System.arraycopy(args, 0, all, IDENTITY.length, args.length);
        return all;
    }

    /** 某个项目所有工作目录的父目录：{@code <worktreeRoot>/p<项目id>-<项目名>}。 */
    private Path projectDir(DevProject project) {
        var name = UNSAFE_DIR_CHARS.matcher(project.name()).replaceAll("-");
        if (name.length() > MAX_DIR_NAME_LENGTH) {
            name = name.substring(0, MAX_DIR_NAME_LENGTH);
        }
        return managed(root().resolve("p" + project.id() + "-" + name).toString());
    }

    private Path root() {
        var configured = properties.worktreeRoot();
        var root =
                configured != null
                        ? configured
                        : Path.of(System.getProperty("user.home"), ".aaf", "autodev", "worktrees");
        return root.toAbsolutePath().normalize();
    }

    /** 规范化路径并确认位于工作根目录之下，防止越出。 */
    private Path managed(String path) {
        var normalized = Path.of(path).toAbsolutePath().normalize();
        if (!normalized.startsWith(root())) {
            throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "工作目录不在受管范围内：" + path);
        }
        return normalized;
    }

    private static void createParent(Path path) {
        try {
            Files.createDirectories(path.getParent());
        } catch (IOException e) {
            throw new UncheckedIOException("无法创建工作目录：" + path.getParent(), e);
        }
    }

    private static String requireRef(String ref) {
        if (ref == null
                || !REF_NAME.matcher(ref).matches()
                || ref.contains("..")
                || ref.contains("//")
                || ref.endsWith("/")
                || ref.endsWith(".")
                || ref.endsWith(".lock")) {
            throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "分支名不合法：" + ref);
        }
        return ref;
    }

    private static void requireTaskBranch(String branch) {
        if (branch == null || !TASK_BRANCH.matcher(branch).matches()) {
            throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "任务分支名不合法：" + branch);
        }
    }

    private static String requireSha(String sha) {
        if (sha == null || !COMMIT_SHA.matcher(sha).matches()) {
            throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "基线提交不合法：" + sha);
        }
        return sha;
    }
}
