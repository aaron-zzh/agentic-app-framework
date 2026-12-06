---
level: Practice
layer: Model
purpose: AAF-132 第二批（#13205～#13208）一键生成按依赖推进、风格通用化、初始化字段复用与无需审核交付的技术设计
status: draft
version: 0.1.0
date: 2026-12-05
author: AaronZZH & Kiro
---

# 设计：AIGC 项目模板简化与通用化第二批（AAF-132）

## 参考文档

- 任务清单：[tasks.md](tasks.md)
- 开发记录：[dev-log.md](dev-log.md)（第一批 commit `e0f43fb4`）
- 确认门词汇：`apps/service/aaf-api/src/main/java/com/xuejiai/aaf/module/ai/aigc/configuration/api/AigcConfirmationGateKeys.java`

下文路径省略公共前缀：

- 后端 `aigc/` 指 `apps/service/aaf-api/src/main/java/com/xuejiai/aaf/module/ai/aigc/`
- 前端 `content/` 指 `apps/webui/src/features/studio/content/`
- 种子 `v17` 指 `apps/service/aaf-api/src/main/resources/db/seed/v17__aigc_content_studio_seed.sql`，`v24` 指同目录 `v24__digital_human_seed.sql`

## 现状核实

本节只记录影响设计结论的代码事实，行号以 HEAD（`e0f43fb4` 之后）为准，标“约”的为区间估计。

### 依赖与就绪度已由服务端计算

- `aigc/project/service/AigcProjectService.java` 约 1274-1327 行 `readinessDependencies`：依赖来源有两类，一是 `affectsReadiness` 的关系（relations），二是对象所属动作的 `dependencyTemplateKeys`（按模板键展开到全部实例）。
- 同文件约 1199-1272 行 `evaluateReadiness`：任一依赖未采用即 `BLOCKED_BY_DEPENDENCY`；对象存在活动 Run/预留为 `ACTIVE_RUN`；有待决候选为 `PENDING_CANDIDATE`；已采用为 `SATISFIED`；缺上下文为 `BLOCKED_BY_CONTEXT`；动作 `confirmationPolicy=REQUIRED` 为 `AWAITING_CONFIRMATION`；其余为 `READY`。返回值带 `dependencyObjectIds`、`inputVersions`、`allowedActions`。
- `aigc/execution/service/AigcActionCommandService.java` 约 1049-1080 行 `requireActionReady`：提交动作时重新取 readiness，只放行 `READY`、`SATISFIED`，以及已确认的 `AWAITING_CONFIRMATION`。

结论：“依赖均已采用”的判定已有唯一真理源（服务端 readiness），前端不需要、也不应重算依赖图。

### 第一批两阶段实现的缺口

- `content/object-default-instruction.ts` 约 104-138 行 `buildOneClickProposalPreset` / `buildDeliverablesProposalPreset`：规划阶段取全部 `WORKING_ARTIFACT`，交付物阶段一次取全部非清单 `DELIVERABLE`，不看依赖。
- 后果：交付物之间有依赖时（合成海报依赖图片、配音依赖文案、博客封面依赖正文），下游目标在同一 Task 内提交，会被 `requireActionReady` 以 `BLOCKED_BY_DEPENDENCY` 拒绝。
- `content/object-default-instruction.ts` 约 146-181 行 `findDeliverablePlanObjectIds` 与 `apps/webui/src/app/studio/projects/[id]/page.tsx` 263-272 行 `handlePlanConfirmed` 只覆盖“规划→交付物”一次跳转；`ObjectDetailPanel.tsx` 88、236-240 行的 `planConfirm` 是这一跳转的专用入口。
- `page.tsx` 245-260 行的自动开始只认 `autostart=plan`，`one-click-generation.ts` 19-26 行固定 5 秒 × 6 次的 409 重试。

### 受控生成的执行约束

- `aigc/project/service/AigcProjectGenerationMaterializationService.java` 85-140 行 `approveAndStart`，约 195-215 行 `requireNoCompetingTask`：同项目只允许一个未终结 canonical Task，冲突返回 409。
- `aigc/execution/service/SubmitApprovedGenerationActionToolHandler.java` 96-140 行：模型每次只提交一个 `itemKey`，执行命令带审批时冻结的 `projectVersion` 与 `graphRevision`。
- `AigcActionCommandService.java` 约 322 行与 357-361 行：专业媒体动作要求项目版本、图谱修订与冻结值相等，否则报“项目版本已变化”“项目图谱版本已变化”。采用会 bump 图谱修订（`AigcProjectDeliveryService.java` 约 1004 行 `bumpRevision`）。所以同一批内若某目标先被采用，同批尚未提交的媒体目标会失败。这是现存风险，见“风险与待验证项”。
- 工具调用只创建 Run，Run 异步执行；Task 可能先于 Run 终结。所以“上一批结束”不能只看 Task 终态，还要看对象不再处于 `ACTIVE_RUN`。

### 前端能感知的事件

- `content/AigcEventConsumer.tsx` 23-48 行：订阅 `aigc.` 前缀事件，按 `refs.projectId` 失效 graph、readiness、progress 等查询。
- 采用（含自动默认采用）走 `AigcProjectDeliveryService.java` 970-1027 行 `adoptInternal`，发布 `aigc.candidate.adopted`，前端能及时刷新图谱与就绪度。
- Task 状态由 `apps/service/aaf-framework/.../trace/persistence/TaskStatusEventPublisher.java` 发布 `task.status.changed`，载荷只有 `taskId`，没有 `projectId`，不带 `aigc.` 前缀，所以项目 progress（`currentTask`）不会因 Task 终结而刷新。这是第一批要靠 409 定时重试的根因。
- `AigcObjectVersionAdoptedEvent`（Spring 事件）目前没有任何监听者。

### 交付状态机

- `AigcProjectDeliveryService.java` 450-530 行 `freeze`：只生成清单版本，不改项目状态。
- 532-586 行 `submitReview`：状态 → `REVIEWING`；738-805 行 `decideReview`：批准 → `DELIVERING`（约 785-788 行），退回 → `CREATING`。
- 612-641 行 `requireApprovedManifest`：要求存在已批准且对应当前清单的 Review；由 `aigc/work/service/AigcWorkService.java` 190-193 行收录作品调用，169-171 行要求 `DELIVERING`。
- `AigcProjectService.java` 2061-2089 行 `complete`：要求 `DELIVERING`；完成条件见 `AigcProjectDeliveryService.java` 651-700 行 `completion`，阻断文案“固定已批准 manifest”在 667 行。
- `processPolicy.reviewRequired`（`AigcBlueprintProcessPolicy.java`）与 `deliverableSets[].reviewMode`（`AigcDeliverableSetSpec.java`）目前都只被解析，运行时无人读取。编译器缺省值不一致：`reviewMode` 缺省 `PROJECT`（`AigcCatalogBlueprintCompiler.java` 279 行），`reviewRequired` 缺省 `false`（287 行）。
- 冻结快照已整体下发：`aigc/project/vo/AigcProjectConfigSnapshotVO.java` 的 `snapshot` 字段就是 `AigcProjectBlueprintSnapshotPayload`（含 `processPolicy`、`deliverableSets`），只是 TS 类型 `apps/webui/src/lib/api/rest/ai/aigc/project.ts` 324-333 行只声明了 `slotTemplates`。

