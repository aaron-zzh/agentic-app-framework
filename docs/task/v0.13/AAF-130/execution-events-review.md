---
level: Practice
layer: Model
purpose: 梳理助理执行事件的产生、落库、实时投递与消费方，给出精简方案供人类审核
status: draft
version: 1.2.0
date: 2026-12-09
author: AI/architect
tags:
  - AAF-130
  - 执行事件
  - AG-UI
related:
  - tasks.md
  - design.md
gains:
  - 能说出任一执行事件由谁产生、是否写入 ai_task_event、以何种 AG-UI 事件到达前端、被谁消费
  - 能按本文方案表判断每项精简改动的风险等级与是否需要人类审核
changelog:
  - 2026-12-06 v1.0.0 | 初版：只读梳理，基于"机器人挥手"一次对话的日志
  - 2026-12-06 v1.1.0 | S2、S3、S5 已实施，见 dev-log
  - 2026-12-09 v1.2.0 | #13016：标注 S1 已实施、S4/S6/S7 未实施，落库与序号语义未变；采纳规则写入 runtime-event.md
---

# 助理执行事件梳理与精简方案（AAF-130）

## 放置说明

本文放在 AAF-130 任务目录而不是 `docs/design/framework/`：它是由 AAF-130 场景控制演示日志触发的一次评审，结论尚未经人类审核，属于任务过程产出。方案获批后，采纳的落库与投递规则应写入 `docs/design/framework/intelligent/` 下的执行事件设计文档，本文保留为决策依据。

本文为只读梳理：未改代码、未跑编译测试。行号以当前工作区为准。

## 结论摘要

- `ExecutionEventType` 共 66 个枚举值。本次对话 24 个事件（sequence 3～26）覆盖 14 种类型。
- 24 个事件中：必要 8 个，仅实时需要 4 个，冗余可删除或合并 12 个。冗余项全部落库并占用 sequence。
- sequence 6～14 没有日志，确认是 9 个 `TOOL_CALL_ARGS_DELTA`：两处 DEBUG 日志显式排除了该类型，但它照常写库、照常推给前端。
- 发现一处契约失效：`content.draft.upsert` 的正文预览增量本应"仅实时"，但过滤条件只作用于 `ownerType=ASSISTANT` 的事件，而这些增量由 Agent 产生（`ownerType=AGENT`），实际被写进 `ai_task_event`。
- `RUN_COMPLETED` 与 `EXECUTION_COMPLETED` 语义不同、消费方不同，两者都必要。`MESSAGE_BLOCK_COMPLETED` 与 `MESSAGE_COMPLETED` 在单块回复时时间相邻，但承担的职责不重叠，都要保留，前者可以不落库。

## 事件链路

一次 DIRECT 对话的事件依次经过以下环节：

