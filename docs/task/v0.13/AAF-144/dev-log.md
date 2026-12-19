---
level: Practice
layer: Model
purpose: AAF-144 讲稿、配音与数字人口型视频后端流水线的开发记录
status: draft
version: 0.1.0
date: 2026-12-14
author: AaronZZH & Kiro
---

# AAF-144 开发记录

## #14401 演示页内容修改的公共写入

✅ 12-14 — developer-service

- submitSdocMedia 接口与 SdocMediaService 校验
- SdocMediaWriter：锁内最新快照只改配音单元
- 写入复用 mergeLatest，来源 AI，键 media:{uid}
- PresentationPages 按分页视图读页与配音

> **注意**：按开发阶段例外未编译、未运行。

## #14402 起草讲稿 TRANSCRIPT

✅ 12-14 — developer-service

- TranscriptRunner：5 页一批调默认对话模型
- inputHash 跳过未变页，manual 页不覆盖
- 分句估算移植前端，附单测
- 文本变的 cue 去旧音频，整页音频作废

> **注意**：按开发阶段例外未编译、未运行。

## #14403 配音 NARRATION

✅ 12-14 — developer-service

- SpeechService 增字级时间合成
- NarrationRunner：句 hash 复用句子 WAV
- 句间静音拼整页 WAV，words 偏移到整页
- audioHash 变则数字人标过期
- WavAudio 拼接与截取附单测

> **注意**：按开发阶段例外未编译、未运行。

## #14404 数字人口型视频 AVATAR

✅ 12-14 — developer-service

- WanS2vClient：检测、异步提交、轮询
- AvatarRunner：超 19 秒按句切段，附单测
- 新增 DigitalHumanVideoApi 取形象图与扣费
- 已完成段记入结果，重试不重复扣费
- 视频执行器阿里云占位改为真实调用

> **注意**：按开发阶段例外未编译、未运行。

> **问题**：本地存储只能得到 data URL，供应商无法下载 → 数字人一步须云存储，否则给出可读失败原因。

## #14406 导入后自动串联（后端）

✅ 12-14 — developer-service

- SdocJobSuccessor 接口，成功后以所有者身份提交
- SdocMediaChain：next 去首项传递，键 {原键}:{种类}
- 导入输入支持 next、voice、rate、digitalHumanId
- 串联失败只记日志，不影响原任务

> **注意**：按开发阶段例外未编译、未运行；前端勾选与预计积分提示属 #14405。

## #14405 前端接入 / #14406 导入后串联（前端）

✅ 12-14 — developer-webui

- zod 补字级时间、句音频、数字人等字段
- 剪辑面板改提交任务，删 narrate.ts
- 字幕按 words 逐字高亮，缺省仍均分
- 数字人按段播放视频，过期可重新生成
- 导入窗口可勾串联，任务列表显种类

> **注意**：按开发阶段例外未编译、未运行。

## #14407 导出视频（前端）

✅ 12-14 — developer-webui

- 新增 submitExport 与 useSubmitSdocExport
- 录制窗口改导出：分辨率、字幕、数字人
- 窗口内显示进度、预览、下载与重试
- 任务列表加导出，打开即开视频
- 「录制」文案改「导出视频」，revision+1

> **注意**：按开发阶段例外未编译、未运行；SdocJob 暂无 result 字段，结果从 report 解析。
## #14407 导出视频（后端）

✅ 12-14 — developer-service

- 新增 EXPORT 种类与 submitSdocExport
- 逐页静图+配音+圆形数字人+ASS 合成
- concat 拼 MP4，存平台文件，可出 SRT
- SdocJob 增 result 字段供前端取结果
- 素材限任务或文档所有者上传的文件

> **注意**：按开发阶段例外未编译、未运行；需服务器 ffmpeg（含 libx264、libass）与中文字体。
