---
level: Practice
layer: Model
purpose: 演示的讲稿、配音与数字人口型视频的后端异步流水线：按页按句分段生成、按输入哈希复用、字级时间对齐、改稿后只重做受影响部分
status: draft
version: 0.1.0
date: 2026-12-14
author: AaronZZH & Kiro
---

# AAF-144 讲稿、配音与数字人：分段生成的异步流水线

方案要点已于 12-14 经人类确认（通用任务表、另立本故事、数字人先只接阿里云）；细节随开发补齐后并入 [在线演示](../../../design/sdoc/presentation.md) 与 [S4 导入课件](../../../design/sdoc/scenario/courseware-import.md)。依赖 [AAF-143](../AAF-143/design.md) 的通用任务 `sdoc_job`。

## 流水线

```text
导入（AAF-143） → 起草讲稿 TRANSCRIPT → 配音 NARRATION → 数字人口型视频 AVATAR → 调整（时长、停顿、语速、动作）
```

- 每一步是一个 `sdoc_job`，结果保存为文档新版本（来源 `EDIT` 以外的专门来源待定），可单独对某页或某句重做。
- 导入时可勾选「自动起草讲稿 → 配音 → 生成数字人」，前一步成功后自动提交下一步；数字人一步按时长计费，自动串联前提示预计时长与积分。
- 每步只处理「过期」的部分：输入哈希变了、或用户要求重做；手动改过的讲稿标记为手动，不被自动覆盖。

## 起草讲稿 TRANSCRIPT

- 按页生成，几页一批（默认 5 页）：每页只送本页提取的文字，另附简短上下文（标题、章节大纲、上一页讲稿摘要），不送整份文档。
- 每页记输入哈希（页文字 + 提示词版本 + 模型）；哈希未变的页跳过。
- 模型：默认用系统默认对话模型，可在配置中为讲稿单独指定（假设，开发时按现有模型配置方式落地）。
- 输出写入每页配音单元的 `transcript`，`timing` 置为 `estimated`，旧音频与数字人视频标记过期。

## 配音 NARRATION

