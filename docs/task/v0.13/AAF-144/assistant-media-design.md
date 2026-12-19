---
level: Practice
layer: Model
purpose: 讲稿改由助理生成的方案：助理调用支持图片输入、内置技能以 Markdown 为源同步入库、讲稿任务以固定执行配置调用助理
status: active
version: 0.1.0
date: 2026-12-14
author: AaronZZH & Kiro
related:
  - design.md
  - tasks.md
---

# 讲稿由助理生成：图片输入与 Markdown 技能

已于 12-15 经人类审核通过（🔴 改助理框架公共接口 `AssistantCommand`，影响所有助理调用方）。实现完成后并入助理与技能的设计文档。

## 决策（12-14 经人类确认）

- 批量与对话都走助理，只有一条生成路径；助理与技能的改进讲稿直接受益。
- 讲稿默认由讲解数字人关联的助理（`DigitalHuman.assistantId`）生成，没有关联时用本人的默认助理。
- 技能以 Markdown 为源，不新增 SQL 文件；确需 SQL 时只改 v701。
- 先做导出 MP4（#14407），本方案审核通过后再改讲稿生成。

## 现状

| 环节 | 现状 | 缺口 |
|---|---|---|
| 固定执行配置 | `AssistantInvocation` 已有 `requestedSkillKey`、`MemoryMode.DISABLED`、`ExecutionIntent.DECOMPOSE_NONE`；`InvocationProfile` 有 `toolScopeRestricted` + `allowedToolKeys` | 无 |
| 图片输入 | `AgentMessage(messageId, role, text, attachments)` 已支持附件；`ResilientChatService` 检测到图片按 `vision` 路由与计费 | `AssistantCommand.input` 只是字符串，图片进不了助理链路 |
| 内置技能 | `ai_skill_definition` + `ai_skill_version`（含 `ai_skill_model_requirement`、`ai_skill_tool_requirement`），现有内置技能写在 `v12__init_seed_data.sql` | 没有 Markdown 源；正文改一次要改 SQL |
| 提示词 | `aaf/prompts/*.md` 经 `PromptMarkdownSourceSynchronizer` 同步，根对象仍要 v12 种子 | 技能没有对应机制 |

## 方案

### 助理调用支持图片

- `AssistantCommand` 增 `List<InputAttachment> attachments`（默认空）：`InputAttachment(mediaType, fileId 或 url, altText)`，只允许图片（png、jpeg、webp），单次至多 8 张、单张 ≤ 5 MB。
- 组装用户消息处（`AssistantApplicationService` 构造首条用户 `AgentMessage` 的位置）把 `attachments` 转为 `AgentMessage.Attachment`；平台文件在框架边界外由调用方解析为可访问地址或 base64，框架只认 url / data URL，不依赖文件模块。
- 模型选择：附件非空时路由能力为 `vision`；所选助理模型不支持图片时，按技能的模型要求（下节 `vision`）改选系统默认视觉模型，并在执行事件中记录改选原因。
- 记忆与上下文：附件不进长期记忆；`MemoryMode.DISABLED` 时整轮不写记忆。
- 兼容面：字段默认空，现有调用方不改；对话前端上传图片（如有）以后可直接复用。

### 内置技能以 Markdown 为源

- 源文件：`apps/service/aaf-api/src/main/resources/aaf/skills/*.md`，front matter：`code`、`name`、`summary`、`version`（递增）、`toolAccessMode`、`tools`（`tool_id`、`required`、`usagePurpose`）、`models`（`capability`、`required`、`rationale`）、`changeSummary`；正文为技能内容。
- 同步：`SkillMarkdownSourceSynchronizer`（照 `PromptMarkdownSourceSynchronizer`），启动时按 `code` 找内置技能，没有就新建根对象（`built_in = TRUE`、`visibility = SYSTEM`），`version` 变大且内容哈希不同则追加一个 `APPROVED` 版本并设为当前版本；同版本号内容哈希不同即启动失败（防止改正文忘记升版本）。开关沿用 `aaf.prompt.source-sync.mode` 的取值（DISABLED / DEV_PUBLISH …），不另起配置。
- 本期只新增一个技能，现有 v12 中的内置技能不迁移（可另立任务）。