### 风格与初始化字段

- 内置风格片段有两份定义：`v17` 约 447-492 行与 `aigc/configuration/service/AigcSnippetProvisioningListener.java` 20-80 行，4 个宣传页风格 `projectTypeCode=service_promo`，`cinematic-lighting` 为 `null`。
- 片段查询按 `projectTypeCode` 精确相等过滤（`AigcSnippetService.java` 153-155 行），`null` 片段不会出现在带类型的查询里。
- `content/NewProjectLauncher.tsx` 1297-1300 行按类型查风格，1315-1345 行下拉默认值；`content/new-project-materials.ts` 156-162 行 `pickDefaultStyleSnippetId` 取同类型第一条。
- `aigc/execution/service/AigcImageActionInputResolver.java` 74-86、107-119 行：对全部图像动作读取 `deliveryRequirements.styleSnippetId`，`AigcSnippetApi.requireUsable` 不校验项目类型。无需改动。
- 初始化字段：`aigc/configuration/api/AigcProjectInitializationSpec.java` 10-34 行平台固定 12 个键；`AigcCatalogBlueprintCompiler.java` 293-305 行把整段 JSON 直接反序列化为记录；`aigc/configuration/service/AigcProjectBlueprintService.java` 47-66 行 VO 原样返回 JSONB；前端 `NewProjectLauncher.tsx` 1115-1151 行直接读 `blueprint.projectInitialization`。
- `v17` 的 7 个通用模板（237-291 行）与博客（294-340 行）各自整段复制 12 字段，宣传页（343-406 行）10 字段改了标签，`v24` 两个数字人蓝图（17-43、47-77 行）各 2～3 字段并带 `validation`，其中视频蓝图 `styleGuidance` 用 `TEXT` 而非 `TEXTAREA`。

## #13205 按依赖分批推进一键生成

### 下一批判定规则

一键生成的对象范围（`isOneClickEligible`）：

- 有 `defaultActionKey` 且有默认指令（`userInstruction.instruction` 非空）
- `semanticRole` 为 `WORKING_ARTIFACT` 或 `DELIVERABLE`，`outputContract` 不是 `COMPOSITE_MANIFEST`
- `contractRole` 不是 `EXCLUDED`。`OPTIONAL` 对象有默认指令即纳入（模板作者写指令即声明它属于默认生成；用户可移除对象跳过）

下一批 = 范围内满足下列全部条件的对象：

- 未采用（`adoptedVersionId == null`）
- 服务端 readiness 状态为 `READY` 或 `AWAITING_CONFIRMATION`，且 `allowedActions` 含其 `defaultActionKey`
- 本会话未以相同输入尝试过（见“防重复与幂等键”）

依赖判定完全复用 readiness，前端不读 relations 与 `dependencyTemplateKeys`。原 `findDeliverablePlanObjectIds` 不再需要。

推进只在项目空闲时判定。空闲 = `progress.currentTask == null` 且范围内没有对象处于 `ACTIVE_RUN`。空闲且下一批为空时，按对象归类停止原因：

| 归类 | 判定 | 界面 |
|------|------|------|
| 等待确认 | 范围内对象为 `PENDING_CANDIDATE`（有 `<槽位>.adopt` 门，或默认采用失败） | 提示“等待确认：对象名”，点击打开对象详情；会话保持开启 |
| 需要提供 | 范围内对象为 `BLOCKED_BY_DEPENDENCY`，且阻塞它的上游不在范围内、未采用、无待决候选 | 提示“需要提供：上游对象名”，点击打开上游对象详情录入文档候选；会话保持开启 |
| 缺少上下文 | `BLOCKED_BY_CONTEXT` | 提示 `blockedReason`，入口打开项目简报；会话保持开启 |
| 生成失败 | 以相同输入尝试过、仍未产生候选 | 提示“未能生成：对象名”，提供“重试”；无其他可推进对象时会话关闭 |
| 全部完成 | 范围内对象均 `SATISFIED` | 提示可以完成交付并定位到交付面板；会话关闭 |

同一时刻可能同时存在多种原因，界面按上表顺序列出，不只显示一种。

### 在哪里计算

| 方案 | 做法 | 优点 | 缺点 |
|------|------|------|------|
| A 前端纯函数 + 会话驱动（推荐） | `resolveOneClickAdvance` 基于 graph、readiness、progress 计算；页面级 hook 在空闲时提议并启动 | 零后端接口变化；依赖规则仍只在服务端；与第一批代码同层替换 | 关闭页面后不再推进；多标签页存在小概率重复（见风险） |
| B 后端新接口返回下一批 | `GET /aigc/projects/{id}/one-click/next-batch` | 规则在 Java，可供将来后端驱动复用 | 新增接口；判定输入与 readiness 完全重叠，前端仍要驱动 |
| C 后端自动推进 | 监听 Task 终态或 `AigcObjectVersionAdoptedEvent`，以项目所有者身份提议、批准、启动 | 关闭页面也能推进；天然单实例 | 需要持久化“自动推进”开关（schema 变更）；后台以用户身份批准提议与扣积分，属权限语义变化；需另建失败与重试状态，接近 `AigcProjectGenerationMaterializationService` 类注释禁止的“第二调度状态机” |
| D 单 Task 含全部目标，由模型排序 | 一次提议全部对象 | 改动最少 | readiness 拒绝下游提交；同批采用后冻结 `graphRevision` 失效；依赖模型自觉等待，不可验证 |

结论：本批采用 A。C 作为“关闭页面仍推进”的后续能力登记到待决策问题，A 的纯函数签名按将来可平移到 Java 的形状设计。

### 触发时机与事件感知

