---
level: Practice
layer: Model
purpose: Sense-UI 技术方案——前端包 @aaf/sense-ui 的结构与子路径、文档模型与指令引擎、组件与视图注册、时间线、画板宿主组件与宿主注入、迁入代码、webui 职责与路由、后端 sdoc.ui
status: draft
version: 0.14.0
date: 2026-12-14
author: AI/architect
changelog:
  - 2026-12-14 | v0.14.0 新增「服务端组件与流式加载」：模型上的有利条件、当前不用的原因与接入步骤
  - 2026-12-14 | v0.13.0 文档地址统一为 /sdoc/{短码}（数字座舱工作区，焦点画板打开该文档），取消 /d/[code] 与 /sdoc/[docId]
  - 2026-12-14 | v0.12.1 数据绑定补分区：/content、/state、/source，组件树存视图层 layouts
  - 2026-12-14 | v0.12.0 组件分层与存放补「与 A2UI 对齐」：组件属性以 zod 为源头生成 JSON Schema（draft 2020-12），数据绑定用 @path，可导出为 A2UI catalog
  - 2026-12-14 | v0.11.0 包目录补 src/widgets/（语义组件的 React 实现）；新增「组件分层与存放」：容器、原子、复合三层，通用的进包，座舱专用的复合留在 webui；组件定义文档增 tier、family
  - 2026-12-14 | v0.10.2 组件与视图注册补「渲染器外观参考」：以 tmp/kokonutui 为基础参考，自己实现；动画库统一为 motion
  - 2026-12-12 | v0.10.1 DocMeta 增 apps；指令补 app.attach / app.detach 宏
  - 2026-12-12 | v0.10.0 撤销剪辑视图类型与 track / clip 指令及 timeline 子路径；分页视图补 tracks（视图级轨道）与页内节点 media 参数；layer.add 支持视图级；插件指令为宏
  - 2026-12-12 | v0.9.0 新增剪辑视图类型草案（ClipView、Track、Clip）与 track.* / clip.* 指令；子路径补 @aaf/sense-ui/timeline（按需加载）
  - 2026-12-12 | v0.8.3 组件与视图注册补「按需加载」：渲染器与插件按文档用到的种类动态导入、预加载与降级
  - 2026-12-12 | v0.8.2 视角补 aggregate 与 degree；视图种类补 voice（语音）
  - 2026-12-12 | v0.8.1 ID 规则：页、图层、页内节点、锚点、关系也统一为 UUIDv7；webui 增加短码入口 /d/[code]
  - 2026-12-12 | v0.8.0 ID 统一为 UUIDv7（单元、视图对应节点行）；DocKind 为引擎注册表内置种类；指令补 unit.setSpacetime 与 relation.update
  - 2026-12-12 | v0.7.1 视图种类补 sequence（串联）；contains 数量不限
  - 2026-12-12 | v0.7.0 类型草案补时空：Spacetime（内容单元与文档）、SpaceFrame（空间坐标系）、Placement（placed_in 关系 props）；Relation 增 props；视图种类补 ar、xr-scene、timeline
  - 2026-12-12 | v0.6.0 类型草案对齐领域模型 v2.0.0：DocKind 八种；SemanticType、ViewKind 改为开放注册并分族 / 分类；ContentUnit 增 type 与 fields；视图增 lens（视角）与 ProjectedView；DocRef 增 rel（contains 为组合）；指令补 unit.setFields、unit.setType，view.update 可改 lens
  - 2026-12-12 | v0.5.0 新增「智能文档页的对话」：智能文档页对话自建、不用 assistant-ui，平台其他对话不变；webui 增 proposal/、chatter/，chat/ 改为自建对话；示例文档移出包，改由后端提供；queries 改为 GraphQL（graphqlApi + TanStack Query），目录接口改为 senseCatalog 查询
  - 2026-12-12 | v0.4.0 去掉分期内容（分期表、分期列、正文中的第一期 / 后续标注），分期以 PRD、需求与任务文档为准；未知视图与组件的降级说明移到类型草案之后
  - 2026-12-12 | v0.3.0 包改为源码导出（exports 指向 src、webui transpilePackages、不产出 dist），补取舍与验证退路；新增「包与 webui 的分工」；webui 增我的文档列表路由与 list/；内置示例文档以包内 fixtures 为唯一来源；待登记补包导出方式；「文档模型与指令引擎」注明为文档引擎的前端实现
  - 2026-12-09 | v0.2.1 工作台改名智能文档：workbench.ui → sdoc.ui，features/workbench → features/sdoc，路由 /sdoc/[docId]，接口 /api/sdoc/**、/api/public/sdoc/**；「命名」表改为链接领域模型；宿主「生成式工作区」改称「智能文档页」
  - 2026-12-06 | v0.2.0 按第一期范围修订：新增分期；组件描述删除 PPTX 导出回退，改为逐帧就绪声明；「渲染页握手」扩写为逐帧渲染协议（FrameClock、就绪占用、确定性规则、RenderManifest）；三维、视口、对话卡片、公开页、界面生成标为后续
  - 2026-12-06 | v0.1.0 由占位补全：合并原 board-design.md、board-package.md 中仍有效的前端内容，包改为 packages/sense-ui（@aaf/sense-ui）；补后端 workbench.ui 与 module.ui 去留
related:
  - sense-ui.md
  - document-engine.md
  - document-tech.md
  - sense-ui-origin.md
  - interaction.md
scope:
  includes:
    - 包结构、子路径、peer 依赖、单包取舍
    - 文档模型 TypeScript 类型、指令集、执行与逆指令、时间线编译
    - SenseWidget 与视图种类注册接口
    - DocSurface 与 SenseUiKit、解析器注入
    - 迁入包内的现有代码、webui 职责、路由、逐帧渲染协议、测试放置
    - 后端 sdoc.ui 与现有 module.ui 的去留
  excludes:
    - 概念定义与命名（见 document-engine.md 领域模型）、组件与视图的功能设计（见 sense-ui.md）
    - 后端存储、接口、导出（见 document-tech.md）
gains:
  - 能判断一段前端代码放 @aaf/sense-ui 的哪个子路径，还是放 webui
  - 能按类型草案写出合法文档与指令批，并说明逆指令如何得到
  - 能为 webui 实现 SenseUiKit、AssetResolver、DocResolver 并挂载 DocSurface
---

# Sense-UI 技术方案

功能设计见 [Sense-UI](sense-ui.md) 与 [文档引擎](document-engine.md)。后端存储与接口见 [文档引擎技术方案](document-tech.md)。

## 命名

概念与代码名（`Doc`、`DocView`、`DocCommand`、`SenseWidget`、`DocSurface` 等）见 [领域模型 · 概念](domain-model.md#概念) 与 [命名](domain-model.md#命名)。本包另用：`CommandBatch`（指令批）、`SenseCatalog`（组件 / 视图 / 动效 / 模板目录）、`SenseUiKit`（宿主基础控件）。代码不用 board / canvas。

## 包结构

`packages/sense-ui`（`@aaf/sense-ui`），目录与 Nx 配置参照 `packages/knowledge-visualization`，但以源码导出、不产出 `dist/`（见 [源码导出](#源码导出)）。React 与 Three.js 为 peer dependency，业务 API 与服务端状态留在消费端。

```text
packages/sense-ui/
├─ package.json        name=@aaf/sense-ui；exports：./core ./react ./space3d ./editor ./motion，均指向 src
├─ project.json        lint / test / typecheck（build 只做类型检查）
├─ src/
│  ├─ core/            无 React
│  │  ├─ model/        Doc 类型、zod schema、迁移、JSON Schema 生成
│  │  ├─ semantics/    SemanticRegistry、ComponentSemantics（自 webui agui 迁入）
│  │  ├─ content/      内容层查询：子树、绑定反查、未放置内容
│  │  ├─ views/        视图种类描述与投影函数（纯函数）
│  │  ├─ widgets/      SenseWidget 描述、默认映射
│  │  ├─ commands/     DocCommand、applyCommand、逆指令、diffDoc
│  │  ├─ templates/    template.apply 展开
│  │  └─ timeline/     compileView、stateAt
│  ├─ widgets/         通用语义组件（容器、原子、通用的复合）的 React 实现，一个组件一个文件，文件名小写（如 container.tsx）；第一个是 sense.container；层级记在组件定义的 tier 字段，不按层分子文件夹
│  ├─ react/           DocSurface、ViewHost、视图切换器、时钟、播放控制、解析器上下文、分页与大纲渲染器、内置组件渲染器
│  ├─ space3d/         ModelViewer（迁入）、三维视图渲染器、annotation、scene_control 词汇与 reduceSceneView
│  ├─ editor/          useDocEditor、内容面板、页面 / 图层面板、视口叠加层、时间线、属性表单、SenseUiKit 类型
│  └─ motion/          预设、sampleMotion、nodeStyleAt、framer 适配
├─ catalog/            widgets / views / motion-presets / doc / doc-command 的 v1 JSON 与 templates/*.doc.json
└─ fixtures/           指令、模板展开、投影、时间线金样
```

### 组件分层与存放

语义组件按实现粒度分三层，记在组件定义文档的 `tier`；与内容语义族（`family`）互相独立：

| 层（`tier`） | 含义 | 进 sense-ui 吗 |
|---|---|---|
| `container` 容器 | 摆放子组件，只管版式与行为，如 `sense.container`、`sense.hud`、`sense.card` | 进 |
| `atom` 原子 | 最小呈现单元，属性与动作都由文档绑定，如按钮、单选列表、数值 | 进 |
| `composite` 复合 | 自带交互状态机或自取数据的黑盒，文档只控制摆放与少量属性 | 通用的进（如分页文档、概念图、三维视图渲染器）；座舱专用的不进 |

座舱专用的复合组件（命令行、环形菜单、工作区、助理、助理协作画布、统计卡片）依赖外壳的命令总线、文档解析器与业务接口，留在 webui，通过应用结构与组件树按键引用。判定方法：不依赖座舱的 store、解析器与业务接口就能独立使用的才进包。

组件定义与 Google A2UI 的 catalog 对齐（详见 [数字座舱 · 定义文档标准](cockpit.md#定义文档标准)）：

- 组件属性以 zod 为源头，经 `z.toJSONSchema` 生成 JSON Schema（draft 2020-12），写进组件定义文档与 `catalog/`；同一份 zod 还给出组件实现的 props 类型。
- 组件树中的数据绑定写成属性值 `{ "@path": "/分区/…" }`（JSON Pointer），与 A2UI 一致；数据模型按 `/content`（文档内容层，经指令修改）、`/state`（交互状态）、`/source`（外部数据源）分区，组件树本身存在文档的视图层 `layouts`（见 [数字座舱 · 结构与数据分离](cockpit.md#结构与数据分离)）。
- 放置约束用 `allowedParents`、`allowedChildren`。
- 语义组件独有的 `tier`、`semantics`、`family`、`provides` 与视图种类作为扩展字段；导出 A2UI catalog 时放进 `metadata.extensions`，外部智能体可直接使用我们的组件。

`catalog/` 是唯一来源：后端校验用的目录 JSON 从这里复制，不在后端另写一份。内置示例文档由后端提供（见 [文档引擎技术方案 · sdoc.doc](document-tech.md#sdocdoc)），不放本包。

| 子路径 | 依赖 | 消费方 |
|---|---|---|
| `@aaf/sense-ui/core` | zod | webui、渲染页、目录生成脚本 |
| `@aaf/sense-ui/react` | + react | 所有宿主 |
| `@aaf/sense-ui/space3d` | + three、@react-three/fiber、@react-three/drei | 三维视图、3D 场景页、知识库资产预览 |
| `@aaf/sense-ui/editor` | + @dnd-kit | 智能文档页、项目工作台 |
| `@aaf/sense-ui/motion` | 可选 framer-motion | webui `components/animate` |

单包还是拆包：选单包 + 子路径。文档模型、指令、视图运行时同版本演进，一份测试配置；core 不依赖 React 由 lint 规则保证（见 [待登记](#待协调者登记)）。出现不使用 React 的第二个消费方（如 Node 渲染服务）时再把 core 拆成独立包，导入路径不变。

### 源码导出

现有 `packages/core`、`hooks`、`knowledge-visualization` 的 `exports` 指向 `tsc` 产出的 `dist/`，改包代码后要重新构建 webui 才能看到，热更新中断。`sense-ui` 开发中频繁同时改包与页面，因此改为源码导出：

- `package.json` 的每个子路径 `exports` 直接指向 `src`，如 `"./core": { "types": "./src/core/index.ts", "default": "./src/core/index.ts" }`。
- webui `next.config.ts` 加 `transpilePackages: ["@aaf/sense-ui"]`，由 Next 编译包源码；Vitest 直接测源码。
- Nx `build` 目标只做类型检查，不产出 `dist/`，不跑 publint。

| 维度 | 源码导出（选用） | dist 产物（现有包做法） |
|---|---|---|
| 开发 | 改包即热更新，无需 build 或 watch | 每次改动需构建，或并行 `tsc --watch` |
| 消费方 | 只能被带打包器的消费方使用（webui、渲染页） | 任意消费方 |
| 与现有包一致 | 否 | 是 |

包为 private，当前没有不经打包器的消费方，选源码导出。出现 Node 端消费方时再补 dist 产物，导入路径不变。现有三个包不随本次修改。

Turbopack 下源码导出与热更新须在建包时先验证；验证不通过时退回 dist 产物，并在 webui 开发命令中并行 `tsc --watch`。

## 文档模型与指令引擎

本节是 [文档引擎](document-engine.md) 的前端实现，代码在 `core/` 的 `model/`、`content/`、`commands/`、`templates/`；业务规则以 `document-engine.md` 为准，本节只写类型与函数签名。`core/` 其余目录属于 Sense-UI。

### 类型草案

```ts
// packages/sense-ui/src/core/model/types.ts（由 zod schema 推导，此处为可读草案）
export interface Doc {
  schemaVersion: "1.0"
  id: string                       // UUIDv7，跨版本不变；单元、视图、页、图层、页内节点、锚点、关系的 id 同样为前端生成的 UUIDv7（都对应一行记录）
  kind: DocKind
  meta: DocMeta
  content: ContentLayer
  views: DocView[]                 // 1..8，首个为默认
}
export type DocKind = "document" | "template" | "space" | "knowledge" | "annotation" | "widget" | "plugin" | "type" // 引擎注册表中的内置种类，见领域模型「文档种类」；用户自定义经类型的 baseKind
export interface DocMeta { title: string; purpose?: string; locale?: string; theme: Theme; template?: DocRef; rules?: DocRule[]; plugins?: string[] /* 启用的插件文档 uid */; apps?: DocRef[] /* 挂载的应用（智能模板） */
  spacetime?: Spacetime            // 文档整体的内在时空
  space?: SpaceFrame               // 仅 kind=space：坐标系
}

