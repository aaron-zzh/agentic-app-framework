---
level: Practice
layer: Model
purpose: 记录工具注册与调用的现状问题，以及统一工具中枢的目标方案与分步落地计划
status: draft
version: 0.1.0
date: 2026-12-19
author: AaronZZH & Kiro
tags:
  - 工具引擎
  - MCP
  - 沙箱
  - 工具网关
dependencies:
  - ../../intelligent/action-governance.md
  - ../../intelligent/skill/skill-tool-resolution.md
related:
  - ./tool-permission.md
  - ../meta/runtime-capability.md
scope:
  includes:
    - 各来源工具（内部方法、内置处理器、MCP、外部 API、沙箱脚本、工作流、Agent）的注册与元数据契约
    - 唯一调用入口、执行隔离、异步与性能约束
  excludes:
    - 有效工具交集与门禁语义（见 action-governance.md）
    - Skill 激活与工具声明（见 skill-tool-resolution.md）
gains:
  - 能说出一个工具从注册到执行经过哪些组件、在哪一步被拒绝
  - 能判断新接入的工具应实现哪种 Provider、需要声明哪些元数据
  - 能按落地步骤拆分 AAF-146 的技术任务
---

# 工具引擎

> 状态：方案草稿，未经 architect 设计与人类审核。重构由 [AAF-146](../../../../task/backlog.md) 跟踪，属于 🔴 高风险。

## 定位与边界

工具引擎负责工具的注册发现、元数据、调用路由与执行隔离。授权语义（八层交集、七道门禁、HITL、置信度、预算）由 [动作治理](../../intelligent/action-governance.md) 定义，本篇只规定这些门禁在调用链上的位置，不重复其规则。

“中枢”指进程内的统一注册中心加唯一网关，不是消息队列。工具调用大多是毫秒到秒级的同步请求，全部经 MQ 会增加延迟与排错成本；只有长耗时工具走异步通道。

## 现状

### 注册来源

| 来源 | 注册方式 | 元数据来源 | 执行形态 |
|---|---|---|---|
| 内部类方法（天气、OCR、搜索等） | `@Tool` → `MethodToolCallbackProvider` → `ToolRegistry`，各 `XxxToolConfiguration` 再手写 `registerMeta` | 代码 `ToolMeta` 与 `ai_tool_catalog` 两处 | Spring AI `ToolCallback`，同步，字符串参数 |
| 内置系统工具（约 30 个） | 实现 `ContextAwareToolHandler` 的 Bean | 代码自声明，不查目录 | `Mono`，带 `InvocationContext` |
| MCP | `McpConnectionService.connect` 拉取后注册进 `ToolRegistry` | 目录表 | `ConnectorToolCallback`，内部 `.block()` |
| 工作流 | `WorkflowToolCallbackRegistrar` 手工包装 | 目录表 | `ToolCallback` |
| AI 生成脚本 | `GeneratedToolCallback` 调 `ScriptExecutor`（GraalVM JS） | 无，schema 固定 `{"type":"object"}` | 同步，超时写死 10 秒 |
| 外部 HTTP API | 无通用机制，逐个手写 `@Tool` 类 | — | — |

沙箱有两套接口：`ScriptExecutor`（`GraalVmScriptExecutor`，JS）与 `SandboxPort`（`GovernedSandboxAdapter`，子进程跑 python3/sh，只清空环境变量并限定目录，不是隔离）。

`ToolType` 枚举含 `HTTP/SCRIPT/WORKFLOW/AGENT`，但 `ToolRegistry.register()` 一律写 `FUNCTION` 与风险 `NONE`，类型只是标签，不决定执行方式。

### 调用链

| 链路 | 入口 | 使用方 | 已有门禁 |
|---|---|---|---|
| 旧链 | `ToolCallDispatcher.dispatchWithPermission` | 工作流 `ToolNode`、REST `ToolService` | 统一授权、置信度、`ToolPermissionChecker`、内容安全、积分 |
| 新链 | `DefaultToolGateway` → `RegistryToolPortAdapter` / `ConnectorActionPort` | AgentScope Agent | 可见性、策略、grant、参数、lease、receipt、升级为 Task |

同一工具从工作流和从 Agent 调用，受的约束不同。解析也有两套：`ToolResolver` / `ToolRegistry.resolveForRole` 与 `DefaultEffectiveToolResolver`。

### 已知问题