| 环节 | 位置 | 作用 |
|------|------|------|
| 映射 | `AgentScopeEventMapper.map`（aaf-framework `.../agentscope/mapping/AgentScopeEventMapper.java:97-298`） | AgentScope 事件 → `ExecutionEvent`，`ownerType=AGENT`（`:916`），sequence 取内存计数 `nextProvisionalSequence`（`:1315-1318`） |
| Agent 事件落库 | `HarnessAgentExecutionAdapter`（`.../agentscope/execution/HarnessAgentExecutionAdapter.java:571-604`） | 对每个映射出的事件调用 `eventStore.append`，逐个串行 |
| 存储过滤 | `JpaExecutionEventStoreAdapter.append`（`.../trace/persistence/JpaExecutionEventStoreAdapter.java:50-58`） | 只跳过 `MESSAGE_DELTA`、`REASONING_DELTA`；其余写库，sequence 由数据库 `allocateSequence` 重分配（`SynchronousExecutionEventWriter.append`） |
| 计费 | `AgentScopeTokenMeteringObserver.observe`（`.../agentscope/middleware/AgentScopeTokenMeteringObserver.java:34-57`） | 直接消费 AgentScope 原始 `MODEL_CALL_START/END`，幂等键为源事件 id；不依赖 AAF 事件是否落库 |
| 助理编排落库 | `AssistantApplicationService.invoke`（`.../assistant/application/AssistantApplicationService.java:307-312`、`shouldPersistEvent:462-466`） | 只为 `ownerType=ASSISTANT` 的事件写库（如 `EXECUTION_COMPLETED`）；AGENT 事件已在上一环节写过，这里不再写 |
| 实时发布 | 同上 `:314` `liveEvents::publish` | 所有事件（含瞬态增量）进入实时端口 |
| 日志 A | 同上 `:316-329` "[执行事件·框架落库]" | 每事件一行 DEBUG，排除 `MESSAGE_DELTA`、`REASONING_DELTA`、`TOOL_CALL_ARGS_DELTA` |
| 轨迹汇总 | `ExecutionTraceRecorder`（`.../assistant/application/ExecutionTraceRecorder.java:336-410`） | 执行结束打一条 INFO 多行摘要：模型调用（首字、总耗时、token）、工具调用（名称、结果、耗时）、验证、学习 |
| 入口 | `AssistantExecutionService`（aaf-api `.../assistant/service/AssistantExecutionService.java:597-608`） | 日志 B "[执行事件·入口转发]"，同样排除三种增量 |
| AG-UI 投影 | `AssistantAguiController.startRun`（aaf-api `.../ai/agui/AssistantAguiController.java:126-155`）→ `AgUiProjector` → `AafAguiConverterRegistry.convert`（`AafAguiConverterRegistry.java:63-80`） | 按类型分派到 converter；未注册类型进 `PublicEventFallbackConverter` 转 CUSTOM；非交付节点进 `InternalNodeEventConverter` |
| 聊天记录落库 | `AssistantAguiController.persistAssistantMessageOnBlockCompleted`（`:520-561`） | 在实时流上累积 `MESSAGE_DELTA`，收到 `MESSAGE_BLOCK_COMPLETED` 时写一条聊天消息 |

AG-UI converter 注册表（`AgUiProjector.java:47-57`）：

| converter | 负责类型 | 输出 |
|-----------|---------|------|
| `RunLifecycleEventConverter` | `EXECUTION_STARTED/COMPLETED/FAILED/CANCELED`、`COMMAND_REJECTED`、`RUN_FAILED`、`AUTHORIZATION_REQUESTED`、`CLARIFICATION_REQUESTED` | `RUN_STARTED`、`RUN_FINISHED`（含 interrupt）、`RUN_ERROR` |
| `TextMessageEventConverter` | `MESSAGE_STARTED/DELTA/BLOCK_COMPLETED/COMPLETED` | `TEXT_MESSAGE_START/CONTENT/END`；`MESSAGE_COMPLETED` 输出为空（`:58-59`） |
| `ReasoningMessageEventConverter` | `REASONING_*` | 思考消息（受开关控制） |
| `StepEventConverter` | `EXECUTOR_PLAN_CREATED/SUBMITTED`、`VALIDATION_*` | `STEP_STARTED/FINISHED` |
| `PublicEventFallbackConverter`（兜底） | 其余全部 | `aaf.tool.started` → `TOOL_CALL_START`；`aaf.tool.completed/failed` → `TOOL_CALL_END` + `TOOL_CALL_RESULT`；其余 → `CUSTOM`（`PublicEventFallbackConverter.java:44-61`） |
| `InternalNodeEventConverter` | 非交付节点的全部事件 | `CUSTOM aaf.node.*`，生命周期事件附加 Step/State/Activity |

公开类型名与可见对象由 `AafAiTaskEventRegistry.descriptor`（`AafAiTaskEventRegistry.java:11-82`）唯一定义，所有类型的 audience 都是 `END_USER`。`delivery` 由 `ExecutionEventPublicMapper.map` 的重载决定（`ExecutionEventPublicMapper.java:30-36`）：AG-UI 两个 converter 都调用 `map(ExecutionEvent)`，因此推给前端的 CUSTOM 一律标 `LIVE_BEST_EFFORT`，与是否落库无关；`CURSOR_AT_LEAST_ONCE` 只在按游标读已存事件时出现，`PROJECTION_ONLY` 只用于投影兜底终态。