export interface ContentLayer { root: string; units: Record<string, ContentUnit>; relations: Relation[] }
export interface ContentUnit<D = unknown> {
  id: string; semantic: SemanticType; data: D; children?: string[]; slot?: string; tags?: string[]
  type?: string                        // 业务类型：类型文档的 uid
  fields?: Record<string, unknown>     // 按类型字段 id 存值，校验与检索见 document-tech「动态字段」
  spacetime?: Spacetime                // 内在时空，见领域模型「时空」
}
export interface Spacetime {
  time?: { from: string; to?: string; precision?: "year" | "month" | "day" | "minute"; approx?: boolean }
  place?: { lat: number; lon: number; alt?: number; name?: string }
}
export type SpaceFrame = { kind: "canvas2d" } | { kind: "cartesian3d"; unit: "m" | "cm"; up?: "y" | "z" } | { kind: "geo" }
export interface Placement {               // kind = "placed_in" 关系的 props
  pose: { position: Vec3; rotation?: [number, number, number, number]; scale?: Vec3 }
  size?: Vec3
  anchor?: { kind: "space" | "geo" | "plane" | "image" | "device"; params?: Record<string, unknown> }
  visibleWithin?: number; lod?: string; during?: { from: string; to?: string }
}
export type SemanticType = string      // 开放注册（SemanticRegistry），每个类型归属一个族
export type SemanticFamily = "text" | "media" | "data" | "structure" | "action"
// 内置：text 族 heading、text、list；media 族 image、video、audio、narration、avatar、model；data 族 table-data、chart-data；
//       structure 族 section、doc-ref；action 族 todo、event、exercise
// text { paragraphs }；image { asset, alt? }；narration { audio?, transcript, cues: CaptionCue[] }（cue ID 全文档唯一）
// avatar { asset, speaks }；model { scene, partLabels? }；doc-ref { ref: DocRef }
export interface Relation { id: string; from: string; to: string; kind: string; props?: Record<string, unknown> } // explains | illustrates | narrates | precedes | links | about | placed_in（props 为 Placement）| 业务自定义
export interface DocRef { doc: "self" | string; version?: number; view?: string; unit?: string; rel?: "refers" | "contains" } // rel 缺省 refers；contains 即按顺序组合子文档，数量不限
export interface AssetRef { source: string /* sys.file | scene3d.scene | aigc.media-version */; id: string; hint: { mediaType: "image" | "video" | "audio" | "model"; width?: number; height?: number; durationMs?: number } }