- 创建后：`NewProjectLauncher.tsx` 1581 行改为跳转 `?autostart=generate`，页面读取后开启会话并清除参数。`AUTOSTART_PLAN` 改为 `AUTOSTART_GENERATE = "generate"`。
- 手动开启：`ContentActionBar.tsx` 475-487 行按钮改为“一键生成”，点击即开启会话（不再先打开提议面板），失败时才打开提议面板并预置同一批。
- 每次采用后（含自动默认采用）：`aigc.candidate.adopted` 经 `AigcEventConsumer` 失效 graph 与 readiness，驱动 hook 随查询结果变化重新判定，不需要专门的“采用回调”。`ObjectDetailPanel` 的 `planConfirm` 删除。
- Task 终态：驱动 hook 订阅 `task.status.changed`（`useEventSubscription`），载荷 `taskId` 等于 `progress.currentTask.taskId` 时失效该项目 progress。会话开启且 `currentTask` 非空时，progress 以 10 秒间隔兜底轮询，只覆盖事件通道中断，与 `apps/webui/src/features/chatter/hooks/use-task-list.ts` 39-41 行的兜底轮询做法一致。
- 防抖：空闲条件需稳定 1 秒，判定 `start` 或 `failed` 前用 `fetchQuery(staleTime: 0)` 重新拉取 readiness 与 progress 再算一次。用于吸收“Run 已终结、候选尚未登记”的短暂窗口（候选登记在 `AigcExecutionCandidateProducedListener` 的 `AFTER_COMMIT` 独立事务中）。

### 与 requireNoCompetingTask 的协调

- 前端只在空闲时提议，正常情况下不会遇到 409。
- 仍遇到 409（并发或事件延迟）时不再定时重试同一提议：状态回到“等待空闲”，下一次空闲时重新计算下一批。旧提议停留在 `AWAITING_CONFIRMATION`，不会被执行。
- 删除 `one-click-generation.ts` 的 `CONFLICT_RETRY_INTERVAL_MS`、`CONFLICT_MAX_RETRIES`、`shouldRetryConflict` 与 `use-one-click-generation.ts` 的 `withConflictRetry`。`isConflictError` 保留，用于区分“等待”与“失败”。
- 后端 `requireNoCompetingTask` 不改。

### 门处停下的体验

- `.adopt` 门槽位出候选后，readiness 为 `PENDING_CANDIDATE`，会话停在“等待确认”。
- 对象详情中，会话开启且非替换采用时，“采用”一键生效（沿用第一批对规划对象的一键采用逻辑，`ObjectDetailPanel.tsx` 约 250 行 `requestAdopt`），按钮文案为“采用并继续生成”，提示“采用后将自动生成依赖它的内容”。
- 采用后由事件驱动继续，不需要页面传入回调。

### 失败与重试

- 提议或批准返回非 409 错误：关闭会话，横幅显示错误，打开生成提议面板并预置该批（保留第一批的回退路径）。
- Run 失败或模型未提交某目标：对象回到 `READY` 且输入未变，按“已尝试”归为生成失败。其他可推进对象继续；无可推进对象时停止。
- “重试”清除这些对象的尝试记录并重新开启会话。
- 部分成功时不回滚，已采用对象保持。

### 防重复与幂等键

- 对象尝试键：`${objectId}:${inputVersions.objectVersionId 升序}`，输入版本变化（例如上游被替换采用）即视为新输入，可再次自动生成。
- 批次键：本批对象尝试键升序拼接，用于日志与横幅去重。
- 会话状态存放在新的按项目隔离的持久化 store（`content/one-click-session-store.ts`），形状沿用 `content/graph/view-state-store.ts` 的按项目 `persist` 模式。只存 UI 会话事实（是否开启、已尝试键，上限 50 条），不复制任何服务端数据，符合“服务端数据不进 Zustand”。刷新页面后会话继续。
- 同页防重：驱动 hook 内以 ref 标记“提议进行中”，StrictMode 双调用不会重复提议。
- 批准幂等键：沿用第一批，每个提议生成一次 `approvalIdempotencyKey`，同一提议重放复用。
- 跨标签页：两个标签同时提议时，后批准的一方得到 409 后放弃该提议，下次空闲时对象已不在 `READY`。

### 模板覆盖

**通用模板（`v17` 237-291 行，7 个蓝图共用）**

- 第 1 批 `concept`（门 `concept.adopt`，停下等待确认）
- 第 2 批 `image × N`、`copy`（依赖 `concept`，无 `.adopt` 门，默认采用）
- 第 3 批 `imageHighlight`（依赖 `concept` 与全部 `image`）、`voiceover`（依赖 `copy`，仅在用户添加实例后存在）
- 种子改动：为 `imageHighlight` 与 `voiceover` 槽位补 `userInstruction`；`video` 不补（可选且依赖渠道激活，保持手动）

**宣传页（`v17` 343-406 行）**

- 第 1 批 `pagePlan`（门 `pagePlan.adopt`），第 2 批 `page × N`、`copy`。无需改种子。

**博客（`v17` 294-340 行）**

- 现状：`topic`（`WORKING_ARTIFACT`）与 `sources`（`REFERENCE`）没有动作，`outline.generate` 依赖二者；`outline`、`article`、`cover` 都没有默认指令，第一批一键入口对博客不可见。
- 方案对比：

| 方案 | 做法 | 评价 |
|------|------|------|
| T1 补动作 | 新增 `topic.generate` 等动作、执行绑定与智能体 | 新增动作键、绑定、提示词，范围超出本任务 |
| T2 用户提供后继续 | 保留槽位，一键停在“需要提供：文章选题、来源资料” | 零代码，但与“人工节点只保留选模板、提供资料…”目标不符 |
| T3 资料与上下文替代（推荐） | 删除 `topic`、`sources` 槽位及其关系；`outline.generate` 改为 `requiredContextKeys:["description"]`，来源资料走项目资料文档（`references`），由读资料工具读取 | 与 #13202“项目资料替代品牌资料”一致；链路变为 outline→article→cover |

- 推荐 T3。种子改动：删 2 个槽位与 2 条关系；`outline.generate` 去掉依赖、加上下文键；`article.draft` 依赖改为 `["outline"]`；为 `outline`、`article`、`cover` 补 `userInstruction`。门 `outline.adopt`、`article.adopt` 保留，一键会在提纲、正文后各停一次。
- 待验证：`aigc.outline.generate` 智能体是否已通过读资料工具读取项目文档，developer 实现前确认。

**数字人（`v24`）**

- 两个蓝图对象均无默认指令，不进入一键范围，行为不变；视频蓝图 `script` 同样无动作，不在本任务处理。

### 替换第一批代码（禁兼容层）

| 删除 | 替换为 |
|------|--------|
| `OneClickProposalStage`、`buildOneClickProposalPreset`、`buildDeliverablesProposalPreset`、`isOneClickPlanObject`、`isOneClickDeliverableObject`、`findDeliverablePlanObjectIds`（`object-default-instruction.ts`） | 新文件 `content/one-click-advance.ts`：`isOneClickEligible`、`resolveOneClickAdvance`、`oneClickAttemptKey` |
| `resolveAutostartAction` 的 `presetStage` 输入、`AUTOSTART_PLAN`、409 重试常量（`one-click-generation.ts`） | `resolveAutostartAction` 只判定“数据就绪即开启会话” |
| `useOneClickGeneration` 的 `stage` 与 `retryOnConflict`（`use-one-click-generation.ts`） | 保留“提议 + 全选批准”单步能力，由新 hook `useOneClickAdvance` 调用 |
| `page.tsx` 213-272 行 `oneClickPreset`、`planObjectIds`、`handlePlanConfirmed`、自动开始 effect | 一次调用 `useOneClickAdvance` |
| `ObjectDetailPanel` 的 `planConfirm` 属性 | 读会话 store 的 `active` |
| `one-click-copy.ts` 按阶段的文案函数 | 按批次对象名与停止原因生成文案 |