## 本次对话逐条核对

DIRECT 模式（`taskId` 为空，`nodeIdentity` 为空，全部按交付者投影）。sequence 1～2 属于 `sequenceBase` 之前的助理事件，不在本次观察范围。

| seq | 类型 | 产生位置 | 落库 | AG-UI 输出 | 前端消费 | 后端其他消费 | 判断 |
|-----|------|---------|------|-----------|---------|-------------|------|
| 3 | RUN_STARTED | Mapper `:113`（AGENT_START） | 是 | CUSTOM `aaf.run.started` | 文案页摘要（`use-copywriting.ts:375`）；livechat 不处理 | 无 | 必要（每轮一条的生命周期边界，成本低） |
| 4、20 | MODEL_CALL_STARTED | Mapper `:141` | 是 | CUSTOM `aaf.model.started` | 文案页显式隐藏（`use-copywriting.ts:101`）；livechat 不处理 | 轨迹：首字耗时起点（`ExecutionTraceRecorder.java:338`）；计费用原始事件，不用它 | 仅实时需要 |
| 5 | TOOL_CALL_STARTED | Mapper `:441` | 是 | 标准 `TOOL_CALL_START` | livechat `startTool`（`ag-ui-runtime.tsx:495`）；文案页工具列表 | 轨迹工具调用起点 | 必要 |
| 6～14 | TOOL_CALL_ARGS_DELTA ×9 | Mapper `:597`（`mapToolCallDelta:558-605`） | 是，逐片写库、逐片占号 | 每片一条 CUSTOM `aaf.tool.args_progress` | 只有文案页消费 `content.draft.upsert` 的 `contentDelta`（`use-copywriting.ts:278`）；其余工具载荷只有 `deltaLength`，前端隐藏或忽略 | 轨迹仅作首字时间（已被 TOOL_CALL_STARTED 覆盖） | 冗余：非白名单工具应不产生；白名单工具应仅实时 |
| 15 | TOOL_CALL_ARGS_COMPLETED | Mapper `:636` | 是 | CUSTOM `aaf.tool.args_completed` | 只有文案页消费 `contentPreviewCompleted`（`use-copywriting.ts:281`） | 无 | 冗余（同上处理） |
| 16、23 | MODEL_CALL_COMPLETED | Mapper `:403` | 是 | CUSTOM `aaf.model.completed` | livechat 诊断面板 token/模型（`ag-ui-runtime.tsx:612-627`） | 轨迹模型行 | 必要（持久的 token 诊断记录） |
| 17 | TOOL_RESULT_STARTED | Mapper `:652` | 是 | CUSTOM `aaf.tool.result_started` | 文案页隐藏；文案页 `toolCallFromEvent` 对所有 `aaf.tool.*` CUSTOM 更新工具状态（`use-copywriting.ts` 约 `:321-329`），但 `TOOL_CALL_START` 已置 RUNNING | 轨迹：工具执行起点（`ExecutionTraceRecorder.java:389-394`） | 冗余：非流式工具与 ARGS_COMPLETED 几乎同时发生 |
| 18 | TOOL_RESULT_DELTA | Mapper `:676` | 是 | CUSTOM `aaf.tool.result_progress` | 文案页隐藏；livechat 忽略 | 失败预览由映射期内存状态 `appendToolResultText` 累积（`:668`），不依赖事件本身 | 冗余：载荷只有 `deltaLength` |
| 19 | TOOL_CALL_COMPLETED | Mapper `:511` | 是 | `TOOL_CALL_END` + `TOOL_CALL_RESULT`（content 含 `clientCommand`） | 3D 场景解析 `clientCommand`（`scene3d/scene-command.ts:66-78`）；livechat `endTool` | `CompletionCriteria.reversibleDraftCreated`（`CompletionCriteria.java:38`）、`RunDeliveryTracker.observe`（`:26-35`）、重放守卫回放、轨迹 | 必要 |
| 21 | MESSAGE_STARTED | Mapper `:154` | 是 | `TEXT_MESSAGE_START` | assistant-ui 消息气泡 | 轨迹首字 | 仅实时需要 |
| — | MESSAGE_DELTA ×N | Mapper `:419` | 否（存储层跳过） | `TEXT_MESSAGE_CONTENT` | 消息正文 | 聊天记录累积、设备语音网关（`DeviceVoiceGatewayService.java:186-196`）、`ExecutionEventReducer` | 必要且已是仅实时；不占数据库 sequence，但携带内存临时 sequence（见下文） |
| 22 | MESSAGE_BLOCK_COMPLETED | Mapper `:544` | 是 | `TEXT_MESSAGE_END` | 消息闭合 | 聊天记录写入时机（`AssistantAguiController.java:537-557`） | 仅实时需要 |
| 24 | MESSAGE_COMPLETED | Mapper `:124`（AGENT_RESULT） | 是 | 无输出（`TextMessageEventConverter.java:58-59`） | 无直接消费 | 唯一持久的完整回复正文：`ExecutionEventReducer.resultText`（`:39-48`）→ 会话短期记忆、长期记忆、聚合者结果；`CompletionCriteria.responseDelivered`（`:31`）；JSON 输出契约校验（`AssistantExecutionService.java:711-723`）；重放守卫回放后的结果重建 | 必要 |
| 25 | RUN_COMPLETED | Mapper `:376`（AGENT_END，status=VERIFYING） | 是 | CUSTOM `aaf.run.completed` | 文案页"内容生成完成，正在确认结果"（`use-copywriting.ts:376`） | 完成校验前提（`DefaultCompletionValidator.java:44`、`AssistantApplicationService.java:1728`）；重放守卫的结算判据（`HarnessAgentExecutionAdapter.java:195-199`） | 必要 |
| 26 | EXECUTION_COMPLETED | `AssistantApplicationService` DIRECT 收口（`:780`），ownerType=ASSISTANT | 是 | `RUN_FINISHED` | livechat `finishRun` 并失效任务查询 | `RunDeliveryTracker.endsStream`（`:49-51`）、看板事件 `TaskStatusEventPublisher`（`:33`）、`TaskCommandService`（`:736`）、`ExecutionEventReducer` 终态 | 必要 |