export type ViewKind = string          // 开放注册；每种声明类别
export type ViewCategory = "projected" | "composed" // 自动投影 | 编排
// 内置：composed 类 paged、space3d、ar、xr-scene、canvas、map、workflow；projected 类 outline、mindmap、concept-map、table、board、calendar、list、timeline、sequence、voice
// space3d、ar、xr-scene 的视图数据只含相机、环境、样式；摆放读取空间文档的 placed_in 关系
export type DocView = PagedView | Space3dView | ProjectedView
interface ViewBase { id: string; kind: ViewKind; title?: string; lens?: ViewLens; widgets?: Partial<Record<SemanticType, string>> }
export interface ViewLens {
  root?: string                        // 任何单元；缺省为内容根
  depth?: number
  detail?: "brief" | "normal" | "full" // 繁简
  filter?: FieldFilter[]; groupBy?: string[]; sort?: { field: string; dir: "asc" | "desc" }[]
  aggregate?: { field: string; fn: "count" | "sum" | "avg" | "min" | "max"; as: string }[] // map / reduce，用于图表与统计
  degree?: number                      // 关联度：按关系距离展开的层数
}
export interface FieldFilter { field: string; op: "eq" | "ne" | "gt" | "gte" | "lt" | "lte" | "in" | "contains"; value: unknown } // field 为字段 id、属性或维度
export interface ProjectedView extends ViewBase { kind: string /* outline、table、board… */ } // 不存布局
export interface PagedView extends ViewBase {
  kind: "paged"; design: { width: number; height: number }; pages: Page[] /* 1..100 */
  tracks?: Layer[]                     // 视图级轨道：横跨全部页面，节点时间为全片时间（背景音乐、全片字幕）
}
export interface Page {
  id: string; source?: string; background: Background
  duration: { mode: "narration" } | { mode: "media" } | { mode: "manual"; ms: number }
  narration?: string; transition?: MotionRef; layers: Layer[]
}
export interface Layer { id: string; name: string; locked?: boolean; hidden?: boolean; nodes: PageNode[] }
export interface PageNode {
  id: string; widget: string; bind?: string            // bind 缺省为视图专属装饰
  props?: Record<string, unknown>; style?: NodeStyle; frame: Frame
  timing?: { start: TimeRef; end?: TimeRef }
  motion?: { enter?: MotionRef; emphasis?: MotionRef; exit?: MotionRef }
  actions?: TimedAction[]; locked?: boolean; hidden?: boolean; children?: PageNode[] // 仅 group，深度 ≤ 2
  media?: {                            // 媒体类节点（视频、音频、数字人）
    in?: number; out?: number; speed?: number; volume?: number
    keyframes?: { at: TimeRef; set: Record<string, number | string> }[]
    effects?: { preset: string; params?: Record<string, number | string> }[] // 来自效果包插件
  }
}
export interface Space3dView extends ViewBase {
  kind: "space3d"; scene: string; camera?: { position: Vec3; target: Vec3 }
  anchors: { unit: string; parts: string[]; widget?: string }[]
  narration?: string; duration?: { mode: "narration" } | { mode: "manual"; ms: number }; actions: TimedAction[]
}
export type TimeRef = number | { cue: string; edge?: "start" | "end"; offsetMs?: number }
export interface TimedAction { id: string; at: TimeRef; action: string; params?: Record<string, unknown> }
export interface MotionRef { preset: string; params?: Record<string, number | string>; start: TimeRef; durationMs: number }

