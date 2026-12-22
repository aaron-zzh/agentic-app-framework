# 开发记录：时间线编辑（AAF-145）

执行者：AI/developer-service、AI/developer-webui

## 实现文件

| 文件 | 说明 |
|------|------|
| `apps/webui/src/features/sdoc/sense-ui/core/timeline/{clock,model,snap,zoom,peaks,format}.ts`（+ 单测） | 共用时钟、轨道模型、吸附、缩放刻度、波形峰值、时间文字 |
| `apps/webui/src/features/sdoc/sense-ui/core/timeline/paged-timeline.ts`（+ 单测） | 页时长 = max(整页音频, 末句结束 + 末句 pauseMs)；`pageTitleOf` 移入 |
| `apps/webui/src/features/sdoc/sense-ui/widgets/timeline/*` | 时间线组件：工具栏、时间尺与选区、播放头、轨道、片段与手柄、波形、拖动与键盘 |
| `apps/webui/src/features/sdoc/presentation/timeline-adapter.ts`（+ 单测） | 演示 → 轨道；时间修改 → 内容层 / 视图层；属性区取值 |
| `apps/webui/src/features/sdoc/editing/*` | 剪辑页签、浏览播放视图、工具栏操作、更新配音确认框、属性区时长 / 制作 / 本句面板、写入与撤销、任务提交、波形解码 |
| `apps/service/.../module/sdoc/media/InsightRunner.java`（+ 单测）、`builtin-sdoc-page-insight.md` | AI 解读本页（#14506）：逐页调助理，写页 section 注释子单元 |
| `apps/service/.../module/sdoc/media/{SdocMediaWriter,PresentationPages,SdocMediaService}.java` | 子单元插入或替换；页文字跳过注释；INSIGHT 提交校验 |
| `apps/webui/src/features/sdoc/insight/*`（+ 单测） | AI 解读块（浏览 / 编辑属性区共用）、解读查找与改写删除、任务状态、只读展示 |
| 删除 `presentation/TimelinePanel.tsx`、`sense-ui/paged/use-realtime-clock.ts`、`DigitalHumanSelect` 组件 | 能力迁入剪辑页签与属性区；默认数字人 hook 移至 `use-digital-human-choice.ts` |

## 实现决策

- ✅ #14504 后端：页尾停顿计入导出页时长（末句 pauseMs，默认 500 ms，不入 WAV），audioStale 配音写入时清除、数字人跳过、导出提示，预估加 reviewedOnly 参数且待更新页按复用重新拼接计价（12-20）
- ✅ #14502 时间模型与共享时钟 — TimelineClock 外部存储式，按画板 id 登记编辑会话（12-20）
- ✅ #14503 时间线组件与剪辑页签 — 浏览为播放视图，编辑为时间线，真实波形（12-20）
- ✅ #14504 前端适配器与属性区 — 只写时间，句间停顿置 audioStale，确认后才更新配音（12-20）
- ✅ #14505 删除 TimelinePanel — 能力迁入剪辑页签与属性区，无兼容层（12-20）
- ✅ 12-20 修订 — 进编辑重置外壳、退出恢复；浏览只看预览；多页预览移入监控区（12-20）
- ✅ 12-20 修订（二）— 多页预览回画板底部浮层，监控区浏览只留任务，删 CutPlaybackView（12-20，人类选 A）
- ✅ #14506 AI 解读本页（后端）— 按需 INSIGHT 任务，结果存页 section 注释子单元（方案 A），人工改过不覆盖；前端界面待做（12-20）
- ✅ #14506 AI 解读本页（前端）— 属性区解读块浏览只读、编辑可改删，大纲视图附录显示，要点术语逐项容错（12-20）
- ✅ 12-20 修订（三）— 预览嵌入/浮层与关闭、浏览协作页签、点句出本句面板、剪辑右栏 260、解读默认收起、生成视频改名去大纲门槛、口型同步收紧（12-20）

## 注意事项

- ✅ 整页音频哈希不计末句停顿（页尾停顿不进 WAV）：只调页尾停顿不触发重新配音与数字人过期（12-20，人类选 A）
- 前端未编译、未运行测试（开发阶段例外）
- 无讲稿页的固定时长写视图层，走 saveDocSource（版本来源 SOURCE）
- 后端内置模块 `presentation-timeline.md` 与前端 `module-defs.ts`、示例 `data/presentation.ts` 仍描述旧时间线面板，待协调者同步

> **沉淀**：画板 id 经 `workspace/board-context.ts` 提供给视图；时钟句柄进 Zustand，时间值不进