计数：必要 8（RUN_STARTED、TOOL_CALL_STARTED、MODEL_CALL_COMPLETED ×2、TOOL_CALL_COMPLETED、MESSAGE_COMPLETED、RUN_COMPLETED、EXECUTION_COMPLETED）；仅实时 4（MODEL_CALL_STARTED ×2、MESSAGE_STARTED、MESSAGE_BLOCK_COMPLETED）；冗余 12（ARGS_DELTA ×9、ARGS_COMPLETED、TOOL_RESULT_STARTED、TOOL_RESULT_DELTA）。

## 重点问题核实

### 工具结果三件套对短结果是否冗余

`scene_control` 这类非流式工具一次调用产出 `TOOL_RESULT_STARTED` + 1 条 `TOOL_RESULT_DELTA` + `TOOL_CALL_COMPLETED`。

- `TOOL_RESULT_DELTA` 的载荷只有 `replyId/toolCallId/toolName/deltaLength`（Mapper `:665-689`），正文从不外发；失败时的 `errorPreview` 来自映射期内存缓冲，事件本身没有消费方。结论：冗余，任何工具都可以不产生该事件，只保留 `appendToolResultText` 副作用。
- `TOOL_RESULT_STARTED` 唯一实际用途是 `ExecutionTraceRecorder` 区分"模型生成参数"和"工具执行"两段耗时。非流式工具里它与 `TOOL_CALL_ARGS_COMPLETED` 在同一毫秒级发生。结论：冗余，可删除，轨迹的工具执行起点改用 `TOOL_CALL_ARGS_COMPLETED` 时间或映射期内存时间。
- `TOOL_CALL_COMPLETED` 必要：它携带 `resultState`、`artifact*`、`clientCommand`，是完成条件、交付权判定和 3D 场景指令的唯一来源。