### 内置技能「课件讲稿」

`aaf/skills/builtin-sdoc-transcript.md`：

- 正文：口语化、每页时长目标（默认 30～60 秒，可由附加要求覆盖）、承接上一页、只依据页面图与文字不编造、术语首次出现解释、不念页码与页眉页脚；输出严格 JSON `{"pages":[{"index":n,"transcript":"…"}]}`。
- 模型要求：`vision`（必需）；工具：本期无（批量调用不开工具）。
- 对话路径（后续）：同一技能按需激活，增工具 `sdoc_transcript`（提交 TRANSCRIPT 任务：文档、页、附加要求），助理不直接写讲稿。

### 讲稿任务改为调用助理

- `TranscriptRunner` 每批 3 页：附件为各页渲染图（PDFBox，长边 1024，PNG），文本为各页抽取文字、标题、章节大纲、上一页讲稿摘要与附加要求；调用 `AssistantApplicationService.invoke`，固定 `requestedSkillKey = builtin-sdoc-transcript`、`MemoryMode.DISABLED`、`DECOMPOSE_NONE`、`toolScopeRestricted = true` 且工具集为空；收集最终输出解析 JSON。
- 助理：数字人关联的助理，否则本人默认助理；任务输入记 `assistantId` 与 `assistantRevision`。
- 输入哈希 = 页文字 + 页面图哈希 + 技能版本 + 助理版本 + 附加要求；任一变化下次重做。
- 删除 `TranscriptRunner` 中直接调用 `ResilientChatService` 的路径与常量提示词（禁兼容层）。
- 前端：页条多选 + 「要求」输入框，本页与批量都提交同一任务（`pages`、`instruction`）。

## 任务（审核通过后登记）

| 任务 | 内容 |
|---|---|
| #14408 | `AssistantCommand.attachments` 与消息组装、视觉路由改选 |
| #14409 | `SkillMarkdownSourceSynchronizer` 与「课件讲稿」技能 |
| #14410 | `TranscriptRunner` 改调助理；前端多选与要求输入 |
| #14411 | 对话路径：技能按需激活 + `sdoc_transcript` 工具 |

## 待确认

1. `AssistantCommand` 增 `attachments`，框架只认 url / data URL，平台文件由调用方解析。
2. 助理模型不支持图片时自动改选系统默认视觉模型（而不是失败）。
3. 技能 Markdown 同步沿用提示词的同步开关；同版本号内容不同即启动失败。
4. 现有 v12 内置技能本期不迁移到 Markdown。

## 实现修订（12-15）

实现时发现两处与现状描述不符，按「优先已有模式」调整：

- 图片附件：框架已有 `InvocationProfile.userAttachments` 链路（随命令持久化，组装进首条用户消息，经 `AgentScopeMessageMapper` 发给模型），对话前端在用。因此不改 `AssistantCommand`，改为新增 `InputAttachment` 做校验与转换（`InputAttachment.toAgentAttachments`），调用方经 `InvocationProfile.coordinator(skillKey, DISABLED, attachments, intent)` 传入。视觉改选在 `AssistantApplicationService.resolveExecutionModel`，显式指定模型时不改选。
- 技能 Markdown：`SkillMarkdownSourceParser` / `SkillMarkdownSourceSynchronizer` 已存在，41 个内置技能早已迁为 Markdown（`aaf-framework` 的 `aaf/skills/`）。改为扩展现有同步器：增 `model` 行、版本号放开为正整数、表非空时逐文件增量同步。可见性用 `INTERNAL`（库约束无 `SYSTEM`）。
- 讲稿任务的附件用短时签名 URL，不用 data URL（data URL 会随调用画像整体落库）；走直答路径（`DECOMPOSE_NONE`），任务板协调者节点会清空附件。
