---
level: Practice
layer: Model
purpose: AAF-144 讲稿、配音与数字人口型视频的技术任务与状态
status: draft
version: 0.1.0
date: 2026-12-14
author: AaronZZH & Kiro
related:
  - design.md
  - ../AAF-143/design.md
---

# AAF-144 讲稿、配音与数字人任务

## 任务约束

- 设计以 [design.md](design.md)（含「数据」一节）为准；方案要点已于 12-14 经人类确认。
- 开发阶段例外：不编译、不测试、不 lint；必要时才加单测；不新增表与 SQL；不新增依赖。
- 三个任务都是 `sdoc_job` 的执行器（`SdocJobRunner`），对演示（`t-presentation`）文档的配音单元生效；结果保存为新版本，以保存时的最新版本为基线，只改配音单元。

## 任务

### #14401 演示页内容修改的公共写入

- **优先级**：P0
- **状态**：✅ 已完成（未编译、未运行）——SdocMediaService + SdocMediaWriter，写入复用 SdocDocWriteService.mergeFromJob
- 执行器共用：锁文档、读最新快照、按页（或全部页）改配音单元 `data`、校验后写新版本（来源 `AI`），幂等键为任务 uid；页范围 `pages` 为空时表示全部页。提交接口 `submitSdocMedia(input)`：`kind`（TRANSCRIPT / NARRATION / AVATAR）、`target`、`pages`、`force`（忽略哈希强制重做）、种类参数、`idempotencyKey`；只允许本人的演示。

### #14402 起草讲稿 TRANSCRIPT

- **优先级**：P0
- **状态**：✅ 已完成（未编译、未运行）——TranscriptRunner；#14410 起改由助理生成（见 assistant-media-design.md）
- 按页分批（5 页一批）调用对话模型，只送本页文字 + 标题、章节大纲、上一页讲稿摘要；按 `inputHash` 跳过未变页；`source = manual` 的页除非 `force` 否则不覆盖；写入后句子时间按字数估算（`timing = estimated`）。

### #14403 配音 NARRATION

- **优先级**：P0
- **状态**：✅ 已完成（未编译、未运行）——NarrationRunner，SpeechService.synthesizeWithTimestamps 字级时间
- 分句后逐句合成（CosyVoice，开启字级时间戳），按句子 hash 复用已有句子音频；拼接整页 WAV（句间停顿插静音）存为平台文件；写 `cues`（含 `words`）、`audio`、`audioHash`、`timing = audio`；数字人按 `audioHash` 标过期。

### #14404 数字人口型视频 AVATAR

- **优先级**：P1
- **状态**：✅ 已完成（未编译、未运行）——AvatarRunner + WanS2vClient + DigitalHumanVideoApi；须云存储
- 接入 `wan2.2-s2v`（检测形象图 → 提交 → 轮询 → 转存平台文件）；超 20 秒按句边界切段；按 `audioHash` 跳过未变页；按秒计费沿用数字人积分规则；补齐 `DigitalHumanVideoGenerationAdapter` 的阿里云占位调用（共用同一客户端）。

### #14405 前端接入

- **优先级**：P0
- **状态**：✅ 已完成（未编译、未运行）——剪辑面板提交任务、字幕逐字高亮、数字人按段播放、删除 narrate.ts
- 剪辑插件（时间线面板）改为提交任务：「起草讲稿」「配音」「生成数字人」（本页 / 全部页），任务进度显示在导入窗口同一任务列表；字幕逐字高亮（有 `words` 时）；数字人节点按段播放视频，过期时显示静态头像与「重新生成」；删除前端 `presentation/narrate.ts`；zod 补 `transcriptMeta`、`cues[].words`、`cues[].audio`、`pauseMs`、`voice`、`audioHash`、`avatar`。

### #14406 导入后自动串联

- **优先级**：P1
- **状态**：✅ 已完成（未编译、未运行）——后端 SdocJobSuccessor + SdocMediaChain；前端导入窗口三个串联勾选，勾数字人须选数字人并提示按生成时长计费（不估算积分）
- 导入窗口可勾选「起草讲稿 → 配音 → 生成数字人」；前一步成功后后端提交下一步（任务 `input.next`）；数字人一步提交前显示预计时长与积分。

### #14407 导出讲解视频（ffmpeg）

- **优先级**：P0
- **状态**：✅ 已完成（未编译、未运行）——export 包：SdocExportService + ExportRunner + FfmpegCli；SdocJob 增 result 字段
- 通用任务新种类 `EXPORT`：每页 PDF 渲染图（PDFBox）+ 圆形数字人视频（按段）+ 字幕（由字级时间生成 ASS，可选烧录）+ 整页配音，ffmpeg 逐页合成后拼接为 MP4，存为平台文件；服务器需安装 ffmpeg（12-14 经人类同意）。

### #14408～#14411 讲稿改由助理生成

- **优先级**：P1
- **状态**：🚧 开发中（方案 12-15 人类审核通过）
- 见 [assistant-media-design.md](assistant-media-design.md)。

### #14412 课程设定、大纲先审与审核台

- **优先级**：P1
- **状态**：⏳ 待开发（随 #14408～#14410）
- 导入时一次填课程设定（受众、单页时长、风格、数字人、音色语速），作为讲稿技能参数；先生成大纲（章节、每页目标、知识点、建议时长）供确认；审核台每页一卡，AI 自检风险标记（疑似编造、页面不清、超时、术语未解释、衔接突兀），可「全部通过」，通过的页才进入配音与数字人；「生成课程」一键串联并只在扣费前与失败时停下。见 presentation.md「视频课程路线」。

### #14413 导出按页缓存

- **优先级**：P1
- **状态**：⏳ 待开发
- 每页合成片段按输入哈希缓存为平台文件，改一页只重合成该页再拼接。