### MESSAGE_BLOCK_COMPLETED 与 MESSAGE_COMPLETED

单块回复时两者相邻（seq 22 与 24 之间只隔一个 MODEL_CALL_COMPLETED），但不重复：

- `MESSAGE_BLOCK_COMPLETED` 只有 `replyId/blockId`，作用是闭合 AG-UI 消息、触发聊天记录写入。两者都在实时流上完成，不读事件表。
- `MESSAGE_COMPLETED` 携带完整 `text`。`MESSAGE_DELTA` 不落库后，它是事件表里唯一的回复正文，记忆写入、完成校验、重放都依赖它。AG-UI 对它不输出任何事件。

结论：两者都保留；`MESSAGE_BLOCK_COMPLETED` 与 `MESSAGE_STARTED` 可以改为仅实时。附带风险：升级为任务后的续流回补（`AssistantExecutionService.followTaskEvents`，`:652-700`）会从事件表重放 `MESSAGE_STARTED`/`MESSAGE_BLOCK_COMPLETED`，但没有对应的 `MESSAGE_DELTA`，前端会收到无正文的 START/END。改为仅实时后这对空消息消失，回补阶段的正文需要另行设计（例如由 `MESSAGE_COMPLETED` 投影），这一点要人类决定。

### RUN_COMPLETED 与 EXECUTION_COMPLETED

| | RUN_COMPLETED | EXECUTION_COMPLETED |
|---|---|---|
| 含义 | Agent 循环结束（AgentScope AGENT_END），进入待验证 | 助理完成校验后的执行终态 |
| 状态 | VERIFYING | COMPLETED |
| ownerType | AGENT，Harness 落库 | ASSISTANT，`AssistantApplicationService` 落库 |
| AG-UI | CUSTOM `aaf.run.completed` | 标准 `RUN_FINISHED` |
| 消费方 | `CompletionCriteria`、`DefaultCompletionValidator`、重放守卫 | `RunDeliveryTracker`、看板事件、`TaskCommandService`、Reducer 终态、输出契约校验 |

结论：两者都必要，不合并。`CompletionCriteria` 明确写着"Agent 模型回合结束本身不是完成条件"（`CompletionCriteria.java:9`），合并会丢掉"已结束但未通过校验"这一状态。

### 增量事件是否逐片落库与占号

| 类型 | 落库 | 数据库 sequence | 依据 |
|------|------|----------------|------|
| MESSAGE_DELTA | 否 | 不占 | `JpaExecutionEventStoreAdapter.java:52-56` |
| REASONING_DELTA | 否 | 不占 | 同上 |
| TOOL_CALL_ARGS_DELTA | 是，逐片 | 逐片占号（本次 9 个号） | 存储层未排除；Harness 对每个事件 `append`（`:589-590`） |
| TOOL_RESULT_DELTA | 是，逐片 | 逐片占号 | 同上 |

两个附带问题：

- **白名单预览落库**：`isLiveOnlyContentDraftPreview`（`AssistantApplicationService.java:468-498`）只在 `shouldPersistEvent` 里生效，而该方法先要求 `ownerType == ASSISTANT`。`TOOL_CALL_ARGS_DELTA/COMPLETED` 由 Mapper 生成，`ownerType` 恒为 AGENT（`AgentScopeEventMapper.java:916`），已在 Harness 写库。结果是 `content.draft.upsert` 的已解码正文片段 `contentDelta` 被写进 `ai_task_event`，与 Mapper 类注释"仅实时传递"（`:60-63`）和 PublicMapper 注释"live-only"（`ExecutionEventPublicMapper.java:18-20`）不符。建议先在测试库用一次文案生成验证，再决定修复。
- **临时 sequence**：不落库的 `MESSAGE_DELTA`/`REASONING_DELTA` 保留 `MappingState` 内存计数的 sequence（`:1315-1318`），这个计数对所有映射事件递增，与数据库重分配的号码不同源，会与后续落库事件的 sequence 重号。当前去重都按 eventId，`failureSequence`/`lastSequence` 取最大值，未发现功能故障；但 SSE 帧 id 若取 `event.sequence()`（`AssistantAguiController.java:139`）则会出现重复或回跳，断线补发若将来按 sequence 实现会出错。本文只记录，不在本轮方案内修改。