| 问题 | 位置 | 处置 |
|---|---|---|
| 角色白名单为空时返回全部工具（fail-open） | `ToolRegistry.resolveForRole` | #14601 已修复 |
| MCP 断开按描述里的 `[serverName]` 过滤，注册时没写该标记，工具不会注销 | `McpConnectionService.disconnect` | #14601 已修复 |
| 每次调用 `orderedStream().filter` 线性查找内置处理器 | `AgentScopeToolkitFactory`、`RegistryToolPortAdapter` | #14601 已修复 |
| `resolveByNames` 空列表返回全部工具 | `ToolResolver`（无外部调用方） | 随旧解析器一并删除 |
| `resolveForAssistant` 直接返回全部工具，`setWhitelist` 为空实现 | `ToolRegistry` | 随旧解析器一并删除 |
| 旧链里角色白名单只决定能否免确认，白名单外的只读和 NONE/LOW 风险工具仍可调用 | `ToolCallDispatcher` + `ToolPermissionChecker.checkDetailed` | 统一入口步骤，可见性以 EffectiveTools 为硬门槛 |
| `listTools` 或注册中途异常时 client 未进 `activeClients`，连接不会关闭 | `McpConnectionService.connect` | 统一契约步骤（MCP Provider 生命周期） |
| 内置处理器索引首次构建后不刷新 | #14601 引入的惰性索引 | 当前处理器均为单例，由注册中心快照替换 |
| MCP 工具无命名空间，跨 Server 同名静默覆盖 | `ToolRegistry` 按名字做全局 key | 统一契约步骤 |
| 子进程沙箱不能执行不可信代码 | `GovernedSandboxAdapter` | 扩展来源步骤 |
| `ToolRef` 只支持 version 1 且要求 `toolId == name` | `RegistryToolPortAdapter.resolveOne` | 统一契约步骤 |

## 目标架构

```text
           ┌──────────── ToolProvider SPI（来源适配）────────────┐
 Local(@AafTool) │ Builtin │ MCP │ HTTP/OpenAPI │ Sandbox │ Workflow │ Agent(A2A)
           └───────────────┬─────────────────────────────────────┘
                           ▼  discover() / 变更事件
                 ToolRegistry（不可变快照 + 目录覆盖层）
                           ▼
           EffectiveToolResolver（唯一解析器，结果冻结进 ExecutionProfileSnapshot）
                           ▼
   调用方：Agent / 工作流 ToolNode / REST / A2A / 对外 MCP Server
                           ▼
           ToolGateway（唯一调用入口，拦截器链，门禁语义见动作治理）
                           ▼
           ToolInvoker（各 Provider 执行器：隔板、超时、熔断）
```

## 契约

### 工具描述符

所有来源产出同一个 `ToolDescriptor`，取代 `ToolMeta`、`ToolCatalogEntry`、`ToolDefinition` 与处理器自声明。

| 分组 | 字段 |
|---|---|
| 标识 | `toolId = {provider}.{namespace}.{name}`（如 `local.weather.query`、`mcp.github.create_issue`）、`version`、可选的模型可见别名 |
| 契约 | `inputSchema`、`outputSchema`、描述、展示名、标签 / 工具集 |
| 治理 | `readOnly`、`reversible`、`riskLevel`、`requireConfirm`、`idempotencyRequired`、`permissionCode`、`entitlementCode`、`cost` |
| 执行 | `timeout`、`maxConcurrency`、`mode`（`SYNC` / `STREAM` / `LONG_RUNNING`）、`retryPolicy`、`cacheTtl` |

约束：

- `retryPolicy` 只允许只读或声明幂等的工具；`cacheTtl` 只允许只读工具。
- 元数据两层合并：代码或 Provider 声明基线，`ai_tool_catalog` 为运营覆盖层，**只能收紧**（停用、提高风险、加确认）；放宽必须单独审计。
- 同一 `toolId` 跨 Provider 重复为注册错误，fail-closed，不做隐式覆盖。

### Provider 与执行器

```java
public interface ToolProvider {
    String providerType();                    // local / builtin / mcp / http / sandbox / workflow / agent
    Flux<ToolDescriptor> discover();          // 启动与刷新
    Flux<ToolChangeEvent> changes();          // MCP list_changed、配置变更
    ToolInvoker invoker(ToolDescriptor descriptor);
}

public interface ToolInvoker {
    Mono<ToolResult> invoke(ToolCall call, InvocationContext context);
    Flux<ToolEvent> stream(ToolCall call, InvocationContext context); // 进度与流式输出
}
```