`getObjectDefaultInstruction`、`nextPrefilledInstruction`、`isAutoDefaultDecision` 保留。

### 生成提议面板文案

`GenerationProposalPanel.tsx`：

- 406、418、516、619 行的 `presetStage` 改为布尔 `presetActive`（是否来自一键预置）。
- 428 行图片预览条件改为“预置条目中存在 `image.` 动作”，不再依赖阶段。
- 658、660 行改为：“已按项目模板预填本批 N 项生成指令（对象名…），确认后创建提议并启动；采用后将按依赖自动继续。”与“可展开查看图片目标的最终提示词；预览报错的目标需修正或移除。”
- 710 行改为：“提示：在创作上下文中把模式切换为‘自动’，确认一次后本批目标会依次生成，无需逐项确认。”
- 496、715 行“有页面的提示词预览失败…移除该页”改为“有目标的提示词预览失败…移除该目标”。

### 接口与类型签名

后端无接口变化。前端新增：

```ts
// content/one-click-advance.ts
export interface OneClickBatch {
  key: string
  objectIds: number[]
  items: AigcProjectGenerationProposalItemInput[]
}

export interface OneClickStopReasons {
  awaitingAdoption: number[]
  needsInput: number[]
  needsContext: Array<{ objectId: number; reason: string }>
  failed: number[]
}

export type OneClickAdvance =
  | { kind: "busy" }
  | { kind: "start"; batch: OneClickBatch }
  | { kind: "stopped"; reasons: OneClickStopReasons }
  | { kind: "done" }

export function isOneClickEligible(object: OneClickObject): boolean

export function oneClickAttemptKey(
  objectId: number,
  readiness: Pick<AigcObjectReadiness, "inputVersions"> | undefined
): string

export function resolveOneClickAdvance(input: {
  objects: AigcProjectObject[]
  readiness: AigcObjectReadiness[]
  hasCurrentTask: boolean
  attemptedKeys: ReadonlySet<string>
}): OneClickAdvance

// content/one-click-session-store.ts
export interface OneClickSessionState {
  active: boolean
  attemptedKeys: string[]
  start: () => void
  stop: () => void
  recordAttempts: (keys: string[]) => void
  clearAttempts: (keys: string[]) => void
}
export function useOneClickSession<T>(
  projectId: number,
  selector: (state: OneClickSessionState) => T
): T

// content/use-one-click-advance.ts
export function useOneClickAdvance(input: {
  projectId: number
  objects: AigcProjectObject[] | undefined
  readiness: AigcObjectReadiness[] | undefined
  progress: AigcProjectProgress | undefined
  enabled: boolean // canEditProject
}): {
  advance: OneClickAdvance | null
  phase: "idle" | "proposing" | "waiting" | "failed"
  error: string | null
  start: () => void
  stop: () => void
  retry: (objectIds: number[]) => void
}
```

`OneClickProposalPreset` 去掉 `stage`，变为 `{ key: string; items: AigcProjectGenerationProposalItemInput[] }`。`ContentActionBar` 增加 `onStartOneClick: () => void` 与 `oneClickAvailable: boolean`，`onOpenProposals` 回到只打开面板。`useAigcProjectProgress` 增加可选参数 `{ pollWhileTaskActive?: boolean }`。

### 改动文件（估计）

| 文件 | 改动 |
|------|------|
| `content/one-click-advance.ts`（新）+ `.test.ts` | 判定纯函数 |
| `content/one-click-session-store.ts`（新）+ `.test.ts` | 会话 store |
| `content/use-one-click-advance.ts`（新） | 驱动 hook |
| `content/object-default-instruction.ts` + `.test.ts` | 删除阶段函数 |
| `content/one-click-generation.ts` + `.test.ts` | 自动开始参数，删重试 |
| `content/use-one-click-generation.ts` | 删阶段与重试 |
| `content/one-click-copy.ts` + `.test.ts` | 文案按批次与原因 |
| `content/ContentActionBar.tsx`、`ObjectDetailPanel.tsx`、`GenerationProposalPanel.tsx`、`NewProjectLauncher.tsx` | 接线与文案 |
| `apps/webui/src/app/studio/projects/[id]/page.tsx` | 替换编排 |
| `apps/webui/src/lib/api/rest/ai/aigc/project.ts` | progress 兜底轮询参数 |
| `v17` | 通用模板补 2 处指令；博客结构调整与 3 处指令 |
| `apps/service/aaf-api/src/test/.../project/service/CatalogBlueprintSeedSnapshotTest.java` | 博客快照断言 |

### 风险等级

🔴。按协作规范改动文件 ≥5 且跨前端与种子，强制升级。没有接口签名、权限或 schema 变更；博客蓝图结构调整需要人类确认。

### 测试要点

developer（Vitest）：

- `resolveOneClickAdvance`：通用模板三批顺序；`concept` 为 `PENDING_CANDIDATE` 时停在等待确认；`imageHighlight` 在任一图片未采用时不入批；`voiceover` 在 `copy` 采用后入批；有 `ACTIVE_RUN` 或 `currentTask` 时返回 `busy`；同尝试键对象归为 `failed`，上游替换采用后尝试键变化可再次入批；`BLOCKED_BY_DEPENDENCY` 且上游不在范围内归为 `needsInput`；`EXCLUDED`、`COMPOSITE_MANIFEST`、无指令对象不入范围；全部 `SATISFIED` 返回 `done`。
- `oneClickAttemptKey` 对输入版本顺序无关。
- 会话 store 按项目隔离、尝试键上限。
- `resolveAutostartAction`、文案函数。
- `GenerationProposalPanel` 预置时图片预览条件（既有 `.test.tsx` 补用例）。

developer（Surefire）：

- `CatalogBlueprintSeedSnapshotTest`：博客蓝图编译与快照通过；`outline.generate` 无依赖、上下文键为 `description`；通用模板 `imageHighlight`、`voiceover` 带默认指令。

tester（验收，`*.accept.test.ts(x)` 或 Playwright）：

- 通用模板创建后自动生成创意方向并停下；采用后自动生成图片与文案；图片全部采用后自动生成合成海报。
- 宣传页：采用页面规划后自动生成全部页面与文案。
- 博客：创建后自动生成提纲并停下，采用后生成正文并停下，采用后生成封面。
- 生成失败的对象显示“未能生成”，重试后恢复推进；其余对象不受影响。
- 推进中刷新页面，会话继续；停止后不再自动提议。

## #13206 风格选择通用化