- 讲稿分句，逐句合成；缓存键 = 句子文本 + 音色 + 语速 + 模型的哈希，命中即复用已存的句子音频（平台文件），改一句只合成这一句。
- 后端拼接整页音频（平台文件），句子时间点由拼接结果得出；句间停顿以静音插入，不调用合成。
- 字级时间：CosyVoice 流式合成开启 `word_timestamp_enabled` 时每句返回 `sentence.words`（字或词的位置与起止毫秒，[文档](https://help.aliyun.com/en/model-studio/cosyvoice-tts-http-api)）；复刻音色支持，系统音色以音色列表为准。写入 `cues[].words: [{ text, beginIndex, endIndex, startMs, endMs }]`；音色不返回时只有句级时间。Java SDK 的取法开发时核实。
- 用途：字幕逐字高亮；定时动作可锚到字；重配音后锚定的动作随新时间移动。
- 取代前端 `presentation/narrate.ts`（删除，禁兼容层）。

## 数字人口型视频 AVATAR

- 输入：数字人形象图（数字人 `appearance`，不信任调用方地址）+ 本页整页音频；输出口型同步的视频（平台文件），挂在本页数字人单元上；时长等于音频时长，句级与字级时间直接沿用。
- 按页生成；超过供应商单段上限时按句子边界切段生成再拼接（现有 `DigitalHumanVideoGenerationAdapter` 记阿里云单段 15 秒，接入时核实）。
- 缓存键 = 音频哈希 + 形象图 + 模型；改稿或重配音后只把受影响的页标为过期，过期页播放时回退为静态头像，用户确认后才重新生成，不自动扣费。
- 计费走统一 AI 积分结算：`ai_model` 登记 `qwen:wan2.2-s2v`（480P 按秒 0.5 元，quota_type=2），每段 `settleIdempotently`（幂等键含任务 uid、执行次数、页与段）；原固定公式 `DigitalHumanCreditService` 已删除（12-20）；供应商先只接阿里云，模型（图 + 音频驱动视频）与价格接入前调研核实。现有 adapter 的阿里云调用仍为占位，本故事补齐。
- 播放器的数字人节点按画板时钟播放视频；录制（AAF-139）叠加同一视频。

## 导出讲解视频 EXPORT

12-20 经人类确认（选方案 B，新增 `sdoc_render_cache`）。目标是让导出端直接服务后续的剪辑插件（AAF-145）：演示、课程、AIGC 视频初剪共用一套渲染与缓存，只是「把文档展开成合成描述」这一步按类型不同。

```text
文档 ──展开（按类型）──▶ Composition ──CompositionRenderer──▶ 成片 MP4
        演示：ExportRunner           逐段：算缓存键 → 命中下载 / 未命中 ffmpeg 合成并入缓存
        课程、视频初剪：以后各加一个   整片：画面 concat 流复制 + 音轨按段帧数整片编码一次 AAC
```

- **合成描述 `Composition`**：输出尺寸 + 有序片段列表；每段是一份画面描述（背景、数字人方框与各段、字幕文件、帧数）与本段配音（没有时静音）。画面与音频分开：画面逐段缓存，音频整片一次编码，避免逐段 AAC 累积偏移。
- **缓存键**：编码参数版本 + 输出尺寸 + 帧数 + 数字人方框 + 每个输入文件的 SHA-256（背景 PNG、ASS、数字人段视频）+ 各段起止与 `offsetMs`。只看内容，不看文档与页号；同一页出现在课程里也能命中。配音不进键。
- **索引表 `sdoc_render_cache`**：`(owner_id, hash)` 唯一 → `file_id`；按所有者隔离，片段文件经 `FileStoragePort.retain` 登记引用（`refType = sdoc_render_cache`）。命中但文件已读不到时删掉这条记录、按未命中重做。
- **命中时**：不跑 ffmpeg，下载缓存片段；数字人段与背景仍要读取以算哈希（片段小，换取键只依赖内容）。
- **报告**：结果记 `cache: {hit, miss}`，便于确认改一页只重合成一页。
- 编码参数（帧率、编码器、CRF、像素格式）或滤镜图变化时，升 `CompositionRenderer.ENCODING_VERSION`，旧缓存自然失效。
- 回收：本期不做定时清理；以后按 `create_time` 与引用统一回收。

## 调整

| 调整 | 是否重新合成 |
|---|---|
| 句间停顿、页尾停留、整页时长下限 | 否，只改时间数据 |
| 语速（0.5～2.0）、音色、改字 | 只重合成受影响的句子；对应页的数字人视频过期 |
| 定时动作位置 | 否；锚到句或字的动作随时间点自动移动 |

## 数据

生成步骤不新增表：句子音频与数字人视频是平台文件，复用所需的哈希记在配音单元的 `data` 里（同一文档内复用，跨文档不复用）；导出的片段缓存例外，见上节 `sdoc_render_cache`。配音单元（`semantic: "narration"`）的 `data`：

```jsonc
{
  "transcript": "讲稿全文",
  "transcriptMeta": { "source": "ai", "inputHash": "…", "promptVersion": "1" },  // source: ai / manual；用户手改后为 manual
  "cues": [
    {
      "id": "…", "text": "第一句。", "startMs": 0, "endMs": 1830,
      "words": [{ "text": "第", "beginIndex": 0, "endIndex": 1, "startMs": 0, "endMs": 120 }],  // 相对整页；音色不支持时省略
      "audio": { "fileId": 123, "hash": "…", "durationMs": 1830 },                            // 句子音频，hash = 文本 + 音色 + 语速 + 模型
      "pauseMs": 300                                                                         // 本句之后的停顿
    }
  ],
  "timing": "audio",                                                                         // estimated / audio
  "audio": { "source": "sys.file", "id": "456", "hint": { "mediaType": "audio" } },          // 整页音频（拼接结果）
  "audioHash": "…",                                                                          // 整页音频的哈希
  "voice": { "voice": "longxiaochun", "rate": 1.0, "model": "cosyvoice-v3-flash" },
  "avatar": {
    "digitalHumanId": 7,
    "audioHash": "…",                                                                        // 生成时依据的整页音频
    "stale": false,                                                                          // 配音变了即为 true
    "segments": [{ "video": { "source": "sys.file", "id": "789", "hint": { "mediaType": "video" } }, "startMs": 0, "endMs": 18200, "offsetMs": 180 }]  // 超 20 秒按句边界切段，不拼接；offsetMs 见 AvatarSync
  }
}
```

- 页的配音单元是页 `section` 单元的子单元；页序以分页视图 `layouts.paged.pages` 为准。
- 数字人：阿里云 `wan2.2-s2v`（先 `wan2.2-s2v-detect` 检测形象图，再异步生成、轮询），音频 < 20 秒、< 15 MB，图片与音频须公网地址（平台文件取临时预签名地址），结果地址 24 小时有效需立即转存，按秒计费（[文档](https://help.aliyun.com/en/model-studio/wan-s2v-overview)）。
- TTS：DashScope Java SDK 2.22.9 的 `SpeechSynthesisParam.enableWordTimestamp(true)`，回调 `SpeechSynthesisResult.getTimestamp()` 给出句与字的起止毫秒。

## 待细化

- 讲稿、配音、数字人各自的版本来源值与提示词模板。
- 句子音频缓存的存放与回收（平台文件 + 哈希索引）。
- 数字人供应商模型选型与单段上限、并发与费用上限。