| 来源 | 落法 |
|---|---|
| 内部类方法 | 新增 `@AafTool` 注解在方法上声明治理与执行属性，扫描生成描述符，删除各 Configuration 的 `registerMeta` |
| 内置处理器 | `ContextAwareToolHandler` 作为 `ToolInvoker` 的一种实现保留 |
| MCP | 每个 Server 一个 Provider 实例并带命名空间；健康检查、退避重连、订阅 `tools/list_changed`；连接非阻塞 |
| 外部 API | 声明式 HTTP Provider：导入 OpenAPI 或配置 endpoint、参数映射与鉴权；凭证经 `CredentialVaultPort`；强制 SSRF 防护、域名白名单、响应大小上限 |
| 沙箱 | `ScriptExecutor` 并入 `SandboxPort`，后端可插拔：Graal JS 进程内跑轻量脚本，Python / Shell 进容器或 microVM（gVisor、Firecracker）或远程代码解释器；子进程实现仅限开发环境 |
| 工作流 / Agent | 已发布 AI Flow 与可委派 Agent 自动生成工具，不再手工注册 |

### 唯一入口与唯一解析器

- `DefaultToolGateway` 为唯一调用入口，改为拦截器链。旧链独有的置信度、内容安全、积分迁为拦截器，门禁顺序以 [动作治理](../../intelligent/action-governance.md#动作放行门禁链) 为准。
- `ToolNode` 与 REST 改走网关，由工作流执行构造 `InvocationContext`（租户、用户、流程实例作为 execution）。
- 删除 `ToolCallDispatcher`、`ToolResolver`、`ToolRegistry.resolveForRole`，不保留双路径。

### 绑定方式

授权边界不变，仍为动作治理定义的多层交集并 fail-closed。中枢在边界内提供：

| 能力 | 规则 |
|---|---|
| 工具集绑定 | MCP Server、OpenAPI 文档、一组业务工具可整体绑定到 System / Assistant / Role / Skill / Agent / 工作流节点 |
| 模式引用 | 允许 `mcp.github.*` 或标签选择器，冻结执行画像时展开为精确 `toolId@version` 列表；运行中新增的工具不进入已开始的执行，重试不漂移 |
| 按需加载 | 工具多时只暴露 `tool_search` 元工具，模型在 EffectiveTools 内检索后再加载 schema |
| 对外暴露 | 同一注册中心经对外 MCP Server 与 A2A 提供，复用同一网关 |

## 性能与异步

| 问题 | 约束 |
|---|---|
| 阻塞工具占线程 | 网关全程 `Mono`；阻塞 callback 放虚拟线程执行器，沙箱等 CPU 密集任务用独立有界池，不与 IO 混用 |
| 慢下游拖垮整体 | 按 Provider、按 MCP Server 设隔板与熔断，每个描述符独立超时 |
| 并行调用 | 只读工具允许并行；写动作在同一 Task 内按 lease 串行 |
| 长耗时工具 | `LONG_RUNNING` 立即返回受理结果与 jobId，结果经事件（DB outbox 或 Redis Stream）回传并唤醒 Agent；复用 `controlHandoff` 与 HITL 挂起恢复，不另建机制 |
| 进度反馈 | `stream()` 事件经 SSE 推送前端 |
| 查找开销 | 注册中心为按 `toolId` 索引的不可变快照，变更整体替换；目录本地缓存，多实例经 Redis pub/sub 失效 |
| 重复只读调用 | 声明 `cacheTtl` 的只读工具按“租户 + 参数哈希”缓存结果 |
| 大输出 | 超阈值结果存为产物，只向模型返回引用与摘要 |
| 可观测 | 每次调用一个 OTel span：toolId、provider、耗时、结果码、命中的门禁（与 AAF-124 二期对齐） |

## 落地步骤

| 步骤 | 内容 | 状态 |
|---|---|---|
| 风险修复 | fail-open、MCP 注销、处理器索引 | ✅ #14601 |
| 统一契约 | `ToolDescriptor`、Provider SPI、`@AafTool`、目录“只能收紧”合并、MCP 命名空间、版本化 `toolId` | 待设计 |
| 统一入口 | 网关拦截器化，迁移置信度 / 内容安全 / 积分，`ToolNode` 与 REST 走网关，删除旧 Dispatcher 与 Resolver | 待设计 |
| 扩展来源 | MCP 健康检查与 list_changed、HTTP/OpenAPI Provider、容器沙箱后端 | 待设计 |
| 扩展能力 | 长耗时异步、`tool_search` 按需加载、结果缓存、对外 MCP | 待设计 |

## 待决问题

- 目录覆盖层“放宽”是否允许，还是一律要求改代码声明。
- 容器沙箱自建（gVisor / Firecracker）还是接云厂商代码解释器服务。
- 模型可见名与 `toolId` 的映射规则，以及与现有 Skill `ToolRef`、Role `tool_whitelist` 存量数据的迁移方式（涉及数据迁移，需人类审核）。