### 片段归属

| 方案 | 做法 | 评价 |
|------|------|------|
| S1 `projectTypeCode=null`（推荐） | 4 个宣传页风格改为不绑定类型，分类保持“风格” | 复用既有“`null` 即共享”语义（`cinematic-lighting` 已如此） |
| S2 新增分类或标签“视觉类” | 新分类值或片段标签 | 片段没有标签模型；新分类会让品牌页（`BrandProfilesView.tsx` 331-333 行按“风格”查询）漏掉这些片段 |

“视觉类模板”不维护类型清单，以蓝图是否在初始化字段中声明 `source: STYLE_SNIPPET` 下拉为准，符合“模板行为由蓝图声明驱动”。

### 前端过滤规则

- `NewProjectLauncher.tsx` 1297-1300 行查询去掉 `projectTypeCode`，只按分类“风格”查（接口默认 `pageSize=200`，`apps/webui/src/lib/api/rest/ai/aigc/configuration.ts` 187-193 行）。
- 新纯函数 `visibleStyleSnippets(snippets, projectTypeCode)`：保留 `projectTypeCode` 为空或等于当前类型的片段；排序为同类型、内置、`id` 升序。
- 默认值顺序不变：品牌规则 `rules[brandRuleKey]` 优先，其次下拉声明的默认值，最后为空（不使用风格）。

### 默认风格

宣传页提示词依赖风格，需要一个确定的默认值；改为共享后，“同类型第一条”不再成立。

| 方案 | 做法 | 评价 |
|------|------|------|
| D1 下拉声明内置编码（推荐） | `STYLE_SNIPPET` 下拉的 `default` 取内置编码，如 `"promo-dark-tech-purple"`；片段 VO 增加 `builtinCode` | 声明式、跨组织稳定；与 `AigcBrandBootstrapInitializer.java` 150-173 行用内置编码找默认风格一致 |
| D2 依赖插入顺序 | 把 `cinematic-lighting` 改分类，靠 `id` 顺序取第一条 | 无接口变化，但隐式依赖种子顺序 |

推荐 D1。通用模板不声明默认风格，无品牌时为“不使用风格”。`pickDefaultStyleSnippetId` 改为 `pickDefaultStyleSnippetId(snippets, defaultBuiltinCode)`。

### 哪些蓝图加风格下拉

- 7 个通用模板：`deliveryRequirements` 加 `validation.selects:[{"key":"styleSnippetId","label":"视觉风格","source":"STYLE_SNIPPET","brandRuleKey":"defaultStyleSnippetId"}]`。
- 声明下拉后该字段由下拉管理，`NewProjectLauncher.tsx` 1305-1309 行的 `selectFieldKeys` 会把它排除出 AI 补全。通用模板 `deliveryRequirements` 现为 `aiAssist:true`，改为 `false`。服务端只程序化读取 `styleSnippetId`（全仓仅 `AigcImageActionInputResolver.java` 110 行），其余交付要求由其他文本字段承载。
- 宣传页：下拉 `default` 改为 `"promo-dark-tech-purple"`。
- 博客与数字人不加。

### 后端

- `AigcImageActionInputResolver` 不改。
- `AigcSnippetProvisioningListener.java` 55-79 行 4 个宣传页风格的类型改为 `null`；`v17` 对应 4 行同步。两处重复定义是既有问题，本任务不合并，登记到改进意见。
- `AigcSnippetVO` 与 `AigcSnippetService.java` 约 80-92 行 `toVO` 增加 `builtinCode`（新增只读字段，向后不破坏）。

### 数据迁移

- 种子未部署，直接改 `v17` 与 Listener，不新增迁移脚本。
- 已执行过 `v17` 的开发库：`ON CONFLICT DO NOTHING` 不会更新已有片段，且 Flyway 校验和会变化，需要重建开发库或执行 `flyway repair` 后手动更新 4 行。此事项需人类确认（见待决策问题）。

### 接口与类型签名

```java
// aigc/configuration/vo/AigcSnippetVO.java 新增字段
String builtinCode
```

```ts
// apps/webui/src/lib/api/rest/ai/aigc/configuration.ts
export interface AigcSnippet {
  // …既有字段
  builtinCode: string | null
}

// content/new-project-materials.ts
export function visibleStyleSnippets<T extends StyleSnippetCandidate>(
  snippets: T[],
  projectTypeCode: string
): T[]
export function pickDefaultStyleSnippetId(
  snippets: StyleSnippetCandidate[],
  defaultBuiltinCode: string | undefined
): number | undefined
```

`StyleSnippetCandidate` 增加 `builtin: boolean`、`builtinCode: string | null`。

### 改动文件（估计）

`AigcSnippetProvisioningListener.java` + 测试、`AigcSnippetVO.java`、`AigcSnippetService.java`、`v17`（片段 4 行、7 个通用模板与宣传页下拉）、`configuration.ts`、`new-project-materials.ts` + 测试、`NewProjectLauncher.tsx`。约 9 个文件。

### 风险等级

🔴（文件数 ≥5、跨前后端）。行为风险低：VO 只新增字段；风格解析链路不变。

### 测试要点

- Surefire：`AigcSnippetProvisioningListenerTest` 断言 4 个宣传页风格 `projectTypeCode` 为空；`AigcSnippetServiceTest`（如无则新增用例）断言 VO 带 `builtinCode`；`CatalogBlueprintSeedSnapshotTest` 断言 7 个通用模板 `deliveryRequirements` 带风格下拉。
- Vitest：`visibleStyleSnippets` 过滤与排序；`pickDefaultStyleSnippetId` 按内置编码命中、未命中返回 `undefined`。
- tester：通用模板创建页出现风格下拉并列出共享风格；选择风格后生成的图片提示词附带风格要求（看 Run 的 `effectiveInput`）；宣传页无品牌时默认“暗黑科技紫”；有品牌默认风格时以品牌为准。

## #13207 初始化字段复用

### 平台基础字段定义位置

| 方案 | 评价 |
|------|------|
| 代码常量（推荐） | 12 个字段键本就是 `AigcProjectInitializationSpec.FIELD_KEYS` 代码常量，物化与生成提议都按键处理语义（`AigcProjectMaterializer.java` 356-360、497-499 行，`AigcProjectGenerationProposalService.java` 729 行）。基础定义与键放在一处，单一真理源 |
| 种子表 | 需要新表与迁移，键的语义仍在代码，形成两处定义 |
| 配置项 | 结构化字段不适合放系统配置，且无版本化 |

新增 `aigc/configuration/api/AigcProjectInitializationFieldCatalog.java`，持有 12 个基础字段（标签、描述、`valueType`、`aiAssist`、`affectsStructure`、`orderNo`），取值以现有 7 个通用模板为准。`FIELD_KEYS` 移入该类，`AigcProjectInitializationSpec.supportedFieldKeys()` 委托它。