### 两行逐事件 DEBUG 日志

- 日志 A（`AssistantApplicationService.java:316-329`）标题是"框架落库"，但它打印在 `liveEvents.publish` 之后，对 AGENT 事件此处并没有落库动作（落库发生在 Harness）；它排除了 `TOOL_CALL_ARGS_DELTA`，而这类事件实际落了库。标题与行为不符，排查时会误导。
- 日志 B（`AssistantExecutionService.java:597-608`）与 A 字段几乎相同（少 ownerType），同一事件打两次，只多证明"入口收到了"。
- 与 `ExecutionTraceRecorder` 的重叠：轨迹摘要已给出模型调用次数、首字与总耗时、token、每个工具的名称与结果耗时、验证结论和最终结果，覆盖了逐事件日志里的大部分排查信息。逐事件日志额外提供的只有 sequence 与状态迁移顺序，这部分可以直接查 `ai_task_event`。
- 结论：两行都降为 TRACE，或删掉日志 B、把日志 A 改名为"[执行事件·已发布]"并降为 TRACE。轨迹摘要保持 INFO。

## 全量枚举清单

逐值的公开类型名见 `AafAiTaskEventRegistry.java:14-79`，这里按来源分组。"落库"指 `ai_task_event`；除特别说明外均落库。

| 分组 | 枚举值 | 产生位置 | AG-UI | 主要后端消费方 |
|------|-------|---------|-------|---------------|
| Agent 循环生命周期 | RUN_STARTED、RUN_COMPLETED、RUN_FAILED | Mapper `:113`、`:376`、`:315`/`:838` | CUSTOM；RUN_FAILED → RUN_ERROR | 重放守卫、完成校验 |
| 模型调用 | MODEL_CALL_STARTED、MODEL_CALL_COMPLETED、MODEL_CALL_FAILED | Mapper `:141`、`:403`；MODEL_CALL_FAILED 限定名搜索无生产方，仅轨迹消费（`ExecutionTraceRecorder.java:355`） | CUSTOM | 轨迹 |
| 文本消息 | MESSAGE_STARTED、MESSAGE_DELTA（不落库）、MESSAGE_BLOCK_COMPLETED、MESSAGE_COMPLETED | Mapper `:154`、`:419`、`:544`、`:124` | TEXT_MESSAGE_* | Reducer、完成条件、聊天记录、设备语音 |
| 思考 | REASONING_STARTED、REASONING_DELTA（不落库）、REASONING_COMPLETED | Mapper `:208`、`:219`、`:236` | 思考消息；内部节点不外发 | 轨迹 |
| 工具 | TOOL_CALL_STARTED、TOOL_CALL_ARGS_DELTA、TOOL_CALL_ARGS_COMPLETED、TOOL_CALL_COMPLETED、TOOL_CALL_FAILED、TOOL_RESULT_STARTED、TOOL_RESULT_DELTA | Mapper `:441`、`:597`、`:636`、`:491`/`:511`、`:512`、`:652`、`:676` | STARTED → TOOL_CALL_START；COMPLETED/FAILED → END+RESULT；其余 CUSTOM | 完成条件、交付权、轨迹 |
| 授权与审批 | AUTHORIZATION_REQUESTED/GRANTED/DENIED/REVOKED、APPROVAL_REQUESTED/RESOLVED | Mapper `:471`、`:186`、`:796`、`:713`；GRANTED/DENIED 另由网关与 HITL 事务写入；REVOKED 限定名搜索无生产方 | REQUESTED → RUN_FINISHED(interrupt)；其余 CUSTOM | 看板事件、HITL 恢复、`TaskCommandService` |
| 外部执行 | EXTERNAL_EXECUTION_REQUESTED/SUPPLIED | Mapper `:739`、`:764` | CUSTOM | 看板事件 |
| 澄清 | CLARIFICATION_REQUESTED/UPDATED/RESOLVED/CANCELED/EXPIRED | HITL 事务（如 `JpaHitlTransitionAdapter.java:330`） | REQUESTED → interrupt；其余 CUSTOM | 看板事件、澄清恢复 |
| 执行级生命周期 | EXECUTION_STARTED/PROMOTED/COMPLETED/FAILED/CANCELED/PAUSED/RESUMED、COMMAND_REJECTED | 助理编排与 Mapper 合成（CANCELED `:336`、PAUSED `:356`/`:821`）；PROMOTED 不落库于直答管线（`shouldPersistEvent`）；RESUMED 限定名搜索仅见消费方 | RunLifecycle；PROMOTED → CUSTOM | RunDeliveryTracker、看板事件、Reducer |
| 任务治理 | TASK_STATUS_CHANGED、CONTROL_MODE_CHANGED、OWNERSHIP_TRANSFERRED、ROLE_RESOLVED、ROLE_SWITCHED、RECOVERY_STARTED、RECOVERY_COMPLETED | 助理编排（`AssistantApplicationService.java:1362`、`:1392`、`:1434`、`:1675`）与 `JpaTaskMaterializationAdapter`；RECOVERY_COMPLETED 限定名搜索无生产方 | CUSTOM | 看板事件、livechat 角色显示（`ag-ui-runtime.tsx:556-608`） |
| 计划与验证 | EXECUTOR_PLAN_* ×6、EXECUTOR_PLAN_STEP_* ×3、VALIDATION_* ×3 | `SubmitExecutorPlanTool`、`ReportExecutorStepTool`、助理校验 | PLAN_CREATED/SUBMITTED、VALIDATION_* → STEP；其余 CUSTOM | livechat 失效任务查询 |
| 迭代与输入分类 | ITERATION_EVALUATED/STOPPED、INPUT_CANCELED/MODIFIED/SUPPLEMENTED/UNRELATED | 限定名搜索未命中，可能经 `valueOf` 或静态导入产生 | CUSTOM | 未逐一核实 |

