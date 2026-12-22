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

## 联调修复：媒体上传与 TTS 计费

✅ 12-15 — 协调者

- 默认白名单补 audio/wav，配音可存
- TTS 种子补 output_price_per_k=0，结算不再报缺价
- FileStoragePort 增带 UploadLimits 的上传重载
- 导出视频限 500 MB、数字人段限 100 MB，用户上传仍 10 MB

> **注意**：按开发阶段例外未编译、未运行。

## #14409 技能 Markdown 同步与课件讲稿技能

✅ 12-15 — developer-service

- 扩展既有技能同步器，未另起新类
- 表非空按 prompt 开关增量同步
- 同版本内容不同即启动失败
- 解析器增 model 行，version 可递增
- 新增课件讲稿技能，需 vision

> **注意**：按开发阶段例外未编译、未运行。

## #14408 助理调用支持图片附件

✅ 12-15 — developer-service

- 复用 InvocationProfile 附件，不改命令
- 新增 InputAttachment 校验类型数量大小
- 只认 http(s) 与 base64 data URL
- 无视觉能力即按 VISION 路由改选
- 无视觉模型明确报错，附件不进记忆

> **注意**：按开发阶段例外未编译、未运行。

## #14410 讲稿多选与要求输入（前端）

✅ 12-15 — developer-webui

- 媒体请求增 instruction，GraphQL 透传
- 讲稿入口改弹层：勾选页加要求
- 单页手动讲稿 force，多页提示跳过
- 讲稿任务带当前数字人 ID
- 导入对话框已传数字人，未改

> **注意**：按开发阶段例外未编译、未运行。

## #14410 讲稿改调助理（后端）

✅ 12-15 — 协调者

- 每批 3 页带页面图调助理，固定讲稿技能
- 助理：数字人关联助理，否则本人默认
- 页面图并入哈希，删直调模型与旧提示词
- SlideImages 抽出供导出与讲稿共用
- 讲稿技能系统级按需绑定；增 instruction

> **注意**：按开发阶段例外未编译、未运行。数字人关联助理须为任务所有者维护，否则用本人默认助理。

## 数字人视频统一按秒计费

✅ 12-20 — 协调者

- ai_model 登记 wan2.2-s2v，0.5 元/秒
- 每段 settleIdempotently，写用量记录
- 幂等键含执行次数，重试单独计费
- 删固定公式 DigitalHumanCreditService
- 播放预挂载下一页 PDF 与配音

> **注意**：积分 = 元 × 100 × 倍率（当前倍率 2，即 100 积分/秒）。按开发阶段例外未编译。

## 外部素材白名单与步骤条任务状态

✅ 12-20 — 协调者

- 新增 SdocAssets：平台文件与白名单外链统一读取
- 数字人、导出、讲稿页面图支持 url/static 素材
- 白名单 aaf.sdoc.assets.trusted-hosts
- 步骤条下显示进度、失败原因与重试

> **注意**：外链仅 https、不跟随跳转、单个 ≤100 MB。按开发阶段例外未编译。

## 全局任务岛

✅ 12-20 — 协调者

- 移植 kokonutui 状态岛（MIT），改用 framer-motion
- JobIsland 挂驾驶舱，底栏上方居中
- 失败可重试，导出可打开视频，导入可打开文档
- 去掉时间线面板顶部任务行