### 蓝图覆盖语法

`fields` 仍是数组，每项必须有 `key`，其余属性均为覆盖项：

```json
{"fields":[
  {"key":"description","label":"主推产品 / 服务","required":true},
  {"key":"targetAudience","required":true},
  {"key":"background"}
]}
```

- 只列出的键出现在项目中，未列出的基础字段不继承。数字人蓝图只要 2～3 个字段，“全量继承 + 排除”的写法会更啰嗦。
- 可覆盖：`label`、`description`、`required`、`aiAssist`、`affectsStructure`、`orderNo`、`validation`。
- `valueType` 只允许在同一存储形态内覆盖：`TEXT` 与 `TEXTAREA` 互换（数字人视频 `styleGuidance` 需要）；`STRING_LIST`、`JSON` 不可改。不兼容即编译报错。
- `validation` 整体替换，不做深合并，`selects` 不会出现半合并状态。
- 不提供 `extends` 或 `"fields":"ALL"` 简写，一个键一行已足够短（YAGNI）。

备选“`extends: platform` + `overrides` 对象”需要另一套排除语法，且无法表达字段顺序，不采用。

### Compiler 合并规则

`AigcCatalogBlueprintCompiler.java` 293-305 行 `projectInitialization` 改为：

1. 读 `fields` 原始数组；键未知或重复报 `CONFIGURATION_INCOMPATIBLE`
2. 对每项调用 `AigcProjectInitializationFieldCatalog.resolve(key, overrides)`：基础值为底，覆盖项中出现的属性替换基础值
3. 校验 `valueType` 兼容性
4. 构造 `FieldSpec`；`documents` 解析不变

编译结果写入快照 `AigcProjectBlueprintSnapshotPayload.projectInitialization`，物化、生成提议、简报等项目侧消费者读到的仍是完整字段，不受影响。

助理生成蓝图（`BlueprintSnapshotNormalizer.java` 445-449 行与提议工具 schema）本任务不改，继续提交完整字段。完整字段本身就是合法的覆盖写法，将来需要统一时可直接接入同一 `resolve`。

### 前端影响

- `NewProjectLauncher.tsx` 1115-1151 行读取的是蓝图 VO 原始 JSON，压缩写法会缺标签，必须改为读编译结果。
- 方案：`AigcProjectBlueprintVO` 保留原始 `projectInitialization`（管理端编辑原文），新增 `effectiveProjectInitialization`（编译结果）。编译失败（草稿 JSON 非法）时该字段为 `null`，不让列表接口报错。
- TS：`AigcProjectBlueprint.projectInitialization` 类型改为 `Record<string, unknown>`，新增 `effectiveProjectInitialization: AigcProjectInitialization | null`；`NewProjectLauncher` 改读后者。
- `content/project-initialization-fields.ts` 28-45 行是前端第三份字段标签。简报面板用它，但项目侧标签应来自快照。不在本任务范围，登记到改进意见。

### 种子改写范围

| 蓝图 | 改写 |
|------|------|
| `v17` 7 个通用模板 | 12 行全部改为只写 `key`（`deliveryRequirements` 带 #13206 的下拉与 `aiAssist:false`） |
| `v17` 博客 | 只写差异：`description`、`background`、`targetAudience`、`requirements`、`keyMessages`、`styleGuidance` 的标签或描述 |
| `v17` 宣传页 | 写 10 个字段的差异（标签、描述、`required`、`orderNo`、`validation`） |
| `v24` 两个数字人 | 写差异；视频 `styleGuidance` 用 `valueType:"TEXT"` |

### 接口与类型签名

```java
// aigc/configuration/api/AigcProjectInitializationFieldCatalog.java（新）
public final class AigcProjectInitializationFieldCatalog {
    public static Set<String> fieldKeys();
    public static AigcProjectInitializationSpec.FieldSpec base(String key);
    /** 基础字段叠加蓝图覆盖项；键未知、valueType 不兼容时抛 IllegalArgumentException。 */
    public static AigcProjectInitializationSpec.FieldSpec resolve(
            String key, Map<String, Object> overrides);
}

// aigc/configuration/vo/AigcProjectBlueprintVO.java 新增字段
AigcProjectInitializationSpec effectiveProjectInitialization
```

### 改动文件（估计）

新 `AigcProjectInitializationFieldCatalog.java` + 测试、`AigcProjectInitializationSpec.java`、`AigcCatalogBlueprintCompiler.java` + 测试、`AigcProjectBlueprintVO.java`、`AigcProjectBlueprintService.java`、`v17`、`v24`、`CatalogBlueprintSeedSnapshotTest.java`、`configuration.ts`、`NewProjectLauncher.tsx`。约 11 个文件。

### 风险等级

🔴（文件数 ≥5、跨前后端、改变蓝图 JSON 语法）。蓝图 VO 只新增字段。

### 测试要点

- Surefire：`AigcProjectInitializationFieldCatalogTest` 覆盖只写键取基础值、覆盖项替换、`validation` 整体替换、`TEXT`↔`TEXTAREA` 允许、`STRING_LIST`→`TEXT` 拒绝、未知键拒绝。`AigcCatalogBlueprintCompilerTest` 覆盖压缩写法编译为完整 `FieldSpec`。`CatalogBlueprintSeedSnapshotTest` 增加金样断言：改写后全部内置蓝图的编译结果与改写前展开的字段逐项相等（防止压缩时漏改）。
- Vitest：`NewProjectLauncher` 既有测试改用 `effectiveProjectInitialization` 夹具。
- tester：各内置模板创建页字段、标签、必填、顺序与改写前一致；宣传页下拉正常；数字人描述长度校验仍生效。

## #13208 无需审核的交付

### 判定读取哪个字段

- 读取项目冻结快照（`project.configSnapshotId` 对应快照），不读当前蓝图。
- 规则：需要审核 ⇔ `processPolicy.reviewRequired == true` 且该清单槽位（`setObject.blueprintTemplateKey` 匹配的 `deliverableSets[].setTemplateKey`）的 `reviewMode == "PROJECT"`。等价于任务描述中“`reviewRequired=false` 或 `reviewMode=NONE` 即免审”。
- 冲突处理：
  - `reviewRequired=false` 时项目级不审核优先；若某清单仍写 `PROJECT`，编译器发布校验与 `BlueprintSnapshotValidator` 拒绝，不让不一致的数据进入快照。
  - `reviewRequired=true` 而某清单为 `NONE`，视为该清单豁免，允许。
  - `reviewMode` 缺省值由“恒为 `PROJECT`”改为“`reviewRequired ? PROJECT : NONE`”（`AigcCatalogBlueprintCompiler.java` 279 行），省略字段不会触发冲突。
  - `reviewMode` 合法值收敛为 `PROJECT`、`NONE`。校验放在编译器、`BlueprintSnapshotValidator` 与提议工具 schema 的 `enum`（`SubmitAssistantBlueprintProposalToolHandler.java` 247 行）。不放进 `AigcDeliverableSetSpec` 构造器，避免已存快照中助理生成的非常规取值反序列化失败。
