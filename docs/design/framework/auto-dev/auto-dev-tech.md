---
level: Practice
layer: Model
purpose: 本地自动化开发的技术方案——经 ACP 对接 kiro-cli，独立 PostgreSQL 库存储项目、任务、会话，任务调度、工作区隔离与前后端接口
status: draft
version: 1.0.0
date: 2026-12-17
author: AaronZZH
tags:
  - ACP
  - kiro-cli
  - 任务调度
  - git worktree
dependencies:
  - ./auto-dev.md
related:
  - ../../sdoc/cockpit.md
scope:
  includes:
    - ACP 客户端的协议使用与事件映射
    - 独立数据库的配置与数据模型
    - 调度器、范围校验、工作区隔离与合并
    - REST 与 SSE 接口、助理接入、模块结构
    - 需要预研验证的假设
  excludes:
    - 功能规则与用户流程（见 auto-dev.md）
    - 前端画板的视觉与交互细节
gains:
  - 能按文档实现一个 ACP 客户端并把会话事件落库
  - 能说明为什么开发库独立于主库，以及它在 Spring Boot 里如何配置才不影响主数据源
  - 能列出开工前必须验证的假设和各自的验证方法
changelog:
  - 2026-12-17 v1.0.0 | 重写：经 ACP 对接，独立库，项目任务会话模型；移除 Chatter kiro 入口、KiroAgentController 及会话消息表
  - 2026-05-29 v0.3.0 | 补充从功能设计分离的技术实现细节
---

# 本地自动化开发技术方案

功能规则见 [功能设计](auto-dev.md)。本文只写怎么实现。

## 总体结构

```text
sdoc 座舱（画板、监控区、助理）
   │ REST + SSE
   ▼
aaf-auto-dev（Spring Boot 模块）
   ├─ project / task      项目、任务、调度器、范围校验
   ├─ session             会话、事件落库、授权请求
   ├─ acp                 ACP 客户端：进程、JSON-RPC、会话更新
   ├─ workspace           git worktree、分支、合并、diff
   └─ verify              在工作目录运行验证命令
   │                         │
   ▼                         ▼
独立 PostgreSQL 库        kiro-cli acp（每个运行中的会话一个进程）
 aaf_autodev                  └─ 在任务的 worktree 里读写代码
```

## 对接 kiro-cli

### 方式与依据

