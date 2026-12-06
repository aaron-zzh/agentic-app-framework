# 开发记录：知识库 3D 资产（GLB）解析入库与资产列表预览（AAF-131）

执行者：AI/coordinator

## 实现文件

| 文件 | 说明 |
|------|------|

## 实现决策

- 首期只做 GLB 与内嵌资源 glTF（12-05）
- PostgreSQL 为真理源，不单独写 Neo4j（12-05）
- 结构关系确定性生成，免 LLM 抽取（12-05）
- 不新增资产表，只加 asset_profile 列（12-05）
- 预览抽取 AAF-130 渲染能力共享（12-05）
- 三审修改后通过，修订 v1.2.1（12-05）
  - 上传移一期，只改知识库上传
  - 无导入器改通用不可重试失败
  - 本体登记先于冻结；冲突即失败
  - 结构事实计数不符即不发布
  - #12222 补候选冲突与加锁

## 注意事项

- 设计待 architect 审查与人类审核，审核前不开发

## #13103 抽取共享 ModelViewer

✅ 12-05 — developer-webui

- 新增 `features/scene3d/viewer/`：绑定、useModelScene、受控 ModelViewer
- 鉴权加载 useModelBlobUrl：卸载清缓存并 revoke
- SceneCanvas 改为 store → props 薄封装
- 决策：未传 view 按包围盒取景，场景页仍用固定视角
- 未传部件定义取全部网格节点，重名追加 `#节点下标`

3D 场景页冒烟步骤（`/studio/create/tools/scene3d`）：

1. 进入页面：机器人待机动画播放，视角同改造前
2. 快捷按钮播放"挥手"：结束后回到待机
3. 切换各表情与"默认"：面部平滑过渡
4. 点击画布部件：部件青色高亮、部件面板显示卡片；点空白取消选中
5. 部件卡片"高亮 / 聚焦 / 隐藏 / 显示"：分别橙色高亮、镜头框选、部件消失与恢复
6. 对话"把手换成灰色材质""挥挥手""重置"：指令卡片显示已执行，画布同步；重置回到初始视角
7. 离开再进入：从干净状态开始，不重放历史指令

## #13104 上传组件、筛选与卡片

✅ 12-05 — developer-webui

- 上传放行 glb/gltf，本地先拦超 50 MB 模型
- 详情页加"全部 / 文档 / 3D 资产"筛选，传 fileCategory
- 3D 资产卡片；"3D + 暂不支持解析"显示"解析待上线"
- 状态展示表移至 `features/knowledge/document-status.ts`
- 文档库导入对话框注明不支持 GLB

## #13105 资产预览对话框

✅ 12-05 — developer-webui

- `features/knowledge/components/AssetPreviewDialog.tsx`，页面 dynamic 引入
- 原文件经 `knowledgeApi.documentContent` 取 blob，gcTime 0
- 动画、表情、部件与材质取自已加载模型
- 交互状态在组件内，不进全局 store

> **注意**：ModelViewer 单测在 jsdom 下替换 Canvas 与 drei，未覆盖真实 WebGL 渲染；以上冒烟清单需联调时人工走一遍（#13110）。

## #13101 知识库上传放行 GLB

✅ 12-06 — developer-service

- `DocumentMagicBytes` 增 glb 头与 gltf `asset.version` 校验
- `uploadCurrent` 增 `UploadLimits` 重载，仍走 `UploadPolicy`
- 模型分支：先判大小，glb 只读 12 字节，MIME 规范化
- 无导入器抛不可重试异常，原因 `UNSUPPORTED_FILE_TYPE_ERROR`
- 决策：`DocumentImportLimits` 加 `@ConstructorBinding`

> **问题**：record 另有无参构造器 → Boot 按 JavaBean 绑定且无 setter → 配置值被静默忽略；加 `@ConstructorBinding` 后 `max-model-bytes` 才生效（`DocumentImportLimitsTest` 覆盖）。

## #13102 原文件接口与列表筛选

✅ 12-06 — developer-service

- 新增 `GET /{id}/documents/{documentId}/content`，仅 glb/gltf
- 读权限 + 文档归属校验，响应加 `nosniff`
- 列表增 `fileCategory`：`MODEL_3D` / `DOCUMENT` / 缺省全部
- 新增 `KnowledgeFileCategory`，统一模型类型与 MIME 映射
- `DOCUMENT` 含 file_type 为空的文档