> **注意**：数据只读任务列表缓存，不进 Zustand。
- ✅ 数字人段改存素材引用 video:{source,id}（替换 fileId），示例 sample-agent-education 写入 7 段 CDN 口型视频，revision 2（2026-12-20）
- ✅ 平台数字人「零」替换 admin 的讲解老师：org/owner 为空只读，关联默认助理模板；GET /api/digital-humans/platform，生成校验放行平台数字人，前端可用列表合并（2026-12-20）
- ✅ 数字人口型自动对齐：AvatarSync 互相关测视频偏移 offsetMs（供应商裁音频开头约 190ms），导出 tpad/trim 补偿、预览推迟播放、纠偏阈值 150ms；示例 7 段写入 190（2026-12-20）
- ✅ FileStoragePort 限额上传加显示名 filename：导出视频/字幕、数字人段按「演示标题…」命名（2026-12-20）
- ✅ 服务镜像改 eclipse-temurin:25-jre，装 ffmpeg、fonts-noto-cjk、fontconfig，headless（2026-12-20）
- ✅ FfmpegCli 移至 sdoc.media，消除 media↔export 循环依赖（export 单向依赖 media）（2026-12-20）
- ✅ media 增 SlidePageImages 接口，export.SlideImages 实现，TranscriptRunner 经接口取页面图：sdoc.media 不再依赖 export（2026-12-20）
- ✅ 单页提交数字人即强制重做（时间轴单页、编辑态重新生成），全部页仍跳过已生成；导出对话框按 versionNo 提示视频非最新（2026-12-20）
- ✅ 导出音画累积偏移修复：页片段只出画面（整帧截断），成片音轨按页帧数裁剪补齐后整片编码 AAC；原逐页 AAC 流复制拼接每页累积约 30ms，第 7 页音频落后 189ms（2026-12-20）
- ✅ 口型推迟量 = 实测偏移 − 10ms（AvatarSync.delayMs，补偿 16fps 画面保持与听感），样片对比定 180；示例 7 段改 180，revision 3（2026-12-20）
- ✅ #14413 导出片段缓存：拆出 Composition 与 CompositionRenderer，缓存键只看内容（编码版本、尺寸、帧数、输入文件 SHA-256），v700 增 sdoc_render_cache，片段 retain 登记引用，报告记命中数（2026-12-20）
- ✅ #14414 课程设定：CourseSettings 读写内容根 data.course；导入改传 course（替代 voice/rate/digitalHumanId），新建演示写入根单元；讲稿拼「课程设定」段落并入输入哈希，配音、数字人、讲稿助理按 任务输入 > 课程设定 取值；导入窗口加课程设定栏（2026-12-20）

- ✅ #14415 大纲 OUTLINE：新增任务种类 OUTLINE（v700 约束、GraphQL、前端标签）与技能 builtin-sdoc-outline；OutlineRunner 每 20 页一批带前批章节续写，校正缺页/未知页序/时长 5～600 后写内容根 data.outline（draft），输入哈希未变跳过；SdocMediaWriter 增 saveRoot；讲稿每页带章节、目标、要点与 targetSeconds 并入输入哈希（2026-12-20）
- ✅ #14416 讲稿自检与审核状态：技能 v3 输出 risks（四类，去重、截断 40 字）存 transcriptMeta.risks，AI 重写的页 review 回到 pending；OVERTIME 读时推算不存储（字数 × 250ms ÷ 语速 > 目标 × 1.3，目标 大纲 > 课程设定 > 40）；讲稿哈希 = trim 后 UTF-8 的完整 SHA-256，后端 NarrationText/ReviewState 与前端 presentation/review.ts 同规则同测试向量（2026-12-20）
- ✅ #14417 审核门控：ReviewState.gate 设了 course 只留 review 通过的页，force 不绕过；配音、数字人经 SdocMediaWriter.reviewedPages 取页，报告加 unreviewed[{page,label}]，全未通过时说明「所选页都未通过审核」；提交时指定页全未通过即拒绝；时间线单页、编辑态重新生成前用 blockedByReview 提示「先在审核台通过本页」；任务列表显示「未审核：第 N 页」（2026-12-20）
- ✅ #14418 审核台：编辑会话 editing/editing-session-store（页签、选中页、筛选，Zustand 只存界面状态）；监控区分「审核」「任务」页签，审核页签为工具栏 + 页卡条（roving tabindex、←/→/Home/End/Enter/A/Esc）；属性区选中页显示本页审核（讲稿、风险、通过/撤销、按要求重写、播放本页），否则课程设定与大纲编辑器；纯逻辑 review/review-rows（+测试）；讲稿保存抽为 presentation/use-save-transcript、课程设定字段抽为 CourseSettingsFields 与时间线面板、导入窗口共用；演示视图订阅选中页定位并执行 presentation.play-page（2026-12-20）
- ✅ #14419 一键生成课程：导入两种模式（逐步审核 [OUTLINE] / 一键生成 [OUTLINE, TRANSCRIPT] + autoApprove）；大纲自动确认、无风险不超时页 review.by=auto；estimateSdocCourse 预估（TTS 逐句同预检公式、数字人按段 ceil 秒）入工具栏与确认框；生成课程串联 [AVATAR, EXPORT]，串联被拒记 report.chainStopped；重试保留 next 照常续串（2026-12-20）

- ✅ #14417 修订 门控只用于生成课程：任务输入 reviewedOnly（GraphQL、SdocMediaInput、串联传给 AVATAR）开启 ReviewState.gate，与 course 无关，导出不门控；单页与时间线「全部页」手动操作不拦，删前端 blockedByReview/reviewGated；审核台对所有演示开放；追加 course.avatarEnabled（默认关）决定串联数字人、导出叠加、预估计数字人与界面显示，示例 sample-agent-education 开启（revision 4）（2026-12-20）