采用 ACP（Agent Client Protocol）：启动 `kiro-cli acp --agent-engine=v3`，通过标准输入输出收发换行分隔的 JSON-RPC 2.0。官方文档把自建客户端列为正式场景，见 [ACP 文档](https://kiro.dev/docs/cli/acp/) 与 [客户端迁移指南](https://kiro.dev/docs/cli/v3/acp-migration/)。`--no-interactive` 的无头模式面向一次性脚本和 CI，不满足多轮会话、过程可视化和逐项授权的需要。

V3 的 acp 命令不接受 `--agent`、`--model`、`--effort`、`--trust-all-tools`、`--trust-tools`。角色和模型在初始化之后选择，授权走权限请求。认证使用本机 kiro-cli 的登录状态，不使用 `--auth-method=client`。

### 方法使用

| 方向 | 方法 | 用途 |
|---|---|---|
| 客户端到 agent | `initialize` | 协商能力。后续的可选方法只按返回的 `agentCapabilities._meta.kiro.extensionMethods` 启用 |
| | `session/new` | 创建会话。`cwd` 为任务的 worktree，`mcpServers` 注入本模块提供的任务工具 |
| | `session/load` | 恢复会话。必须重新传入 `cwd` 和 `mcpServers` |
| | `session/list` | 发现会话，不读取 `~/.kiro/sessions` 目录 |
| | `session/prompt` | 发送一轮指令。以它的响应判定本轮结束 |
| | `session/cancel` | 取消当前一轮 |
| | `session/set_mode`、`session/set_config_option` | 切换角色（工作区 `.kiro/agents/*.json` 里的自定义 agent 会出现在 modes 中，来源为 `workspace`）；设置 `autopilot`、`model`、`effortLevel` |
| agent 到客户端 | `session/update` | 流式更新，必须在 `session/new` 或 `session/load` 之前注册处理器，实时更新不缓冲 |
| | `session/request_permission` | 授权请求，必须回应，否则 agent 一直等待 |

对未支持的 agent 到客户端请求返回明确的 JSON-RPC 错误，不留着不答。

### 进程模型

- 每个运行中的会话启动一个 `kiro-cli acp` 进程，工作目录为任务的 worktree。进程随会话结束或取消而终止。
- 这样取消即终止进程，故障互不影响，也不依赖「一个进程内多个会话使用不同 cwd」是否可行（未验证）。
- 终止用 `SIGTERM`，在 Windows 上约 0.1 到 0.3 秒内结束，整棵进程树（含注入的 MCP 子进程）一起退出，没有遗留。
- 冷启动较慢：`initialize` 约 14 到 17 秒，`session/new` 最多约 7 秒，所以会话准备约 20 秒。任务通常以分钟计，可以接受；调度器要把这段时间算进任务的启动阶段，界面显示「启动中」。
- 取消用 `session/cancel` 通知，约 4 秒内本轮以 `stopReason: cancelled` 结束。
- 服务重启时子进程随之退出。启动时把状态仍为运行中和等待输入的任务标为已中断。
- 用户选择继续时，新进程用 `session/load` 恢复，约 3 秒，上下文和 `autopilot`、模型、推理强度都保留。重放的更新带 `_meta.kiro.replay: true`，不重复落库。恢复后不自动重发上一条指令。
- `session/list` 返回当前 cwd 下的会话，可用来核对 `acp_session_id` 是否仍然存在。

### 事件映射

`session/update` 的 `sessionUpdate` 取值与处理：

| 更新类型 | 落库事件 | 处理 |
|---|---|---|
| `agent_message_chunk` | `AGENT_MESSAGE` | 按消息聚合，遇到工具调用或本轮结束时写入一行 |
| `agent_thought_chunk` | `AGENT_THOUGHT` | 同上，界面默认折叠 |
| `tool_call`、`tool_call_update` | `TOOL_CALL` | 按 `toolCallId` 更新同一行：标题、种类、状态、输出摘要 |
| `session_info_update`，`kind=context_usage` | 不落事件 | 更新会话的上下文占用 |
| `session_info_update`，`kind=turn_completion` | `TURN_END` | 记录本轮耗时与计量 |
| `current_mode_update`、`config_option_update` | 不落事件 | 更新会话当前角色与模型 |

未知的更新类型和 `_meta` 字段一律忽略，不让会话失败。工具调用与授权请求都按 `toolCallId` 关联，不按工具名。

### 授权决策

新建和恢复的会话都要先把配置项 `autopilot` 设为 `off`。它默认是 `on`，含义是 agent 不经确认直接执行工具，此时不会产生授权请求。`autopilot`、模型和推理强度会随会话保存，`session/load` 后保持原值。

授权请求有五种形态，由 `_meta.kiro` 区分：

| 形态 | `consent.capability` | `consent.resource` | 说明 |
|---|---|---|---|
| 读目录或文件 | `fs_read` | 相对路径，如 `.` | 监督模式下读取也会请求 |
| 文件写入工具 | `fs_write` | 绝对路径 | 路径可靠，可与写入范围比较 |
| shell 命令 | `shell` | 整条命令文本 | 命令可以写文件，但没有路径信息 |
| MCP 工具 | `mcp` | `服务名/工具名` | 用户级配置的 MCP 服务也会被带进会话 |
| 轮结束的整体审阅 | 无，`_meta.kiro.type` 为 `turn_approval` | 无 | 只有允许一次和拒绝一次两个选项，`files` 列出本轮改动的文件 |

处理顺序：

1. 先写入授权请求记录，以 `askId` 为唯一键。`toolCallId` 会重复：读目录请求沿用了触发它的 shell 工具调用的 `toolCallId`，所以不能作为主键。
2. 按 [功能设计](auto-dev.md#授权与安全) 的三级规则判定：
   - `fs_read`、`fs_write` 用规范化后的路径与任务 worktree、写入范围比较。
   - `shell` 只匹配项目配置的验证命令和拒绝清单，其余一律需要确认，不尝试从命令文本里解析路径。
   - `mcp` 只放行本模块自己的任务工具，其他服务需要确认。
   - `turn_approval`：`files` 全部落在写入范围内则允许，否则拒绝。拒绝会回滚本轮改动，本轮以 `cancelled` 结束。
3. 自动放行或拒绝时，从 `options[]` 里选一次性的允许或拒绝回应，并写入事件。
4. 需要确认时状态置为待处理，任务进入等待输入，经 SSE 通知界面。人选择后由 REST 接口回应对应请求。
5. 回应只使用 `options[]` 中存在的 `optionId`，不选「总是」类选项。

范围的保证有两层，覆盖面不同：`turn_approval` 的文件列表只包含文件写入工具的改动，shell 命令写的文件不在其中；会话结束后的 `git diff` 校验覆盖全部改动，是最终依据（见任务调度）。
### 任务工具

规划会话和执行会话都通过 `session/new` 的 `mcpServers` 获得本模块提供的任务工具，使 kiro-cli 以结构化方式回报结果，不靠解析文本：

| 工具 | 使用方 | 作用 |
|---|---|---|
| `dev_task_propose` | 规划会话 | 提交任务列表：标题、说明、写入范围、依赖、完成标准。服务端校验范围非空、依赖无环、路径在项目内，通过后建成草稿任务 |
| `dev_task_report` | 执行会话 | 汇报完成情况与遗留问题，写入任务结果摘要 |

这两个工具由本模块以 stdio MCP 服务的形式暴露。预研已验证：`session/new` 注入后，agent 能发现并按 schema 调用，服务端收到完整的结构化参数（包含写入范围和依赖）。调用本身也会产生 `mcp` 类授权请求，规则里放行本模块的服务名。

注入的服务之外，用户级配置的 MCP 服务也会被带进会话，所以对不认识的服务一律需要确认。

## 独立数据库

### 为什么独立

开发环境启动时 `FlywayCleanConfig` 会对主库执行 `clean()` 并清理 Neo4j 与 Redis 投影，项目、任务和会话的历史不应随之丢失。所以放在同一个 PostgreSQL 实例中的独立数据库 `aaf_autodev`，使用独立的连接和迁移，不对它开启 clean。主服务本身依赖 PG，所以不引入 SQLite。

### 配置要点

Spring Boot 的数据源自动配置在容器里已有 `DataSource` Bean 时会退出。如果本模块再声明一个 `DataSource` Bean，主库的自动配置会失效。因此：

- 本模块不暴露 `DataSource`、`JdbcClient`、`Flyway` 这三类 Bean。核对 Spring Boot 4 的自动配置：`DataSource`、`JdbcClient`、`Flyway` 的自动配置都是「容器里已有同类 Bean 就退出」，主库的 `FlywayCleanConfig` 还按类型注入 `Flyway`，限定名也挡不住。做法是一个持有者 Bean `AutodevDatabase`，内部创建专用的 Hikari 连接池、`JdbcClient` 和 `Flyway`，对外只提供 `jdbc()` 与 `inTransaction(...)`，关闭时释放连接池。
- 不使用 JPA。表数量少、关系简单，直接用 `JdbcClient` 写 SQL，避免为第二个数据源再配置一套实体管理器与事务管理器。
- 迁移脚本放在 `classpath:db/autodev`，由本模块自己的 `Flyway` 在启动时执行 `migrate`。`aaf.autodev.datasource.url`、用户名和密码在配置文件里单独声明。
- 不继承主库的 `BaseEntity`。它带有租户、归属、软删除等字段，本库是单机开发工具，不需要。表统一带 `id`、`created_at`、`updated_at`，会被并发更新的表再加 `version` 做乐观锁。

### 数据模型

列只列关键字段，建表脚本在实现时按此编写。

#### dev_project

| 字段 | 说明 |
|---|---|
| `name` | 项目名 |
| `root_path` | 项目根目录，规范化后唯一 |
| `default_branch` | 主分支名 |
| `integration_branch` | 集成分支名，默认 `aaf/dev-<项目名>` |
| `verify_commands` | 验证命令，有序数组 |
| `exclusive_files` | 独占文件模式，数组 |
| `max_concurrency` | 并发上限，默认 2 |
| `auto_start` | 就绪任务是否自动启动，默认否 |
| `permission_rules` | 授权规则的项目级补充，如额外允许的 shell 命令模式 |

#### dev_task

| 字段 | 说明 |
|---|---|
| `project_id`、`seq` | 所属项目与项目内序号，两者唯一 |
| `title`、`description`、`acceptance` | 标题、说明、完成标准 |
| `kind` | `PLAN`、`CONTRACT`、`BACKEND`、`FRONTEND`、`DOC`、`OTHER` |
| `write_scope` | 写入范围路径模式，数组。除 `PLAN` 外必须非空；`PLAN` 任务只读，范围为空 |
| `status` | 状态，取值见功能设计 |
| `status_reason` | 失败、中断、取消的原因 |
| `origin_type`、`origin_ref` | 来源：`MANUAL`、`ASSISTANT`（引用助理线程）、`FEEDBACK`（预留，不实现） |
| `refs` | 关联的文档路径数组 |
| `base_commit`、`branch`、`worktree_path` | 基线提交、任务分支、工作目录 |
| `result_summary` | 任务结果摘要 |

#### dev_task_dependency

`task_id`、`depends_on_id`，联合唯一。写入时校验同一项目且无环。

#### dev_session

| 字段 | 说明 |
|---|---|
| `task_id` | 所属任务 |
| `acp_session_id` | kiro-cli 的会话 ID，恢复时使用 |
| `mode_id`、`model_id` | 当前角色与模型 |
| `status` | `ACTIVE`、`ENDED`、`FAILED`、`INTERRUPTED` |
| `stop_reason`、`started_at`、`ended_at` | 结束信息 |
| `context_usage` | 最近一次的上下文占用 |

#### dev_event

| 字段 | 说明 |
|---|---|
| `task_id`、`session_id` | 所属任务；会话可空（验证、合并事件没有会话） |
| `seq` | 任务内单调递增序号，SSE 续传依据 |
| `kind` | `USER_MESSAGE`、`AGENT_MESSAGE`、`AGENT_THOUGHT`、`TOOL_CALL`、`PERMISSION`、`TURN_END`、`VERIFY`、`MERGE`、`STATUS` |
| `tool_call_id` | 工具调用与授权请求的关联键 |
| `payload` | JSONB，按类型存放内容 |

事件只追加。例外是按 `toolCallId` 更新的工具调用行，更新时保持 `seq` 不变，并另写一条状态事件供续传感知。

#### dev_permission

| 字段 | 说明 |
|---|---|
| `session_id`、`ask_id` | 关联键，联合唯一。`ask_id` 来自 `_meta.kiro.askId`；`tool_call_id` 另存，可能重复 |
| `kind` | `FS_READ`、`FS_WRITE`、`SHELL`、`MCP`、`TURN_APPROVAL` |
| `request` | JSONB，agent 发来的完整请求 |
| `decision` | `PENDING`、`ALLOWED`、`DENIED` |
| `decided_by` | `RULE` 或用户 ID |
| `option_id`、`decided_at` | 实际回应的选项与时间 |

## 任务调度

### 调度循环

调度循环用 Spring 的 `@Scheduled(fixedDelay)` 实现，与项目里现有的恢复类任务（如 AIGC 提交恢复、设备在线检测）写法一致，`AafApplication` 已开启 `@EnableScheduling`。不复用 `AsyncQueueTaskService`：它的主状态在主库 `sys_async_task`，投递走 Redis，开发环境启动清库时会一起清掉，而且它解决的是排队重试，不是依赖与冲突约束下的调度。也不复用按 cron 触发的 `ScheduledTask`。单实例运行，不需要 `DistributedLock`。判定规则（依赖、冲突、并发上限）自写，状态只读写独立库的 `dev_task`。

扫描循环只做判定，不能阻塞：`@Scheduled` 默认单线程，创建 worktree（约 44 秒）和启动会话都放到虚拟线程里执行。每隔几秒扫描一次，任务状态变化时也会被唤醒：

1. 取项目下所有就绪任务，按序号排序。
2. 跳过依赖未全部合并的任务。
3. 与当前运行中、等待输入、验证中的任务比较冲突，有冲突则跳过。
4. 运行中任务数已达 `max_concurrency` 时停止。
5. 对选中的任务：创建 worktree 与分支，启动会话，置为运行中。

项目关闭自动开始时，任务只在人点击启动后才进入就绪。

### 冲突判定

`PLAN` 任务没有写入范围，不与任何任务冲突，但占用一个并发名额，它的会话里所有写入请求自动拒绝。其余任务的写入范围用路径模式表示。判定时取每个模式第一个通配符之前的字面前缀，转为以目录分隔的段列表；任一方的前缀段列表是另一方的前缀（含相等）即视为重叠。字面前缀为空，即整个项目，与任何任务冲突。独占文件按文件模式匹配，两个任务都命中同一个独占模式即冲突。这个判定偏保守，宁可少并发，也不放过冲突。

### 范围校验

- 运行中：写入类授权请求按任务范围判定，超出范围的进入需要确认。
- 会话结束后：先由系统在 worktree 里 `git add -A` 并提交一次（kiro-cli 自己提交过也一样），再用 `git diff --name-only <base_commit>..HEAD` 得到实际改动，与写入范围逐个比较。不先提交的话，`base..HEAD` 看不到未提交的改动。有越界文件时任务置为失败并列出文件，由人决定调整范围后重试或取消。

## 工作区与合并

### worktree

JGit 目前没有 worktree 的创建与管理能力（待预研核实），所以本模块用 `ProcessBuilder` 调用 `git` 命令行：

- 创建：`git worktree add <path> -b aaf/task-<seq> <base>`。路径放在项目目录之外，形如 `<工作根>/<项目名>/task-<seq>`，工作根由 `aaf.autodev.worktree-root` 配置，默认在用户目录下。
- 清理：任务合并或取消后执行 `git worktree remove` 并删除分支。失败的任务保留工作目录，供人查看，设置保留期限后清理。
- 所有命令的参数以数组传入，不拼接字符串。分支名由系统生成，不接受外部输入。

`GitService`（JGit）继续用于读取日志和 diff 等已有能力。

实测（Windows，本仓库 7047 个文件）：`git worktree add` 约 44 秒，`git clone --local` 约 41 秒，主要耗时在检出文件。调度器要把创建 worktree 计入任务的启动阶段。

### 依赖与验证环境

在 worktree 里单独执行 `pnpm install --frozen-lockfile --offline`，实测约 10.7 分钟后失败：store 与锁文件不同步，缺 `graceful-fs@4.2.12`。测试时机器同时在跑 `nx dev webui`，耗时偏保守，但数量级说明不能让每个前端任务各装一次。取舍如下：

- 前端任务的 worktree 默认不安装依赖。kiro-cli 只改代码，不在任务里跑类型检查和构建。
- 项目保留一个常驻的集成 worktree，依赖装一次、长期复用。前端验证命令在任务合并进集成分支之后，在这个 worktree 里运行。
- 代价是前端任务在合并前不能自验证，类型错误要到合并后才暴露，由集成分支上的验证任务回报。
- 后端依赖是共享的本地 Maven 仓库，不受影响，后端任务仍可在自己的 worktree 里验证。
- 不用目录联接把主仓库的 `node_modules` 接进 worktree：工作区包的链接相对路径会指回主仓库的源码，任务可能改到主仓库文件。

### 验证

会话结束且无待处理请求后，服务在 worktree 里依次运行项目的 `verify_commands`，每条设超时并记录输出摘要，任何一条失败即任务失败。验证命令由项目配置，不从 kiro-cli 的输出里取。

### 合并

人批准后进入合并队列，同一项目一次合并一个：

1. 在项目主目录之外的专用 worktree 中检出集成分支。
2. 合并任务分支。使用普通合并，保留任务提交。
3. 成功则任务置为已合并并清理；冲突则中止合并，任务置为失败并记录冲突文件。

不推送远程，不操作主分支。

## 接口

路径前缀 `/api/autodev`，仅管理员角色可用，开关 `aaf.autodev.enabled` 关闭时这些接口不注册。

| 方法 | 路径 | 说明 |
|---|---|---|
| GET、POST | `/projects` | 项目列表、创建（校验路径在允许根目录内） |
| GET、PUT | `/projects/{id}` | 详情、更新设置 |
| POST | `/projects/{id}/plan` | 提交一段需求，创建规划任务并启动规划会话 |
| GET、POST | `/projects/{id}/tasks` | 任务列表、手动创建任务 |
| GET、PUT | `/tasks/{id}` | 任务详情、编辑草稿 |
| POST | `/tasks/{id}/start`、`/cancel`、`/retry` | 启动、取消、重试 |
| POST | `/tasks/{id}/approve`、`/reject` | 审核通过并加入合并队列、退回 |
| GET | `/tasks/{id}/diff` | 任务分支相对基线的改动 |
| GET | `/tasks/{id}/events?afterSeq=` | 事件分页查询 |
| GET | `/tasks/{id}/stream` | SSE，先按 `Last-Event-ID`（即 `seq`）补发，再推送实时事件 |
| GET | `/projects/{id}/stream` | SSE，项目内任务状态变化与待处理授权数量 |
| POST | `/tasks/{id}/prompt` | 对运行中会话追加指令 |
| POST | `/permissions/{id}/decision` | 回应待处理的授权请求，请求体为 `optionId` |

服务端状态在前端用 TanStack Query 缓存，SSE 事件只触发查询失效或追加时间线，不写入客户端 store。

项目级 SSE 暂用本模块自己的端点。实时通道收敛（AAF-119）落地后，再评估把项目级事件并入全局事件通道。

## 助理接入

助理通过现有的工具目录获得下列工具，本模块只提供 `DevTaskFacade` 接口与实现，不依赖 `aaf-api`：

| 工具 | 风险 | 说明 |
|---|---|---|
| `dev_project_list`、`dev_task_list`、`dev_task_status` | 只读 | 查询项目、任务与进度 |
| `dev_task_create` | 写入 | 创建草稿任务，来源记为 `ASSISTANT` 并引用线程 |
| `dev_task_start` | 高风险 | 启动任务，走现有的人工确认 |

工具在哪个模块注册、如何登记到工具目录，实现时对照现有注册方式确定。

## 模块结构

```text
com.xuejiai.aaf.autodev
├── acp/          ProcessBuilder 启动、NDJSON 读写、JSON-RPC 关联、会话更新分发
├── project/      项目实体访问、路径校验
├── task/         任务、依赖、调度器、冲突与范围判定、任务工具（MCP）
├── session/      会话、事件落库、授权决策、SSE 推送
├── workspace/    git 命令行封装：worktree、分支、合并、diff
├── verify/       验证命令执行
├── config/       独立数据源、迁移、开关与配置属性
├── doc/          开发文档管理（保留，使用主库）
├── codegen/      代码生成（保留）
└── git/          Git 与 CI（保留）
```

依赖方向不变：`aaf-auto-dev` 依赖 framework 与 common，不依赖 `aaf-api`。

ACP 客户端先自写最小实现：只需 `initialize`、`session/new`、`session/load`、`session/prompt`、`session/cancel`、`session/set_*` 与两个回调，用 Jackson 序列化。官方有 [Java SDK](https://github.com/agentclientprotocol/java-sdk)，是否可用于 Java 25 与 Spring Boot 4 未核实，预研时一并评估，结论为可用则替换，不并存两套。

## 本次已移除

| 项 | 说明 |
|---|---|
| `KiroAgentController`（`/api/autodev/kiro/*`） | 每条消息单独起 `kiro-cli chat --no-interactive --trust-all-tools`，无上下文连续性与逐项授权 |
| `AutodevSession`、`AutodevMessage` 及仓库、VO | 对应的 `autodev_session`、`autodev_message` 两张主库表已从 `v4__autodev_schema.sql` 删除 |
| Chatter 的 `preset="kiro"`、`KiroAgentDrawer`、开发文档页的 Kiro 对话栏 | 由任务画板里的会话时间线取代 |

## 预研结论

用 `tmp/auto-dev-spike/` 里的原型在临时仓库上逐项验证，kiro-cli 3.10.2，Windows。脚本可用 `setup-repo.ps1` 重建仓库后重新运行。

| 假设 | 结论 | 对设计的影响 |
|---|---|---|
| `kiro-cli acp` 在 Windows 上通过管道稳定通信，取消可终止进程 | 成立 | 取消约 4 秒结束一轮；`SIGTERM` 约 0.1 到 0.3 秒终止整棵进程树，含 MCP 子进程，无遗留 |
| 自定义 agent 可作为 mode | 成立 | `.kiro/agents/*.json` 在 modes 里出现，来源 `workspace`。JSON 须为无 BOM 的 UTF-8，带 BOM 会报 `invalid_config` |
| `session/new` 的 `mcpServers` 可注入任务工具 | 成立 | agent 按 schema 提交了带依赖和写入范围的任务列表。工具调用产生 `mcp` 类授权请求 |
| 文件写入类授权请求带可判定的路径 | 部分成立 | `fs_write` 有绝对路径，`fs_read` 有相对路径；`shell` 只有命令文本。运行中只能对文件写入工具按路径判定 |
| `session/load` 能恢复上下文并重放 | 成立 | 约 3 秒；重放带 `_meta.kiro.replay`；上下文、`autopilot`、模型都保留 |
| JGit 无 worktree，git 命令行可并发创建和删除 | 成立 | JGit 7.2.0 没有 worktree 类；6 个并发创建、删除无错误无残留 |
| 每个前端 worktree 重新安装依赖可接受 | 不成立 | 约 10.7 分钟且失败，见「依赖与验证环境」 |

验证中额外发现，已写入设计：

- `autopilot` 默认 `on` 时没有授权请求，必须先设为 `off`。
- 授权请求的 `toolCallId` 会重复，主键改用 `askId`。
- `turn_approval` 拒绝后会回滚本轮改动，本轮以 `cancelled` 结束。它只覆盖文件写入工具。
- 用户级 MCP 服务也会进入会话，对不认识的服务一律需要确认。
- 冷启动约 20 秒，在真实仓库建 worktree 约 44 秒，调度器要计入启动阶段。

仍未验证：

| 事项 | 影响 | 处理 |
|---|---|---|
| 一个进程内多个会话使用不同 cwd | 无，设计采用一会话一进程 | 不验证 |
| 官方 Java SDK 对 Java 25 与 Spring Boot 4 的兼容 | 决定是否替换自写客户端 | 实现第一个任务时评估，默认自写 |
| Spring 进程里用 `ProcessBuilder` 管理 `kiro-cli acp` 的行为是否与 Node 一致 | 大概率一致，但管道缓冲和终止在 JVM 里需再确认 | 客户端实现后用同一组场景回归 |
| `turn_approval` 拒绝回滚是否包含已提交的改动 | 影响自动拒绝的用法 | 实现时用先提交后拒绝的场景验证 |

主要风险：

- 本机命令执行的权限边界。授权规则、路径校验、功能开关、管理员限定共同兜底，但根本上是在管理员账号权限下运行，只应在开发环境启用。
- 并发任务的合并冲突。保守的冲突判定与契约先行降低概率，不能消除，所以合并必须串行且冲突时停下。
- 会话上下文与成本。长任务会消耗大量上下文，任务粒度小是主要手段。
- 前端任务无法在合并前自验证，由集成 worktree 上的验证补足。