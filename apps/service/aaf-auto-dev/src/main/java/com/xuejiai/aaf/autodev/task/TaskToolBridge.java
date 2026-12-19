package com.xuejiai.aaf.autodev.task;

import java.io.File;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

import org.springframework.boot.autoconfigure.condition.ConditionalOnBooleanProperty;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Component;

import com.xuejiai.aaf.autodev.acp.client.AcpMcpServer;
import com.xuejiai.aaf.autodev.model.DevTask;
import com.xuejiai.aaf.autodev.model.TaskKind;
import com.xuejiai.aaf.autodev.model.TaskOrigin;
import com.xuejiai.aaf.common.exception.BusinessException;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import tools.jackson.databind.JsonNode;

/**
 * 任务工具的主进程一侧：为每个会话签发令牌、生成注入会话的 MCP 服务定义，并处理 {@link TaskToolServer} 回调过来的工具调用。
 *
 * <p>令牌绑定会话所属的任务和工具种类，会话结束即作废。回调端点由 REST 层暴露，调用 {@link #call}。
 */
@Slf4j
@Component
@ConditionalOnBooleanProperty(name = "aaf.autodev.enabled")
@RequiredArgsConstructor
public class TaskToolBridge {

    /** 注入会话的 MCP 服务名，授权规则据此放行。 */
    public static final String SERVER_NAME = "aaf-dev-tasks";

    public static final String TOOL_PROPOSE = "dev_task_propose";
    public static final String TOOL_REPORT = "dev_task_report";

    /** 回调端点的路径，REST 层按此注册。 */
    public static final String CALLBACK_PATH = "/api/autodev/internal/task-tools";

    private static final int MAX_PROPOSED_TASKS = 30;
    private static final String SPRING_LAUNCHER =
            "org.springframework.boot.loader.launch.PropertiesLauncher";

    /**
     * 工具调用的结果，序列化为 {@code {"text": ..., "error": ...}} 返回给 {@link TaskToolServer}。
     *
     * @param error 为 true 时 agent 会把它当作工具错误，能看到原因并修正
     */
    public record ToolResult(String text, boolean error) {}

    private record ToolContext(long taskId, long projectId, boolean planning, Path argsFile) {}

    private final DevTaskService taskService;
    private final Environment environment;
    private final ConcurrentHashMap<String, ToolContext> contexts = new ConcurrentHashMap<>();

    /** 为一个任务的会话签发令牌，并返回要注入会话的 MCP 服务定义。规划任务得到提交工具，其余得到汇报工具。 */
    public AcpMcpServer serverFor(DevTask task) {
        var planning = task.kind() == TaskKind.PLAN;
        var token = UUID.randomUUID().toString();
        var argsFile = writeLaunchArgs();
        contexts.put(token, new ToolContext(task.id(), task.projectId(), planning, argsFile));
        var env = new HashMap<String, String>();
        env.put("AUTODEV_TOOL_URL", callbackUrl());
        env.put("AUTODEV_TOOL_TOKEN", token);
        env.put("AUTODEV_TOOL_KIND", planning ? "plan" : "exec");
        return new AcpMcpServer(SERVER_NAME, javaExecutable(), List.of("@" + argsFile), env);
    }

    /** 任务的会话结束后作废它的令牌，并清理启动参数文件。 */
    public void revoke(long taskId) {
        contexts.entrySet().removeIf(entry -> release(entry.getValue(), taskId));
    }

    /** 处理一次工具调用。令牌无效、工具与会话不匹配、参数不合法都作为工具错误返回。 */
    public ToolResult call(String token, String tool, JsonNode arguments) {
        var context = token == null ? null : contexts.get(token);
        if (context == null) {
            return new ToolResult("令牌无效，或会话已结束", true);
        }
        try {
            if (TOOL_PROPOSE.equals(tool) && context.planning()) {
                return propose(context, arguments);
            }
            if (TOOL_REPORT.equals(tool) && !context.planning()) {
                return report(context, arguments);
            }
            return new ToolResult("当前会话不能使用该工具：" + tool, true);
        } catch (BusinessException e) {
            return new ToolResult(e.getMessage(), true);
        }
    }

