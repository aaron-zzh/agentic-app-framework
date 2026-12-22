# 开发记录：通用视频视图（AAF-148）

执行者：AI/developer-service、AI/developer-webui

## 实现文件

| 文件 | 说明 |
|------|------|
| `apps/service/.../module/sdoc/export/ExportRunner.java`（+ 单测） | 导出结果补 `pages: [{index, startMs}]`，整帧时间轴 `Timeline` |
| `apps/service/.../module/sdoc/job/SdocJobStore.java` | 本人对某文档成功的导出；批量判断哪些文档有成片 |
| `apps/service/.../module/sdoc/video/{DocVideos,SdocVideoService,SdocVideoGraphQlController}.java`（+ 单测）、`graphql/sdoc.graphqls` | `sdocDocVideos`、`sdocDocSeries` 查询 |
| `apps/service/.../resources/sdoc/builtin/views/video.md`、`types/{presentation,document}.md`（revision 2） | 视图定义 v-video；演示、文档类型 views 加 `video` |
| `apps/webui/src/features/sdoc/data/{presentation,types}.ts` | 前端视图定义文档与类型 views 对齐 |
| `apps/webui/src/features/sdoc/runtime/{resolvers,graphql-doc-resolver,RenderEngine}.ts(x)`、`data/queries.ts` | 两个查询的类型、解析与 hook；`viewsOf` 加类型级视图 |
| `apps/webui/src/features/sdoc/video/*`（`playlist.ts` + 单测） | 播放列表、章节刻度、专栏、刷视频、本地偏好 |
| `apps/webui/src/features/sdoc/views/VideoView.tsx`、`workspace/{board-open-intent.ts,BoardFrame,BoardMenu}.tsx` | 视频视图；同画板打开并指定视图；视频设置菜单 |

## 实现决策

- ✅ #14801 后端查询与导出页起点 — 成片在前内容视频在后，只列本人成片；容器课程 → 文件夹 → 空间 → 第一个（12-20，未编译、未运行）
- ✅ #14802 视图定义 — v-video 自动投影无布局；类型级视图（12-20，未编译、未运行）
- ✅ #14803 视频视图（专栏模式） — 连播跳过旧成片；同画板续播下一篇（12-20，未编译、未运行）
- ✅ #14804 刷视频模式与占位 — 逐份加载后续文档；下一条预加载（12-20，未编译、未运行）
- 决策：`video` 为类型级视图，类型 views 声明即对该类型全部文档可选（`viewsOf`），不改各文档 views
- ✅ #14803 / #14804 返工 — 按人类 12-20 决定合并专栏与刷视频为统一视频视图：舞台（`VideoStage`，手势切换）+ 底部视频列表（`VideoRail`，复用多页预览的浮层 / 嵌入偏好、`useRailOverlay`、`RailModeToggle`、`CarouselCards` 并加分组）；删除 `ModeSwitch`、`SeriesSidebar`、`VideoColumn`、`VideoFeed` 与模式设置；新增「显示分页位置」偏好；`useRailOverlay` 从 `paged-player` 抽到 `sense-ui/paged/rail-overlay.ts`（12-20，未编译、未运行，仅过 tsc 类型检查）
- 决策：续播经画板打开意图（不持久化）指定视图与起始视频，画板换文档即作废
- ✅ #14803 视图调整（12-20） — 分页位置条改排在视频正下方（同宽、不盖原生控制条）；新增视频顶部浮层（左标题、右图标组：分页位置 / 连播 / 倍速 / 打开列表，静止 3 秒淡出）；抽出通用 `useIdleReveal`（`idle-reveal.ts`），`useRailOverlay` 改用它（仅过 tsc 类型检查）
- ✅ #14803 分页位置分段（12-20） — 分页位置条由刻度改为每页一块（交替色调、当前页描边、标签为大纲标题或页码，点块跳页）；播放器下方与视频列表头部共用 `PageSegments`，纯逻辑 `pageSegments` / `outlineTitles`（含测试）；大纲只用于焦点文档最新成片；移除 `chapterTicks`；条高 28→32（仅过 tsc 类型检查）

- ✅ #14803 分页位置条调整（12-20） — 视频列表头部不再显示分页位置条（删 VideoRail 的 durationMs/titles/currentPage/onSeekPage 与 VideoStage 的 seekPage/currentPage/onPageChange）；播放器下方条不再给当前页变色，改为随播放进度从左填充的半透明高亮层（ref + timeupdate/rAF 改 scaleX）；开关只控制该条（仅过 tsc 类型检查）
## 注意事项

- AAF-148 之前的导出结果没有 `pages`，查询返回空列表。
- 类型级视图依赖后端 type.views 读到类型文档 revision 2；导入新建文档的 VIEWS（PresentationImportHandler）、应用 apps/presentation.md 的 views 未加 video，由后端跟进。
- 系列中没有 current 项时视为不在系列中，播完即「已看完」。