"限定名搜索无生产方"基于 `ExecutionEventType.X` 的 AST 搜索，静态导入或 `valueOf` 会漏检，清理前须全文 grep 确认。孤儿枚举清理不在本轮方案内。

## 精简方案

| 编号 | 改动点 | 影响面 | 风险 | 审核 |
|------|-------|-------|------|------|
| S1 | 日志 A 降为 TRACE 并改名"[执行事件·已发布]"；删除日志 B（或降 TRACE） | 后端 2 个文件；无协议、前端、测试影响 | 🟢 | ✅ 已实施（日志 A 见 `AssistantApplicationService.java:315-330`） |
| S2 | Mapper 对 `TOOL_RESULT_TEXT_DELTA` 返回 `Optional.empty()`，保留 `appendToolResultText` | 后端 Mapper；AG-UI 不再有 `aaf.tool.result_progress`；文案页隐藏列表里的一项失效（无害）；改 `AgentScopeEventMapperTest` 对应用例 | 🟡 | ✅ 已实施（12-06，人类确认） |
| S3 | Mapper 对非 `content.draft.upsert` 工具的 `TOOL_CALL_DELTA`、`TOOL_CALL_END` 返回空；白名单工具照常产生 | 后端 Mapper；AG-UI 少 `aaf.tool.args_progress/args_completed`；前端无消费方受影响；改 Mapper 单测 | 🟡 | ✅ 已实施（12-06，人类确认） |
| S4 | 修复白名单预览落库：存储层或 Harness 对"仅实时"类型统一跳过写库，判定规则收敛到一处（复用 `isLiveOnlyContentDraftPreview` 的条件，删掉 `AssistantApplicationService` 里已失效的分支，禁止两处并行判定） | 后端存储/Harness/编排；落库语义变更；需补 `JpaExecutionEventStoreAdapter` 与 Harness 单测，tester 用 IT 验证表中无 `contentDelta` | 🟡（修正既有契约违背） | ✅ 已实施（12-09，人类确认）：判定收敛到 `LiveOnlyExecutionEvents`，由 `JpaExecutionEventStoreAdapter` 统一跳过；`AssistantApplicationService` 失效分支已删 |
| S5 | 删除 `TOOL_RESULT_STARTED` 的产出；`ExecutionTraceRecorder` 的工具执行起点改用 `TOOL_CALL_ARGS_COMPLETED` 或映射期时间 | 后端 Mapper、轨迹；AG-UI 少 `aaf.tool.result_started`；枚举是否删除另议 | 🟡 | ✅ 已实施（12-06，人类确认；轨迹工具耗时改为 TOOL_CALL_STARTED 至完成/失败，不再拆分生成参数与执行两段） |
| S6 | `MODEL_CALL_STARTED`、`MESSAGE_STARTED`、`MESSAGE_BLOCK_COMPLETED` 改为仅实时（不落库、不占号），与 S4 用同一判定入口 | 后端存储；重放守卫回放的事件变少（校验不依赖它们）；升级续流回补不再产生空 START/END，回补正文需另定；需改 Harness 重放与续流相关测试 | 🔴（落库语义变更、影响重放与回补） | ⏳ 未实施；必须人类审核 |
| S7 | 不落库事件的 sequence 改为不与数据库号重叠（例如置 0 或取最近已落库号），并明确 SSE id 规则 | 后端 Mapper/Harness、AG-UI SSE id；前端若依赖帧 id 需同步 | 🔴（协议语义） | ⏳ 未实施；必须人类审核，可延后 |