```

schema 只开放已实现的视图种类与语义组件；读到未实现的视图（如 space3d）或组件（如 viewport）按「未知视图 / 未知组件」降级，不报错。

### 指令集

```ts
// packages/sense-ui/src/core/commands/types.ts
export type DocCommand =
  // 内容层
  | { op: "unit.add"; unit: ContentUnit; parent: string; index?: number }
  | { op: "unit.update"; unitId: string; data: Record<string, unknown> } // 浅合并
  | { op: "unit.setFields"; unitId: string; fields: Record<string, unknown> } // 按字段 id 浅合并，null 为清空
  | { op: "unit.setType"; unitId: string; type: string | null }
  | { op: "unit.setSpacetime"; unitId: string; spacetime: Spacetime | null }
  | { op: "unit.move"; unitId: string; parent: string; index: number }
  | { op: "unit.remove"; unitId: string }                                // 级联子树、绑定节点、锚点
  | { op: "relation.add"; relation: Relation } | { op: "relation.remove"; relationId: string }
  | { op: "relation.update"; relationId: string; set: { kind?: string; props?: Record<string, unknown> } } // 如移动空间中对象的位姿，保持关系 ID
  // 视图层：通用
  | { op: "view.add"; view: DocView; index?: number } | { op: "view.remove"; viewId: string }
  | { op: "view.update"; viewId: string; set: Record<string, unknown> } // 仅 title、lens、widgets、camera
  | { op: "view.setDefault"; viewId: string }
  // 视图层：paged
  | { op: "page.add"; viewId: string; page: Page; index?: number } | { op: "page.remove"; viewId: string; pageId: string }
  | { op: "page.move"; viewId: string; pageId: string; index: number }
  | { op: "page.update"; viewId: string; pageId: string; set: Partial<Pick<Page, "source" | "background" | "duration" | "narration" | "transition">> }
  | { op: "layer.add"; pageId?: string; viewId?: string; layer: Layer; index?: number } | { op: "layer.remove"; layerId: string } // pageId 与 viewId 二选一；viewId 为视图级轨道
  | { op: "layer.update"; layerId: string; set: Partial<Pick<Layer, "name" | "locked" | "hidden">> }
  | { op: "node.add"; layerId: string; node: PageNode; index?: number; parentId?: string } | { op: "node.remove"; nodeId: string }
  | { op: "node.move"; nodeId: string; layerId: string; index: number; parentId?: string | null }
  | { op: "node.update"; nodeId: string; set: NodePatch } // bind、props、style、frame、locked、hidden
  | { op: "node.setWidget"; nodeId: string; widget: string } // 仅限接受同一语义的组件
  | { op: "node.setTiming"; nodeId: string; timing: PageNode["timing"] | null }
  | { op: "node.setMotion"; nodeId: string; phase: "enter" | "emphasis" | "exit"; motion: MotionRef | null }
  // 视图层：space3d
  | { op: "anchor.set"; viewId: string; unit: string; parts: string[] | null }
  // 定时动作：target 为节点 ID（paged）或视图 ID（space3d）
  | { op: "action.add"; target: string; action: TimedAction }
  | { op: "action.update"; target: string; actionId: string; set: Partial<Omit<TimedAction, "id">> }
  | { op: "action.remove"; target: string; actionId: string }
  // 文档
  | { op: "meta.update"; set: Partial<Omit<DocMeta, "template">> }
  | { op: "app.attach"; app: DocRef; addViews?: boolean }   // 宏：展开为 meta.update + view.add
  | { op: "app.detach"; app: string; keepViews?: boolean }  // 宏：展开为 meta.update + 可选 view.remove
  | { op: "template.apply"; template: DocRef; instanceId: string; parent: string; index?: number
      fills: Record<string, { data?: Record<string, unknown>; motion?: string; widget?: string }>; views?: string[]; addViews?: boolean }

