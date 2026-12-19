package com.xuejiai.aaf.autodev.project;

import java.util.EnumSet;
import java.util.List;
import java.util.regex.Pattern;

import org.springframework.boot.autoconfigure.condition.ConditionalOnBooleanProperty;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.dao.OptimisticLockingFailureException;
import org.springframework.stereotype.Service;

import com.xuejiai.aaf.autodev.model.DevProject;
import com.xuejiai.aaf.autodev.model.TaskStatus;
import com.xuejiai.aaf.autodev.project.vo.ProjectCreateDTO;
import com.xuejiai.aaf.autodev.project.vo.ProjectUpdateDTO;
import com.xuejiai.aaf.autodev.project.vo.ProjectVO;
import com.xuejiai.aaf.autodev.repository.DevProjectRepository;
import com.xuejiai.aaf.autodev.repository.DevTaskRepository;
import com.xuejiai.aaf.common.exception.BusinessException;
import com.xuejiai.aaf.common.exception.GlobalErrorCode;

import lombok.RequiredArgsConstructor;

/** 开发项目管理：创建、查询、修改设置、删除。 */
@Service
@ConditionalOnBooleanProperty(name = "aaf.autodev.enabled")
@RequiredArgsConstructor
public class DevProjectService {

    private static final String DEFAULT_BRANCH = "main";
    private static final String INTEGRATION_BRANCH_PREFIX = "aaf/dev-";
    private static final int DEFAULT_CONCURRENCY = 2;

    /** 默认集成分支名的项目名片段上限，使 {@code aaf/dev-} 前缀加片段不超过分支名长度限制。 */
    private static final int MAX_SAFE_NAME_LENGTH = 80;

    /** 分支名会传给 git 命令行，只允许安全字符，且不得含 {@code ..}、连续斜杠或以点、斜杠结尾。 */
    private static final Pattern BRANCH_NAME = Pattern.compile("[A-Za-z0-9][A-Za-z0-9._/-]{0,98}");

    private static final Pattern UNSAFE_NAME_CHARS = Pattern.compile("[^A-Za-z0-9_-]+");

    /** 占用并发名额、正在使用工作目录的状态，存在这些任务的项目不能删除。 */
    private static final EnumSet<TaskStatus> ACTIVE_STATUSES =
            EnumSet.of(TaskStatus.RUNNING, TaskStatus.WAITING_INPUT, TaskStatus.VERIFYING);

    private final DevProjectRepository projects;
    private final DevTaskRepository tasks;
    private final ProjectPathGuard pathGuard;

    public List<ProjectVO> list() {
        return projects.findAll().stream().map(ProjectVO::from).toList();
    }

    public ProjectVO get(long id) {
        return ProjectVO.from(load(id));
    }

    public ProjectVO create(ProjectCreateDTO dto) {
        var rootPath = pathGuard.resolve(dto.rootPath());
        if (projects.findByRootPath(rootPath).isPresent()) {
            throw conflict("该目录已是开发项目：" + rootPath);
        }
        var defaultBranch = branchOrDefault(dto.defaultBranch(), DEFAULT_BRANCH);
        var integrationBranch =
                branchOrDefault(
                        dto.integrationBranch(), INTEGRATION_BRANCH_PREFIX + safeName(dto.name()));
        var project =
                new DevProject(
                        null,
                        dto.name().trim(),
                        rootPath,
                        defaultBranch,
                        integrationBranch,
                        listOrEmpty(dto.verifyCommands()),
                        listOrEmpty(dto.exclusiveFiles()),
                        dto.maxConcurrency() == null ? DEFAULT_CONCURRENCY : dto.maxConcurrency(),
                        Boolean.TRUE.equals(dto.autoStart()),
                        null,
                        null,
                        null,
                        0);
        try {
            return ProjectVO.from(projects.insert(project));
        } catch (DuplicateKeyException e) {
            // 并发创建同一目录时，唯一约束兜底
            throw conflict("该目录已是开发项目：" + rootPath);
        }
    }

    public ProjectVO update(long id, ProjectUpdateDTO dto) {
        var current = load(id);
        var updated =
                new DevProject(
                        current.id(),
                        dto.name().trim(),
                        current.rootPath(),
                        requireBranch(dto.defaultBranch()),
                        requireBranch(dto.integrationBranch()),
                        listOrEmpty(dto.verifyCommands()),
                        listOrEmpty(dto.exclusiveFiles()),
                        dto.maxConcurrency(),
                        dto.autoStart(),
                        current.permissionRules(),
                        current.createdAt(),
                        current.updatedAt(),
                        dto.version());
        try {
            return ProjectVO.from(projects.update(updated));
        } catch (OptimisticLockingFailureException e) {
            throw conflict("项目已被修改，请刷新后重试");
        }
    }

    public void delete(long id) {
        load(id);
        if (!tasks.findByProjectAndStatuses(id, ACTIVE_STATUSES).isEmpty()) {
            throw conflict("项目下有运行中的任务，请先取消后再删除");
        }
        projects.deleteById(id);
    }

    private DevProject load(long id) {
        return projects.findById(id).orElseThrow(() -> new BusinessException(404, "项目不存在：" + id));
    }

    private static String branchOrDefault(String branch, String fallback) {
        return branch == null || branch.isBlank() ? fallback : requireBranch(branch);
    }

    private static String requireBranch(String branch) {
        var name = branch.trim();
        if (!BRANCH_NAME.matcher(name).matches()
                || name.contains("..")
                || name.contains("//")
                || name.endsWith("/")
                || name.endsWith(".")
                || name.endsWith(".lock")) {
            throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "分支名不合法：" + name);
        }
        return name;
    }

    /** 项目名转成可用于分支名的片段，只保留字母、数字、下划线和连字符。 */
    private static String safeName(String name) {
        var safe = UNSAFE_NAME_CHARS.matcher(name.trim()).replaceAll("-");
        safe = safe.replaceAll("^-+|-+$", "");
        if (safe.length() > MAX_SAFE_NAME_LENGTH) {
            safe = safe.substring(0, MAX_SAFE_NAME_LENGTH);
        }
        return safe.isEmpty() ? "project" : safe;
    }

    private static List<String> listOrEmpty(List<String> values) {
        return values == null ? List.of() : values.stream().map(String::trim).toList();
    }

    private static BusinessException conflict(String message) {
        return new BusinessException(409, message);
    }
}
