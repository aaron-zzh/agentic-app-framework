# 技术任务：本地自动化开发（auto-dev）

> 设计：[功能设计](../../../design/framework/auto-dev/auto-dev.md) | [技术方案](../../../design/framework/auto-dev/auto-dev-tech.md)
> 说明：按人类决定不登记 backlog，所以不使用 `AAF-XXX` 与 `#XXXNN` 编号，任务编号用 `AD-NN`。
> 当前处于开发阶段例外：不编译、不执行测试、不做 lint。每个任务按验收项自查，门禁恢复后补跑 `pnpm nx compile service`。
> 后端根包：`com.xuejiai.aaf.autodev`，模块路径：`apps/service/aaf-auto-dev/`。下文路径均相对于模块路径。

## 拆分规则

- 每个任务只改一个层、一个包，写入范围互不重叠的任务可以并发。
- `pom.xml` 是独占文件，同一时间只有一个任务修改它。
- 契约任务（AD-01、AD-03）先于依赖它们的任务合并。

## 第一批：基础

### AD-01 领域枚举与数据传输类型

- 写入范围：`src/main/java/com/xuejiai/aaf/autodev/model/**`
- 依赖：无
- 内容：按技术方案的数据模型，定义枚举 `TaskStatus`、`TaskKind`、`SessionStatus`、`EventKind`、`PermissionKind`、`PermissionDecision`、`TaskOrigin`；定义 `record` 类型 `DevProject`、`DevTask`、`DevSession`、`DevEvent`、`DevPermission`，字段与表一一对应。
- 验收：
  - 枚举取值与技术方案列出的取值完全一致。
  - 只含类型定义，没有 Spring 注解，没有数据库访问。
  - 代码注释使用中文。

### AD-02 配置属性、独立数据源与迁移执行

- 写入范围：`src/main/java/com/xuejiai/aaf/autodev/config/**`，`pom.xml`
- 依赖：无
- 内容：
  - `AutodevProperties`：`aaf.autodev.enabled`（默认 `false`）、`allowed-roots`、`worktree-root`、`datasource.url/username/password`。
  - 持有者 Bean `AutodevDatabase`：内部创建专用 Hikari 连接池、`JdbcClient` 与 `Flyway`，对外提供 `jdbc()` 与 `inTransaction(...)`；不暴露 `DataSource`、`JdbcClient`、`Flyway` 这三类 Bean，关闭时释放连接池。
  - 独立 `Flyway` 实例：迁移位置 `classpath:db/autodev`，启动时只执行 `migrate`，不开启 clean。
  - 开关关闭时整个配置不生效。
  - `pom.xml` 补充 Flyway 及 PostgreSQL 支持依赖。
- 验收：
  - 容器里没有第二个 `DataSource`、`JdbcClient`、`Flyway` Bean，主库对应的自动配置和 `FlywayCleanConfig` 不受影响。
  - 开关为 `false` 时应用启动不连接 `aaf_autodev`。
  - 没有对该库执行 `clean` 的任何入口。

### AD-03 迁移脚本：六张表

- 写入范围：`src/main/resources/db/autodev/**`
- 依赖：无
- 内容：`v1__autodev_core.sql`，建 `dev_project`、`dev_task`、`dev_task_dependency`、`dev_session`、`dev_event`、`dev_permission`，字段、唯一约束和索引按技术方案（`write_scope` 除 `PLAN` 类型外必须非空）；`dev_permission` 联合唯一为 `(session_id, ask_id)`；`dev_event` 为 `(task_id, seq)` 唯一；`dev_task` 为 `(project_id, seq)` 唯一。
- 验收：
  - 表和列与技术方案一致，`created_at`、`updated_at` 齐全，会被并发更新的表有 `version`。
  - 没有使用主库的租户、软删除字段。
  - 脚本只含 `CREATE`，不含任何 `DROP` 或 `TRUNCATE`。

### AD-04 ACP 传输层

- 写入范围：`src/main/java/com/xuejiai/aaf/autodev/acp/transport/**`
- 依赖：无
- 内容：用 `ProcessBuilder` 启动 `kiro-cli acp --agent-engine=v3`，按行读写换行分隔的 JSON-RPC；请求与响应按 `id` 关联并带超时；通知和 agent 到客户端的请求分发给处理器；标准错误写日志；终止进程时结束整棵进程树；进程退出时让所有等待中的请求失败。使用 Jackson 序列化。
- 验收：
  - 请求超时和进程退出都不会让调用方永久等待。
  - 对没有处理器的 agent 到客户端请求返回 `-32601` 错误，不留着不答。
  - 不依赖 Spring 容器，可单独实例化。
  - 与 `tmp/auto-dev-spike/acp-client.mjs` 的行为一致。