### 落地状态（12-09）

- 已实施：S1、S2、S3、S5，采纳规则已写入 [执行事件与投影 · 工具事件产出](../../../design/framework/intelligent/runtime-event.md#工具事件产出)。
- 未实施：S6、S7。S4 已实施，落库跳过范围为 `MESSAGE_DELTA`、`REASONING_DELTA` 与 content 草稿预览参数事件；sequence 语义保持本文梳理时的状态，上文"临时 sequence"问题仍存在。
- `ExecutionEventType` 枚举值与 `AafAiTaskEventRegistry` 公开名未删除；前端 `use-copywriting.ts` 隐藏列表中的 `aaf.tool.result_started`、`aaf.tool.result_progress` 已无来源，未清理。

不建议的改动：合并 `RUN_COMPLETED` 与 `EXECUTION_COMPLETED`；合并 `MESSAGE_BLOCK_COMPLETED` 与 `MESSAGE_COMPLETED`；停止落库 `MODEL_CALL_COMPLETED`（它是唯一持久的逐次 token 诊断记录，计费虽不依赖它，但历史排查依赖）。

### 建议顺序

1. S1：独立、无行为变化，可立即做。
2. S4：先在测试库确认 `contentDelta` 已落库，再修。它定义"仅实时"判定的唯一入口，S6 复用该入口。
3. S2、S3、S5：同属"Mapper 少产生无消费方的事件"，可作一个 🟡 任务，派发 developer + tester。
4. S6、S7：涉及落库与协议语义，按 🔴 流程由人类审核后再设计。

全部采纳后，本次对话写库事件从 24 条降到 8 条（S2/S3/S5 去掉 12 条，S6 再去掉 4 条），前端 CUSTOM 帧减少 12 条，逐事件 DEBUG 日志从 48 行降到 0 行（TRACE 关闭时）。

## 未核实项

- `chatter` 前端经 livechat runtime 消费 AG-UI 事件，本次未单独阅读其代码。
- `AssistantAguiController.send` 如何使用 sequence 作为 SSE 帧 id，未读实现；S7 的影响面以此为前提。
- 标注"限定名搜索无生产方"的枚举值需全文 grep 复核。
- `content.draft.upsert` 预览落库问题基于代码阅读推断，未查数据库。