export interface CommandBatch { id: string; label?: string; baseVersionId: number | null; commands: DocCommand[] }
```

### 执行与可逆性

```ts
export interface ApplyResult { doc: Doc; inverse: DocCommand[]; issues: CommandIssue[] }
export function applyCommand(doc: Doc, cmd: DocCommand, catalog: SenseCatalog): ApplyResult // 纯函数
export function applyBatch(doc: Doc, batch: CommandBatch, catalog: SenseCatalog): ApplyResult // 全部成功或整体失败
export function diffDoc(before: Doc, after: Doc): DocDiff // 按 meta / content / 各视图分组
```

- 逆指令由执行前状态计算：`unit.update` 的逆是同字段旧值；`unit.remove` 的逆是按原顺序恢复子树、绑定节点与锚点的序列；`template.apply` 的逆是展开结果的逆。
- 撤销栈元素为 `{ batch, inverse }`；连续拖拽在指针抬起时合并为一个 batch。
- 差异预览按层分组：内容层列新增 / 删除 / 修改的单元；每个视图列受影响的页、节点、锚点。画板在当前视图描边标记，对话卡片列摘要。版本对比界面复用 webui `features/document/DocumentDiffViewer`，输入为 `diffDoc` 结果的文本化。

不选 JSON Patch：数组下标路径在移动后失效，也无法按组件与视图 schema 约束助理。

### 时间线

```ts
// packages/sense-ui/src/core/timeline/compile.ts
export interface CompiledTrack { startMs: number; durationMs: number
  targets: Record<string, { visible?: [number, number]; actions: { atMs: number; action: TimedAction }[] }>; warnings: string[] }
export function compileView(doc: Doc, viewId: string, catalog: SenseCatalog): CompiledView // paged 每页一条 track；space3d 一条；outline 无
export function stateAt<S>(track: CompiledTrack, targetId: string, t: number, reducer: StateReducer<S>): S
export interface SenseClock { mode: "realtime" | "frame"; now(): number; subscribe(cb: (t: number) => void): () => void }
```

`FrameClock` 的接口与逐帧语义见 [逐帧渲染协议](#逐帧渲染协议)。

超出时长的动效与动作在编译时截断并给 warning，不阻断保存。

## 组件与视图注册

```ts
// packages/sense-ui/src/core/widgets/types.ts
export interface SenseWidget<P = unknown, A = never, S = void> {
  type: string
  semantics: ComponentSemantics          // 注册进 SemanticRegistry，name = "widget:{type}"
  accepts: SemanticType[] | "none"
  views: ViewKind[]
  props: z.ZodType<P>
  defaults: { props: P; frame?: Pick<Frame, "w" | "h">; style?: NodeStyle }
  actions?: { schema: z.ZodType<A>; initial: (unit: ContentUnit | undefined, props: P) => S; reduce: (state: S, action: A) => S }
  intrinsicDurationMs?: (unit: ContentUnit | undefined, props: P, ctx: DurationContext) => number | undefined
  /** 逐帧渲染时本组件的就绪来源；渲染器据此调用 useFrameHold，见「逐帧渲染协议」。 */
  frameReady: Array<"font" | "image-decode" | "video-seek" | "webgl-frame">
}