- 两个字段表达同一事实，长期应只留一个。本任务先保证一致与单点读取，删除哪一个列入待决策问题。

单点实现：

```java
// aigc/project/service/AigcDeliveryReviewPolicy.java（新，包内）
final class AigcDeliveryReviewPolicy {
    /** 冻结快照中该 DeliverableSet 是否需要审核。 */
    static boolean reviewRequired(
            AigcProjectBlueprintSnapshotPayload snapshot, String setTemplateKey);
}
```

### 后端状态机

| 方案 | 做法 | 评价 |
|------|------|------|
| F1 冻结即进入交付（推荐） | `freeze` 非重放路径在免审时把项目置为 `DELIVERING` 并发布 `delivery.started` 活动 | 与任务描述一致，前端少一步；冻结在免审模式下锁定内容，按钮文案明示“冻结并进入交付” |
| F2 新增“开始交付”命令 | `POST /aigc/projects/{id}/deliverable-sets/{setId}/_deliver`，校验当前清单后进入 `DELIVERING` | 冻结语义不随策略变化，与 `submitReview` 对称；多一个接口、一个前端步骤 |

两种方案都没有回到编辑态的路径（审核模式靠“退回”回到 `CREATING`，`AigcProjectLifecycle` 没有重开命令），冻结前评估阶段已能发现缺口，可以接受。推荐 F1。

配套改动（F1）：

- `AigcProjectDeliveryService.freeze`（450-530 行）：`supersedeCurrent` 之后，免审则 `project.setStatus(DELIVERING)`。重放分支（约 459-465 行）不改状态。
- `submitReview`（532-586 行）：免审清单直接拒绝“该交付包无需审核”，不留两条进入交付的路径。`decideReview` 不加限制，存量待审记录仍可处理。
- `requireApprovedManifest`（612-641 行）改名为 `requireDeliverableManifest`：需要审核时沿用已批准 Review 查找；免审时只校验 `requireCurrentManifest` 与 `requireManifestCurrentEvidence`，`evidenceHash` 取清单载荷。
- `AigcWorkService.collect` 169-171 行条件不变（仍要求 `DELIVERING`），文案改为“项目进入 DELIVERING 后才能收录 Work”；190-193 行改调新方法。
- `completion` 667 行阻断文案改为“至少需要一个固定当前交付清单的未归档 Work”。
- `AigcProjectService.complete` 不改。

### 接口签名变化（协调者同步使用方）

```java
// aigc/project/api/AigcDeliverableManifestView.java（替换 AigcApprovedManifestView）
public record AigcDeliverableManifestView(
        Long projectId,
        Long deliverableSetObjectId,
        Long manifestObjectVersionId,
        Long reviewObjectId, // 免审时为 null
        String evidenceHash) {}

// aigc/project/api/AigcProjectApi.java 117-118 行
AigcDeliverableManifestView requireDeliverableManifest(
        Long projectId, Long deliverableSetObjectId, Long manifestObjectVersionId);
```

使用方已全仓核实只有 3 处：`AigcProjectApi`、`AigcProjectService` 2044-2050 行、`AigcWorkService` 190 行。按禁兼容层原则直接改名，不保留旧方法。

### 前端

- TS 类型补齐（`apps/webui/src/lib/api/rest/ai/aigc/project.ts` 324-333 行）：

```ts
export interface AigcDeliverableSetPolicy {
  setTemplateKey: string
  completionMode: string
  reviewMode: "PROJECT" | "NONE"
  publicationPolicy: "NONE" | "OPTIONAL" | "AT_LEAST_ONE_SUCCESS" | "ALL_SELECTED_CHANNELS"
}

export interface AigcProcessPolicy {
  reviewRequired: boolean
  publicationPolicy: AigcDeliverableSetPolicy["publicationPolicy"]
  confirmationGateKeys: string[]
}

export interface AigcProjectConfigSnapshot {
  // …既有字段
  snapshot: {
    slotTemplates: AigcProjectSlotTemplateSpec[]
    deliverableSets: AigcDeliverableSetPolicy[]
    processPolicy: AigcProcessPolicy
  }
}
```

- `delivery-completion.ts`：

```ts
export function isDeliveryReviewRequired(
  snapshot: AigcProjectConfigSnapshot["snapshot"] | null | undefined,
  setTemplateKey: string | null
): boolean // 快照未加载时返回 true（保守显示审核步骤，但一键入口在快照就绪前禁用）

export function deliveryStepsFor(reviewRequired: boolean): readonly DeliveryStep[]
// 需要审核：evaluate → freeze → submit → approve → collect → complete
// 免审：   evaluate → freeze → collect → complete

export function resolveDeliveryStartStep(input: {
  status: AigcProjectStatus
  reviewRequired: boolean
  hasPendingReview: boolean
  hasApprovedReview: boolean
  hasWork: boolean
}): DeliveryStep | null
// DELIVERING：有作品 → complete；免审 → collect；需审核且已批准 → collect；否则 null

export function deliveryStepsFrom(steps: readonly DeliveryStep[], start: DeliveryStep): DeliveryStep[]
```

- `DeliveryWorkflowPanel.tsx`：用已有 `useAigcProjectConfiguration`（`project.ts` 1623-1630 行）取快照，计算 `reviewRequired`。免审时隐藏提交审核与批准、退回按钮，冻结按钮文案为“冻结并进入交付”；`runCompleteDelivery`（181-279 行）的步骤序列改由 `deliveryStepsFor` 生成；权限检查只看剩余步骤，免审时不再要求 `canSubmitReview`、`canDecideReview`。
- 前端判定与后端规则重复一份单行逻辑。后端是权威：误判时 `submitReview` 或收录会返回明确错误。备选方案是后端在 progress 的 `DeliveryProgress` 增加 `reviewRequired`，但该结构按项目而非按清单，不适合多清单，故不采用。

### 数字人蓝图回归

- `v24` 两个蓝图均为 `reviewRequired=false`、`reviewMode=NONE`、`publicationPolicy=NONE`，规则一致，不触发冲突校验。
- 行为变化：此前只能走送审→批准才能收录与完成；改后冻结即进入交付，收录作品、完成项目。`submitReview` 对其返回“无需审核”。
- `postDeliveryAction` 目前无代码解析，不受影响。
- 进入 `DELIVERING` 的权限从“审核权限（批准）”变为“项目更新权限（冻结）”，属于免审策略的本意，但需要人类确认（见待决策问题）。

### 改动文件（估计）