    private ToolResult propose(ToolContext context, JsonNode arguments) {
        var items = arguments.path("tasks");
        if (!items.isArray() || items.isEmpty()) {
            return new ToolResult("tasks 不能为空", true);
        }
        if (items.size() > MAX_PROPOSED_TASKS) {
            return new ToolResult("一次最多提交 " + MAX_PROPOSED_TASKS + " 个任务，请精简或分批", true);
        }
        var errors = new ArrayList<String>();
        var drafts = parseDrafts(items, errors);
        if (!errors.isEmpty()) {
            return new ToolResult("任务列表有问题，未创建任何任务：\n" + String.join("\n", errors), true);
        }
        return createAll(context, drafts);
    }

    /** 按顺序创建草稿，依赖只能指向前面已创建的任务，所以不会成环。 */
    private ToolResult createAll(ToolContext context, List<ParsedDraft> drafts) {
        var idsByTitle = new HashMap<String, Long>();
        var created = new ArrayList<DevTask>();
        for (var parsed : drafts) {
            var dependsOn = parsed.dependsOnTitles().stream().map(idsByTitle::get).toList();
            var draft =
                    new DevTaskService.Draft(
                            parsed.title(),
                            parsed.description(),
                            parsed.acceptance(),
                            parsed.kind(),
                            parsed.writeScope(),
                            List.of(),
                            dependsOn);
            try {
                var task =
                        taskService.create(
                                context.projectId(),
                                draft,
                                TaskOrigin.ASSISTANT,
                                "plan:" + context.taskId());
                created.add(task);
                idsByTitle.put(parsed.title(), task.id());
            } catch (BusinessException e) {
                return new ToolResult(
                        "已创建 %d 个，创建「%s」时失败：%s"
                                .formatted(created.size(), parsed.title(), e.getMessage()),
                        true);
            }
        }
        var lines = created.stream().map(task -> "#" + task.seq() + " " + task.title()).toList();
        return new ToolResult(
                "已创建 %d 个任务草稿：\n%s".formatted(created.size(), String.join("\n", lines)), false);
    }

    private record ParsedDraft(
            String title,
            String description,
            String acceptance,
            TaskKind kind,
            List<String> writeScope,
            List<String> dependsOnTitles) {}

    private List<ParsedDraft> parseDrafts(JsonNode items, List<String> errors) {
        var drafts = new ArrayList<ParsedDraft>();
        var seenTitles = new ArrayList<String>();
        for (var index = 0; index < items.size(); index++) {
            var item = items.get(index);
            var label = "第 " + (index + 1) + " 个";
            var title = item.path("title").asString("").strip();
            if (title.isEmpty()) {
                errors.add(label + "：缺少 title");
                continue;
            }
            if (seenTitles.contains(title)) {
                errors.add(label + "：标题重复「" + title + "」");
            }
            var kind = parseKind(item.path("kind").asString(""), label, errors);
            var scope = strings(item.path("writeScope"));
            if (scope.isEmpty()) {
                errors.add(label + "：writeScope 不能为空");
            }
            var dependsOn = strings(item.path("dependsOn"));
            for (var dependency : dependsOn) {
                if (!seenTitles.contains(dependency)) {
                    errors.add(label + "：依赖「" + dependency + "」必须是列表中排在前面的任务标题");
                }
            }
            seenTitles.add(title);
            drafts.add(
                    new ParsedDraft(
                            title,
                            item.path("description").asString(""),
                            item.path("acceptance").asString(""),
                            kind,
                            scope,
                            dependsOn));
        }
        return drafts;
    }

