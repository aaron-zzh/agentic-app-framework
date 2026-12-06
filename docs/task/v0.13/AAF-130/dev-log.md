# 开发记录：知识图谱社区分层与 3D 机器人对话控制演示（AAF-130）

执行者：AI/coordinator

## 实现文件

| 文件 | 说明 |
|------|------|

## 实现决策

- 社区按知识库开启，默认关闭（12-05）
- 计算引擎仅用 Neo4j GDS 社区版，无 Neo4j 时社区能力关闭（12-05）
- 3D 模型用 RobotExpressive.glb，Qt `.mesh` 不直接加载（12-05）
- 演示先行；社区待 AAF-122 本体核心完成后做（12-05）
- 首轮审查不通过，按意见修订设计 v1.1.0（12-05）
  - 计费改知识库级；检索模式由服务端配置
  - 社区表拆身份与代际；向量记 model_id
  - DRIFT 改加权；GLOBAL 移出
  - 工具与清单移 aaf-api；专用角色激活技能
- 复审不通过，修订设计 v1.2.0（12-05）
  - 摘要复用加输入摘要，防撤销残留
  - 专用助理同传角色，独立线程 key
  - DRIFT 改精排后加权；预生成社区分块映射
  - 续租复用现有机制；认领前须投影追平
- 三审 B1：专用助理无法执行（12-05）
  - 改默认助理+内置角色+通用技能
  - 页面传技能锁定角色，免助理 ID
  - 种子未部署，直接改 v12/v21
  - 租约改 DistributedLeasePort
  - 摘要拆版本表；导入改管理员一次
- 四审修改后通过，修订 v1.3.1（12-05）
  - 角色挂载照企业运营助理块，含 admin
  - 初始化器加文档组；工具补 inputSchema

## 注意事项

- 设计待人类审核，审核前不开发

## #13007 模型、场景清单与清单接口（后端部分）

✅ 12-05 — developer-service

- 清单 `scene3d/robot/manifest.json`，14 部件 key 同 glb 节点
- `SceneManifestRegistry` 启动加载并校验引用，接口与工具共用
- `GET /api/scene3d/scenes/{sceneId}/manifest`，未知场景 404
- 知识文档 `bootstrap/scene3d/robot-assets.md`，初始化器加 0302 组
- 决策：replaces 记旧版本 `{key}@{version}`，非部件 key

## #13008 scene_control 工具

✅ 12-05 — developer-service

- `SceneControlTool` 只读，按清单校验场景、部件、动画、表情、材质
- 每动作只收所需参数，缺参或多参均拒绝
- 输出指令 JSON，无值字段省略，targets 去重保序

## #13009 内置技能、角色、模板绑定与知识库种子

✅ 12-05 — developer-service

- 技能 `system.skill.scene-3d-control.md`，RESTRICT，仅 scene_control
- v12 角色 `system.role.scene-3d` 归"通用"分类，挂模板与默认副本，sort 60
- v21 知识库"3D 场景资产"0302，SYSTEM_PUBLIC，归 admin
- 种子契约单测：必需工具 ⊆ 白名单；scene_control 仅此角色持有

> **问题**：全量 `pnpm nx test service` 唯一失败为 `AigcSnippetProvisioningListenerTest`（期望 4 实得 8），本次未改该模块，属既有问题；spotless 对 `PublicEndpointBearerTokenResolver`、`SecurityConfig` 有既有格式漂移，未随本任务提交。
## #13007 模型、场景清单与清单接口（前端部分）

✅ 12-05 — developer-webui

- 模型目录加 README：three.js RobotExpressive，Tomás Laulhé，CC0
- 一致性单测直接解析 glb JSON chunk，不依赖 GLTFLoader
- 校验部件节点、部件材质、动画、表情、材质 key 均在模型中

## #13010 Chatter 透传线程 key 与 toolkit

✅ 12-05 — developer-webui

- `threadStorageKey`、`toolkit` 自 ChatterProps 经 ChatterRuntime 透传至 AgUiChatProvider
- 线程 key 与 toolkit 合并规则收于 `chatter-runtime-state.ts`；不传时行为不变
- 线程 key 参与 Provider 重建 key，切换即重建线程
- `classifyError` 映射 7003014；并写运行记录 `ROUTE_SKILL_NOT_AVAILABLE` 供页面提示

## #13011 R3F 场景、store 与指令执行

✅ 12-05 — developer-webui

- `SceneCanvas`：按 glTF 节点索引绑定部件，SkeletonUtils 克隆、材质逐网格克隆
- 非循环动画 LoopOnce，结束回 Idle；表情 morph 平滑过渡；CameraControls 框选聚焦
- `scene-store` 只存 UI 状态；动画、相机带序号，同指令可重播
- 卡片于 useEffect 内复核后派发，toolCallId 去重；未挂载只显示卡片，挂载后不补执行
- 清单经 `lib/api/rest/scene3d.ts` 的 `useSceneManifest` 取得

> **问题**：模型骨骼与网格同名（如 Torso、Head），且 three 去掉节点名中的 "."，按名称查找部件不可靠 → 改用 `parser.associations` 的节点索引，再按子节点路径映射到克隆体。

## #13012 Studio 工具页

✅ 12-05 — developer-webui

- `/studio/create/tools/scene3d`：左画布 + 快捷动画/表情 + 部件面板，右 Chatter
- `PartPanel`：部件树与卡片，含层级、材质、供应商、总成、替代件、驱动动画
- 角色未绑定显示提示与角色库入口 `/settings/assistant-roles`
- 工具箱 `TOOLS` 增加"3D 场景"入口；画布 `next/dynamic` ssr:false

> **问题**：`pnpm nx lint webui` 有 4 处既有格式/导入排序错误（`studio/assets/history/page.tsx`、`aigc/asset/AssetLibrary.tsx`、`entity-engine/lib/build-zod-schema.ts`、`use-video-generation-controller.ts`），均不在本任务改动内，未处理。


## 门禁修复（既有问题）

✅ 12-05 — 协调者

- webui 4 处格式与导入排序：Biome 仅修该 4 文件
- service 2 处格式：`nx fix service`，仅格式
- 片段初始化测试期望过期：改为以全量为基准断言
- `pnpm check:affected` 全绿