## 第二批：依赖第一批

### AD-05 仓库层（JdbcClient）

- 写入范围：`src/main/java/com/xuejiai/aaf/autodev/repository/**`
- 依赖：AD-01、AD-02、AD-03
- 内容：为六张表提供仓库，使用 AD-02 的 `AutodevDatabase.jdbc()` 与 `inTransaction(...)`；SQL 全部参数化；`dev_event` 提供按任务追加（自动分配 `seq`）和按 `afterSeq` 分页查询；`dev_task` 与 `dev_session` 的更新带乐观锁。
- 验收：
  - 没有字符串拼接 SQL。
  - 事件只追加；工具调用行更新时 `seq` 不变。
  - 不引入 JPA。

### AD-06 ACP 会话层

- 写入范围：`src/main/java/com/xuejiai/aaf/autodev/acp/client/**`
- 依赖：AD-04
- 内容：基于传输层封装：`initialize`、`session/new`、`session/load`、`session/list`、`session/prompt`、`session/cancel`、`session/set_config_option`、`session/set_mode`；`session/update` 分发为带类型的事件，识别 `_meta.kiro.replay`；定义授权请求回调接口，把请求解析为 `FS_READ`、`FS_WRITE`、`SHELL`、`MCP`、`TURN_APPROVAL` 并带上 `askId`；新建和恢复会话后自动把 `autopilot` 设为 `off`。
- 验收：
  - 在 `session/new` 与 `session/load` 之前已注册更新处理器。
  - 以 `session/prompt` 的响应判定一轮结束，不依赖 `turn_end` 更新。
  - 未知的更新类型和 `_meta` 字段被忽略，不让会话失败。
  - 用预研原型的场景 2、4、6 在 Java 客户端上手动回归，结果一致。

## 后续批次（不在本批展开）

以下任务依赖本批，等本批合并后再细化：

| 编号 | 任务 | 说明 |
|---|---|---|
| AD-07 | 项目与路径校验 | 允许根目录、规范化、符号链接防逃逸 |
| AD-08 | git 命令行封装 | worktree 创建与清理、分支、diff、串行合并 |
| AD-09 | 授权规则引擎 | 三级规则，按五种请求形态判定 |
| AD-10 | 任务调度器 | 依赖、冲突判定、并发上限、启动与中断恢复 |
| AD-11 | 任务工具 MCP 服务 | `dev_task_propose`、`dev_task_report` |
| AD-12 | 验证与合并队列 | 验证命令、范围校验、集成分支合并 |
| AD-13 | REST 与 SSE 接口 | 项目、任务、会话、授权决策 |
| AD-14 | 座舱画板与监控区 | 项目画板、任务画板、待处理授权计数 |
| AD-15 | 助理工具 | `DevTaskFacade` 与助理工具登记 |

## 可并发情况

第一批里 AD-01、AD-02、AD-03、AD-04 写入范围互不重叠，可以同时进行。AD-05 要等 AD-01、AD-02、AD-03 合并，AD-06 要等 AD-04 合并。AD-05 与 AD-06 写入范围不重叠，可以同时进行。

## 状态

<!-- 状态标记：[ ] 待开始 | ⏳ 进行中 | ✅ 已完成 | ❌ 已取消 | 🚫 阻塞中 -->

- ✅ AD-01 领域枚举与数据传输类型（未编译，见下）
- ✅ AD-02 配置属性、独立数据源与迁移执行（未编译，见下）
- ✅ AD-03 迁移脚本：六张表（未编译，见下）
- ✅ AD-04 ACP 传输层（未编译，见下）
- ✅ AD-05 仓库层（JdbcClient）（未编译，见下）
- ✅ AD-06 ACP 会话层（未编译，见下）

> AD-01 到 AD-04 已于 12-17 编码完成。开发阶段例外下没有编译和测试，验证方式：枚举取值与 SQL 的 CHECK 约束逐项比对一致；Jackson、Flyway、Spring API 用 javap 核对签名；传输层按验收项静态自查。门禁恢复后需先补跑 pnpm nx compile service。
> AD-05、AD-06 已于 12-17 编码完成，同样未编译。AD-05 用 `javap` 核对了 JdbcClient 与 PostgreSQL 驱动的 API；AD-06 的报文形态按预研日志建模，`current_mode_update` 的字段 `currentModeId` 按 ACP 规范确认。AD-06 要求的场景 2、4、6 回归尚未做，要等编译通过后在 Java 客户端上手动回归。