    private static TaskKind parseKind(String text, String label, List<String> errors) {
        if (text.isBlank()) {
            return TaskKind.OTHER;
        }
        try {
            var kind = TaskKind.valueOf(text.strip().toUpperCase());
            if (kind == TaskKind.PLAN) {
                errors.add(label + "：不能提交规划类型的任务");
            }
            return kind;
        } catch (IllegalArgumentException e) {
            errors.add(label + "：kind 不合法「" + text + "」");
            return TaskKind.OTHER;
        }
    }

    private ToolResult report(ToolContext context, JsonNode arguments) {
        var summary = arguments.path("summary").asString("").strip();
        if (summary.isEmpty()) {
            return new ToolResult("summary 不能为空", true);
        }
        var issues = strings(arguments.path("issues"));
        var text =
                issues.isEmpty()
                        ? summary
                        : summary + "\n\n遗留问题：\n- " + String.join("\n- ", issues);
        taskService.recordResult(context.taskId(), text);
        return new ToolResult("已记录", false);
    }

    private static List<String> strings(JsonNode node) {
        var values = new ArrayList<String>();
        if (node.isArray()) {
            for (var item : node) {
                var text = item.asString("").strip();
                if (!text.isEmpty()) {
                    values.add(text);
                }
            }
        }
        return values;
    }

    private boolean release(ToolContext context, long taskId) {
        if (context.taskId() != taskId) {
            return false;
        }
        try {
            Files.deleteIfExists(context.argsFile());
        } catch (IOException e) {
            log.warn("清理 MCP 启动参数文件失败：{}", context.argsFile());
        }
        return true;
    }

    private String callbackUrl() {
        var port =
                environment.getProperty(
                        "local.server.port", environment.getProperty("server.port", "8080"));
        var contextPath = environment.getProperty("server.servlet.context-path", "");
        var prefix =
                contextPath.endsWith("/")
                        ? contextPath.substring(0, contextPath.length() - 1)
                        : contextPath;
        return "http://" + callbackHost() + ":" + port + prefix + CALLBACK_PATH;
    }

    /** 服务监听了指定地址时用该地址，否则用回环地址。子进程与服务在同一台机器上。 */
    private String callbackHost() {
        var address = environment.getProperty("server.address", "").strip();
        if (address.isEmpty() || address.equals("0.0.0.0") || address.equals("::")) {
            return "127.0.0.1";
        }
        return address.contains(":") && !address.startsWith("[") ? "[" + address + "]" : address;
    }

    private static String javaExecutable() {
        return ProcessHandle.current()
                .info()
                .command()
                .orElseGet(
                        () -> Path.of(System.getProperty("java.home"), "bin", "java").toString());
    }

    /**
     * 把启动 {@link TaskToolServer} 的 JVM 参数写进参数文件，由 {@code java @文件} 展开。开发环境的类路径很长，直接放命令行可能超过 Windows
     * 的长度上限。 打成单个可执行 jar 运行时，经 Spring 的启动器指定主类。
     */
    private static Path writeLaunchArgs() {
        var classPath = System.getProperty("java.class.path");
        var lines = new ArrayList<String>();
        var singleJar = !classPath.contains(File.pathSeparator) && classPath.endsWith(".jar");
        if (singleJar) {
            lines.add("-Dloader.main=" + TaskToolServer.class.getName());
        }
        lines.add("-cp");
        lines.add(classPath);
        lines.add(singleJar ? SPRING_LAUNCHER : TaskToolServer.class.getName());
        try {
            var file = Files.createTempFile("aaf-autodev-mcp-", ".args");
            Files.write(
                    file,
                    lines.stream().map(TaskToolBridge::quote).toList(),
                    StandardCharsets.UTF_8);
            return file;
        } catch (IOException e) {
            throw new UncheckedIOException("无法写入 MCP 启动参数文件", e);
        }
    }

    /** 参数文件里的值用双引号包住，反斜杠和引号需要转义。 */
    private static String quote(String value) {
        return "\"" + value.replace("\\", "\\\\").replace("\"", "\\\"") + "\"";
    }
}