// packages/sense-ui/src/core/views/types.ts
export interface ViewKindDescriptor<V extends DocView = DocView> {
  kind: ViewKind
  schema: z.ZodType<V>
  project: (doc: Doc, view: V) => ViewModel
  actions?: z.ZodType<unknown> // 视图级动作词汇，space3d 为 scene_control
  compile?: (doc: Doc, view: V, catalog: SenseCatalog) => CompiledTrack[]
}
```

描述与渲染器分开注册：`registerWidget(descriptor)` 在 core，`registerRenderer(type, viewKind, Component)` 在 react / space3d。目录生成脚本从 core 注册表导出 `catalog/*.json`，供后端 sdoc.ui 读取。

插件指令是宏：插件声明的指令在 `core` 中展开为原子指令后执行（与 `template.apply` 同），撤销栈记录展开结果；剪辑插件的多轨时间线界面放 `editor`，随插件启用按需加载。

按需加载：组件描述与视图种类描述体积小，随 core 同步注册；渲染器与插件按种类动态导入（`registerRenderer(type, viewKind, () => import(...))`）。`DocSurface` 打开文档时先扫描用到的视图种类、页内节点的组件类型与 `meta.plugins`，预加载对应渲染器与插件，未用到的不加载；逐帧渲染页把这一步计入就绪占用，加载完成前不截帧。加载失败按未知组件或未知视图降级。

### 渲染器外观参考

语义组件的渲染器外观与交互以 [Kokonut UI](https://kokonutui.com/docs) 为基础参考，源码在 `tmp/kokonutui`（MIT，组件以 React、Motion、lucide 实现，基础控件用 base-ui，不参与构建）。参考方式：

- 自己实现，不经 shadcn CLI 安装：渲染器按 `SenseWidget` 描述与 `registerRenderer` 注册，属性、动作与状态由文档与组件定义驱动，不照搬示例里写死的数据与演示外壳。
- 颜色改用主题变量（`bg-popover`、`text-primary` 等），跟随亮暗与主题色；手势不得抢占画板的选择、拖动与编辑。
- 改编了某个组件的实现时，在文件头注明来源组件与 MIT，如 webui 的环形工具菜单 `features/sdoc/toolbox/RadialMenu.tsx` 改编自 Marking Menu。
- 动画库：`@aaf/sense-ui` 用 `motion`（导入 `motion/react`），与 Kokonut UI 一致；webui 现用的 `framer-motion` 随包落地一并迁移（见待协调者登记）。

## 画板宿主组件

```text
<DocSurface
  source={{ kind: "version", doc } | { kind: "proposal", base, batch }}
  view?={viewId}                      // 缺省为默认视图
  mode="browse" | "edit"
  clock={RealtimeClock | FrameClock}
  assets={AssetResolver}              // 工作区 / 公开页 / 渲染令牌
  docs={DocResolver}                  // 解析 DocRef（含内置模板）
  ui?={SenseUiKit}                    // edit 模式必填
  onCommand?={(batch) => ...}
  onViewChange?={(viewId) => ...}
  onWidgetAction?={(targetId, action) => ...}
/>
```

`DocSurface` 包含视图切换器、`ViewHost`（按 `kind` 挂分页 / 大纲 / 三维渲染器）、时钟、解析器上下文、播放控制条与编辑面板。分页渲染器在设计坐标中按 DOM 等比缩放。

编辑工作副本由 `useDocEditor` reducer 持有 `{ doc, baseVersionId, undo, redo, pendingProposal? }`；服务端版本与提案由宿主的 TanStack Query 管理，不复制进 Zustand。保存带 `baseVersionId`，非最新时 409，不自动合并。

### SenseUiKit

webui 已有 base-ui 封装（`components/ui`），packages 不得依赖 apps，`packages/ui` 尚未建设。因此由宿主注入基础控件，包只自绘画板专属部分（视口叠加层、选择框与变换手柄、对齐参考线、时间线轨道、图层树、内容树）。

```ts
// packages/sense-ui/src/editor/ui-kit.ts
export interface SenseUiKit {
  Button: React.ComponentType<{ variant?: "default" | "ghost" | "outline"; size?: "sm" | "icon"; onClick?: () => void; disabled?: boolean; children: React.ReactNode; "aria-label"?: string }>
  Input: React.ComponentType<{ value: string; onChange: (v: string) => void; placeholder?: string }>
  Select: React.ComponentType<{ value: string; options: { value: string; label: string }[]; onChange: (v: string) => void }>
  Slider: React.ComponentType<{ value: number; min: number; max: number; step?: number; onChange: (v: number) => void }>
  Popover: React.ComponentType<{ trigger: React.ReactElement; children: React.ReactNode }>
  Tooltip: React.ComponentType<{ content: string; children: React.ReactElement }>
  Dialog: React.ComponentType<{ open: boolean; onOpenChange: (open: boolean) => void; title: string; children: React.ReactNode }>
  Tabs: React.ComponentType<{ value: string; items: { value: string; label: string }[]; onChange: (v: string) => void }>
  ColorPicker: React.ComponentType<{ value: string; onChange: (v: string) => void }>
  RichText: React.ComponentType<{ value: Paragraph[]; onCommit: (v: Paragraph[]) => void }> // webui 用 lexical 实现，失焦提交
  icons: Record<"add" | "remove" | "lock" | "unlock" | "eye" | "eyeOff" | "play" | "pause" | "undo" | "redo", React.ComponentType>
}
```

样式只用 CSS 变量（与 tailwind 预设同名 token）。

## 迁入包内的现有代码

| 现有位置（apps/webui/src） | 迁入 | 原位置改为 |
|---|---|---|
| `features/agui/semantics/SemanticRegistry.ts`、`features/agui/types.ts` 中的 `ComponentSemantics` | `core/semantics/` | 替代原实现：webui 删除原文件，引用处改为从 `@aaf/sense-ui/core` 导入；agui 其余部分（tracking、generation、analytics）不动 |
| `features/scene3d/scene-command.ts` 的 scene_control 动作词汇与参数 schema | `space3d/` | 工具卡片与 3D 场景页从包引用，词汇只有一份 |
| `features/scene3d/scene-store.ts` 的状态变换 | `space3d/reduceSceneView` | store 调用纯函数 |
| `features/scene3d/viewer/`（`ModelViewer`、`model-binding`、`use-model-scene`） | `space3d/viewer/` | 3D 场景页与知识库资产预览改为从 `@aaf/sense-ui/space3d` 引用；`use-model-blob-url` 依赖 webui 鉴权下载，留在 webui |
| `components/animate/variants` 的预设定义 | `motion/` | `var*` 变为薄包装，签名不变；迁移前补快照测试 |

`ModelViewer` 只依赖 three、drei、fiber 与 webui 的 `cn`，迁入时把 `cn` 换成包内工具；新增可选 `timeMs` 受控模式在包内实现，未传时行为不变。这是三维视图、视图切换时间一致与三维视频生成的前提，迁入前先做受控时间模式原型。

不替代：`page-engine`、entity-engine 的 tldraw `CanvasView`、`rich-text-editor`。它们分别是长页面、无边、富文本视图的替代或接入方向（见 [Sense-UI · 视图运行时](sense-ui.md#视图运行时)）。

## webui 职责

```text
apps/webui/src/app/(generative)/sdoc/(cockpit)/          数字座舱工作区：/sdoc
apps/webui/src/app/(generative)/sdoc/(cockpit)/[code]/   文档地址：/sdoc/{短码}，在工作区焦点画板打开该文档（唯一的文档地址格式）
apps/webui/src/app/(present)/s/[slug]/                   文档分享页
apps/webui/src/app/(present)/p/[slug]/                   AIGC 站点页
apps/webui/src/app/(render)/render/doc/[token]/          逐帧渲染页，无外壳，视口固定为设计尺寸
apps/webui/src/features/sdoc/
├─ ui-kit.tsx       SenseUiKit 的 base-ui 实现
├─ resolvers.ts     AssetResolver（工作区 / 渲染令牌 / 公开）、DocResolver
├─ queries.ts       TanStack Query + `graphqlApi`（GraphQL）：文档、版本、组合树、视频生成、提案、分享；全局 SSE 的 `sdoc.` 事件触发对应查询失效
├─ list/            我的文档列表、新建空白文档、从示例创建
├─ versions/        版本界面：复用 features/document 的 DocumentVersionHistory、DocumentDiffViewer
├─ export/          视频生成入口、进度与下载
├─ chat/            智能文档页的自建对话：运行时、文档上下文、界面（不用 assistant-ui，见「智能文档页的对话」）
├─ proposal/        提案卡片：<DocSurface source=proposal>、分层差异、应用 / 放弃；自建对话与 Chatter 共用
├─ chatter/         docToolkit = defineToolkit({ doc_propose })：其他页面的 Chatter 中渲染提案卡片
└─ register.ts      组件语义注册
apps/webui/src/features/studio/ …                        AIGC 演示面板接线
```

依赖方向：`features/studio → features/sdoc → @aaf/sense-ui`；`features/scene3d`、`features/agui`、知识库资产预览 `→ @aaf/sense-ui`；`@aaf/sense-ui` 不依赖 webui。

### 服务端组件与流式加载

文档模型适合服务端渲染与流式加载，当前前端暂不使用，读写闭环跑通后按下列步骤接入。

模型上的有利条件：

| 特性 | 用法 |
|---|---|
| 版本不可变，`uid + versionNo` 唯一确定内容 | 某一版本的渲染结果可长期缓存；内置文档按 revision 变化，适合服务端渲染后缓存 |
| 摘要（`sdoc_node`）与完整快照分开 | 外壳、导航、目录先用摘要出，正文随后流式补上 |
| `contains` 与引用边界清晰 | 每个子文档、画板、插槽各包一个 Suspense 边界，先到先显示 |
| 结构、模块、类型都是数据 | 服务端可先解析座舱结构，再按插槽流式输出模块 |

当前不用的原因：

- 访问令牌在浏览器（`auth-store` 持久化到 localStorage），服务端组件拿不到登录态，无法代用户请求后端；项目中也还没有服务端预取（`HydrationBoundary` / `useSuspenseQuery`）的写法。
- 语义组件多为交互组件（动效、三维、手势、命令总线），必须是客户端组件；服务端组件只适合外壳、纯文本与大纲视图、目录列表这类静态部分。
- GraphQL 经浏览器端 axios 发出，带的是浏览器令牌。

接入步骤：

1. 登录态可在服务端使用：HttpOnly cookie，或由 Next 服务端转发令牌。改认证属高风险，须人类审核。
2. 内置文档（`visibility = SYSTEM`）开放匿名只读，服务端直接取、按 revision 缓存。
3. 服务端预取应用结构、导航与定义文档，经 `HydrationBoundary` 交给 TanStack Query；插槽与画板各包 Suspense，外壳先出、正文流式补。
4. 纯文本、大纲、目录视图做成服务端组件。

收益主要在首屏与免登录场景（内置示例、分享页）；先做第 2、3 步。

### 包与 webui 的分工

判断规则：离开 Next 与后端仍能运行和测试的放包；需要接口、鉴权、路由或业务概念的放 webui。应用框架（外壳布局、导航、鉴权、i18n、API 客户端、QueryClient）留在 webui，包不感知；具体业务场景（AIGC 演示编排、教学课件等）放在 webui 各自的 feature 中，经 `DocSurface` 参数、解析器与语义组件注册接入，包内不出现场景概念。

| 位置 | 放什么 | 不允许 |
|---|---|---|
| `sense-ui/src/core`、`src/motion` | 模型与 schema、校验、注册表、投影、指令、时间线、动效求值 | 依赖 react、浏览器 API |
| `sense-ui/src/react`、`src/editor` | 画板宿主、视图与组件渲染器、时钟、就绪占用、播放控制、编辑面板；解析器与 `SenseUiKit` 只定义接口 | 调用后端接口、`next/*`、Zustand、`@/` 路径、webui 组件 |
| `webui/src/features/sdoc` | 解析器与 `SenseUiKit` 实现、TanStack Query、列表与新建、版本界面、视频生成入口、自建对话、提案卡片 | 复制或重写包内引擎逻辑 |
| `webui/src/app/(generative|render|present)/…` | 路由参数解析、布局、挂载 feature 组件 | 业务逻辑 |

### 智能文档页的对话

智能文档页的对话自建，不使用 assistant-ui；Chatter、livechat 等平台其他对话继续使用 assistant-ui（见 [AI 前端组件选型](../apps/webui/tech-design/ai-frontend-component-selection.md)）。两套对话实现并存是经人类确认的例外，范围只限智能文档页。

自建的原因：对话是智能文档的核心，需要与画板深度融合，而 assistant-ui 以线程为中心，助理产出必须是线程中的消息部分，工具界面绑定在消息内的工具调用上。以下场景在其上实现需要绕行：

- 助理的修改直接以差异投影在画板上，而不只是对话中的卡片。
- 选中组件后就地发起对话或指令。
- 画板选区、当前视图与页、播放时间作为每轮对话的上下文。
- 一份文档挂多段对话，各自锚定到内容单元。
- 任务与节点运行状态显示在画板上。

| 层 | 位置 | 内容 |
|---|---|---|
| 运行时 | `features/sdoc/chat/runtime` | 基于 `@ag-ui/client` 调用 `/agui/run`；把 AG-UI 事件归约为会话状态（消息、工具调用、运行与任务状态、待审批）；归约为纯函数，状态由组件与 TanStack Query 持有，不进 Zustand |
| 文档上下文 | `features/sdoc/chat/context` | 每轮随消息提交 `docId`、基线版本、当前视图与页、选区、播放时间 |
| 界面 | `features/sdoc/chat/ui` | 消息列表、输入框、工具与审批卡片、锚定对话入口 |
| 提案卡片 | `features/sdoc/proposal` | 卡片与应用 / 放弃逻辑；自建对话在消息中显示卡片，同时把提案投影到画板 |
| Chatter 接入 | `features/sdoc/chatter` | `docToolkit`：其他页面的 Chatter 经 assistant-ui toolkit 渲染同一提案卡片 |

约束：

- 后端协议不变：沿用 `/agui/run` 与 [运行时事件契约](../framework/intelligent/runtime-event.md)，不为自建对话新增后端协议；须处理的事件以契约为准，含 HITL 审批与任务事件。
- `features/sdoc/chat` 不引入 `@assistant-ui/*`，不依赖 `features/chatter` 内部模块；与 assistant-ui 无关的展示组件（如 Markdown 渲染）可复用。
- 运行时要调用后端且只服务智能文档页，因此放 webui，不放 `@aaf/sense-ui`。

路由组：智能文档页用 `(generative)`；公开页与渲染页无外壳、鉴权不同，分别放 `(present)` 与 `(render)`。三类路由挂同一 `DocSurface`。

对话卡片内多个三维视口会触发 WebGL 上下文上限（常见 16），卡片默认只渲染静态封面，点击后挂载。

### 逐帧渲染协议

视频生成的前端部分。思路借鉴 Remotion 的 `delayRender` / `continueRender`（渲染前登记占用、全部释放后才截帧），不引入其代码。后端调用方见 [文档引擎技术方案 · 视频生成](document-tech.md#视频生成)。

**渲染页**：`app/(render)/render/doc/[token]` 用令牌读 `/api/public/sdoc/render-sessions/{token}`，得到版本快照、视图 ID、fps、字幕开关与已签名素材表；以 `mode="browse"`、`clock={FrameClock}`、无播放控件挂 `DocSurface`。页面根节点带 `data-render`，视口等于设计尺寸。

**FrameClock**：

```ts
// packages/sense-ui/src/react/clock/frame-clock.ts
export interface FrameClock extends SenseClock {
  mode: "frame"
  fps: number                         // 默认 30
  frame: number
  setFrame(n: number): void           // 同步通知订阅者
}
// t = Math.round(n * 1000 / fps)，以整毫秒参与 stateAt / sampleMotion / 页定位
```

- 全片时间轴由 `compileView` 得到：页按顺序首尾相接，`frameCount = ceil(totalMs × fps / 1000)`；页内时间 = `t − page.startMs`。
- 转场按两页重叠窗口求值，同样只依赖 `t`。

**就绪占用**（delayRender 的对应物）：

```ts
// packages/sense-ui/src/react/clock/frame-hold.ts
export function useFrameHold(): (label: string, timeoutMs?: number) => () => void // 返回释放函数
```

| 来源 | 占用时机 | 释放条件 |
|---|---|---|
| 字体 | 渲染页挂载 | `document.fonts.ready` |
| 图片 | 节点首次可见 | `img.decode()` 完成；失败按失效占位渲染后释放 |
| 视频、数字人 | 每次 `setFrame` 且节点可见 | `video.currentTime = 页内时间 − 节点出现时间` 后收到 `seeked`，再等一次 `requestVideoFrameCallback` |
| WebGL（space3d） | 每次 `setFrame` | 受控时间模式下渲染完成一帧 |

组件描述的 `frameReady` 声明它会产生哪些占用，便于目录校验与测试；运行时以 `useFrameHold` 为准。单个占用默认超时 10 秒，超时让 `seek` 以 `FRAME_TIMEOUT:{label}` 拒绝。

**握手**：

```ts
// window.__aafDocRender（仅渲染页注入）
interface DocRenderHandle {
  protocol: 1
  ready: Promise<RenderManifest>                 // 快照加载、素材签名、字体就绪后 resolve
  seek(frame: number): Promise<void>             // setFrame → 等全部占用释放 → 两次 requestAnimationFrame → resolve
}
interface RenderManifest {
  fps: number; width: number; height: number; frameCount: number; durationMs: number
  audio: { url: string; startMs: number; trimStartMs: number; durationMs: number; gain: number }[] // 配音、视频与数字人音轨，按时间线摆放
  warnings: string[]                              // compileView 截断等
}
```

**确定性规则**（frame 模式下强制）：

- 渲染路径只从 `FrameClock` 取时间；`Date.now`、`performance.now`、`Math.random` 不得影响画面（lint 规则限制 `core`、`motion` 与渲染器目录）。
- `[data-render] *` 禁用 CSS `transition` 与 `animation`；动效只来自 `sampleMotion` 的样式求值。
- `<video>` 一律 `muted`、不自动播放，只靠 seek 定位；声音全部经 `RenderManifest.audio` 交给后端混音。
- 字幕开关为关时 caption 组件不渲染；为开时字幕直接烧进画面。
- 同一帧可重复 `seek`，结果必须相同；`seek` 允许非递增帧号，供测试抽帧比对。

测试放置：模型、指令、模板展开、投影、时间线、动效、FrameClock 与占用计数的纯逻辑测试与 jsdom 组件测试放 `packages/sense-ui`；路由、宿主注入、TanStack Query 接线、渲染页握手的接线测试放 webui。需要 mock `next/*` 才能测的画板组件说明放错了位置。

## 后端 sdoc.ui

`com.xuejiai.aaf.module.sdoc.ui`：

| 子包 | 内容 | 来源 |
|---|---|---|
| `catalog` | `SenseUiCatalogService`：加载 `sdoc/catalog/*.json`；目录校验（语义类型、视图种类、组件、动作、动效、模板与槽位）；GraphQL 查询 `senseCatalog` | 新建 |
| `generate` | 界面生成：AI 生成 EntityDef、布局优化、组件推荐 | 现有 `module.ui.aiui` 迁入，路径改为 `/api/sdoc/ui/generate/**` |
| `tracking` | 行为数据上报、热力图、模式分析，供组件推荐与自进化 | 现有 `module.ui.tracking` 迁入，路径改为 `/api/sdoc/ui/tracking/**` |
| `canvas` | `/ws/canvas/{entitySlug}/{recordId}` 协同在线感知 | 现有 `module.ui.canvas` 迁入，不扩展 |

现有 `module.ui` 三个子包经核实无前端调用，整体并入 `module.sdoc.ui` 后删除 `module.ui`；路径直接替换，不保留旧路径（禁兼容层）。`canvas` WebSocket 与文档引擎的 Yjs 协同层方向重叠，协同层设计时评估替换或删除。

## 待协调者登记

| 条目 | 建议内容 |
|---|---|
| 前端包边界 | `packages/sense-ui` 打 Nx tag `scope:shared, type:engine`；`@nx/enforce-module-boundaries` 禁止依赖 `type:app`；`src/core`、`src/motion` 用 `no-restricted-imports` 禁止 `react`、`three` |
| 迁入代码 | `features/agui/semantics` 删除后，agui 其余模块与 Sense-UI 界面生成（sdoc.ui.generate）的关系需统一规划 |
| 动画库统一为 `motion` | `motion` 与 `framer-motion` 是同一个库（`motion` 为官方现名，包装同版本的 `framer-motion`，API 相同）。`@aaf/sense-ui` 落地时直接用 `motion`（导入 `motion/react`）；同时把 webui 的 `framer-motion` 12（36 个文件）迁到 `motion` 并升到同一大版本，迁移前查阅官方升级说明，全仓只留 `motion` |
| 包导出方式 | `sense-ui` 以源码导出、webui `transpilePackages`，与现有 `packages/*` 的 dist 做法不一致；是否推广到其他包另行评估 |