后端：`AigcProjectDeliveryService.java`、新 `AigcDeliveryReviewPolicy.java`、`AigcDeliverableManifestView.java`（替换旧 View）、`AigcProjectApi.java`、`AigcProjectService.java`、`AigcWorkService.java`、`AigcCatalogBlueprintCompiler.java`、`BlueprintSnapshotValidator.java`、`SubmitAssistantBlueprintProposalToolHandler.java`，以及测试 `AigcProjectDeliveryServiceTest`、`AigcWorkServiceTest`、`AigcCatalogBlueprintCompilerTest`、`BlueprintSnapshotValidatorTest`。前端：`project.ts`、`delivery-completion.ts` + 测试、`DeliveryWorkflowPanel.tsx` + `.test.tsx`。约 17 个文件。

### 风险等级

🔴：接口签名变更、项目状态机变更、进入交付的权限语义变化。

### 测试要点

- Surefire：
  - `AigcDeliveryReviewPolicyTest`：四种组合。
  - `AigcProjectDeliveryServiceTest`：免审 `freeze` 后状态为 `DELIVERING`；需审核 `freeze` 后状态不变；免审 `submitReview` 被拒；`freeze` 重放不重复改状态；`requireDeliverableManifest` 免审时清单过期（证据变化）被拒，需审核时无批准 Review 被拒。
  - `AigcWorkServiceTest`：免审项目收录成功，`reviewObjectId` 为空。
  - 编译器与快照校验：`reviewRequired=false` + `PROJECT` 被拒；缺省 `reviewMode` 按 `reviewRequired` 推导；非法 `reviewMode` 被拒。
- Vitest：`isDeliveryReviewRequired`、`deliveryStepsFor`、`resolveDeliveryStartStep` 免审分支；`DeliveryWorkflowPanel` 免审时不显示审核按钮且一键执行四步。
- tester：
  - 数字人资产项目：生成形象→采用→完成交付（四步）→项目完成。
  - 通用模板（需审核）：六步行为不变；退回后可再次编辑。
  - 免审项目冻结后内容只读。

## 拆分顺序与依赖

```text
#13207 初始化字段复用 ──→ #13206 风格通用化 ──┐
                                              ├─→ #13205 按依赖分批推进
#13208 无需审核的交付 ────────────────────────┘
```

- #13207 先做：它重写 `v17`、`v24` 的初始化字段段落。#13206 在压缩后的写法上加下拉，避免同一段种子两次大改冲突。
- #13208 与前两者无文件交集（不改种子），可与 #13207 并行，由另一 developer 承担。
- #13205 最后：它改 `v17` 槽位与动作段落，并依赖 #13208 的交付面板给出“全部完成”后的落点。
- 每项完工前 `pnpm check:affected` 全绿；四项都是 🔴，按协作规范需人类审核本设计后再开发。

## 风险与待验证项

| 风险 | 影响 | 处理 |
|------|------|------|
| 同批目标冻结 `graphRevision`/`projectVersion`（`AigcActionCommandService.java` 约 322、357-361 行），批内某目标先被默认采用会让后续媒体目标提交失败 | 通用模板第 2 批（图片 + 文案）中文案先完成时图片可能失败；#13205 能把失败归为“未能生成”并重试，但不能根除 | developer 在 #13205 开发前复现确认。若属实，另开任务评估“受控桥接命令改为按提交时 readiness 校验、不比对冻结修订”，不在本批顺带修改 |
| Run 终结与候选登记之间的短暂窗口 | 驱动误判“生成失败” | 1 秒稳定期 + 判定前强制拉取最新数据 |
| 多标签页并发推进 | 极端时序下同一对象被重复生成，浪费积分 | 409 后放弃旧提议；残余风险接受，后端驱动（方案 C）可根除 |
| 博客结构调整 | 已创建的博客项目快照不变，不受影响；新项目不再有选题、来源对象 | 需人类确认 T3 |
| 开发库已执行旧 `v17`/`v24` | 校验和不一致，启动失败 | 重建开发库或 `flyway repair` |
| 前端审核策略判定与后端重复 | 规则漂移 | 双端同规则单测；后端拒绝兜底 |

## 需要人类决策的问题

| # | 问题 | 选项 | 推荐 |
|---|------|------|------|
| 1 | 一键推进由谁驱动 | A 前端会话驱动 / C 后端自动推进（关页面也继续，需 schema 与权限设计） | A；C 作为后续需求登记 |
| 2 | 博客选题、来源资料无动作 | T1 补动作 / T2 停下等用户提供 / T3 删槽位，改用项目简介与资料文档 | T3 |
| 3 | 可选（OPTIONAL）对象是否纳入一键 | 有默认指令即纳入 / 只纳入 REQUIRED | 有默认指令即纳入 |
| 4 | 交付面板是否默认勾选已采用的可选对象 | 默认勾选 / 维持手动 | 默认勾选，否则合成海报生成后不进清单；如同意，作为 #13205 的小改动并入 |
| 5 | “一键生成”按钮行为 | 直接开启自动推进 / 仍先打开提议面板确认 | 直接开启，失败才打开面板 |
| 6 | 默认风格的表达 | D1 下拉声明内置编码 + VO 加 `builtinCode` / D2 依赖插入顺序 | D1 |
| 7 | 通用模板交付要求字段改为仅下拉并关闭 AI 补全 | 同意 / 保留 AI 补全（需支持下拉与 AI 混合，范围扩大） | 同意 |
| 8 | 博客是否加风格下拉 | 加 / 不加 | 不加 |
| 9 | 种子处理方式 | 直接改 `v17`、`v24` 并重建开发库 / 新增种子版本（需协调者登记号段） | 直接改（未部署） |
| 10 | 初始化字段覆盖是否允许改 `valueType` | 仅 `TEXT`↔`TEXTAREA` / 完全禁止（数字人视频字段需改回 `TEXTAREA`） | 仅 `TEXT`↔`TEXTAREA` |
| 11 | 免审时如何进入交付 | F1 冻结即进入交付 / F2 新增“开始交付”命令 | F1 |
| 12 | `reviewRequired` 与 `reviewMode` 双字段 | 本批校验一致，后续删除 `processPolicy.reviewRequired` / 本批即删除其一 | 本批校验一致，删除动作登记改进意见 |
| 13 | `requireApprovedManifest` 改名为 `requireDeliverableManifest`（接口签名变更，3 处使用方） | 改名 / 保留旧名只改语义 | 改名 |
| 14 | 免审项目进入交付只需项目更新权限，不再需要审核权限 | 接受 / 免审也要求审核权限 | 接受 |
| 15 | 同批冻结修订导致媒体目标失败的问题 | 先复现，属实另开任务 / 本批顺带修 | 先复现，另开任务 |

## 决策记录

2026-12-05 人类审核：上述待决策问题全部采用推荐选项，设计通过，可按任务开发。

补充原则：操作尽量简单；每个可配置项都有默认值；能由 AI 推断的值自动生成推荐值并预填；所有默认值与推荐值都可手动调整。
