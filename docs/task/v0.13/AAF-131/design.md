---
level: Practice
layer: Model
purpose: AAF-131 知识库 3D 资产（GLB）解析入库与资产列表预览的技术设计
status: draft
version: 1.3.0
date: 2026-12-09
author: AaronZZH & Kiro
tags:
  - AAF-131
  - glTF
  - 确定性抽取
related:
  - requirement.md
  - tasks.md
  - ../AAF-130/design.md
  - ../AAF-122/design.md
  - ../../../design/framework/engine/data-knowledge/nexus-knowledge-tech.md
changelog:
  - 2026-12-09 v1.3.0 | AAF-133 #13317（承接 #13112）：标注被 AAF-133 替换的章节（知识库直传、原文件接口、asset_profile 列、预览弹窗位置、导入器契约字段、文档同步）
  - 2026-12-05 v1.2.1 | 按 architect 三审（修改后通过）修订：复用 AC 改为管道层验证；上传新方法复用 UploadPolicy；无导入器改为通用不可重试失败（去掉临时分支）；分批调用 prepareDeterministic；完整性计数口径；asset_profile 在 publish 事务内写入；fingerprint 与冻结同版本
  - 2026-12-05 v1.2.0 | 按 architect 复审与人类决策修订：上传放行移到一期并只改知识库上传服务；本体登记先于 run 冻结；#12222 冲突规则与归属；结构事实完整性校验；蒙皮驱动改用有效关节；原文件接口只开放 glTF；一期"解析待上线"状态
  - 2026-12-05 v1.1.0 | 按 architect 首审与人类决策修订：上传按扩展名加文件头放行、模型上限 50 MB；后端排在 AAF-122 核心之后，前端预览先行；确定性实体按模型限定身份、消歧只做精确匹配；三元组按证据句定位分块；复用抽取校验；补全接口变更清单；驱动关系改为确定算法；新增按知识库权限的原文件接口
  - 2026-12-05 v1.0.0 | 初版
---

# 设计：知识库 3D 资产（GLB）解析入库与资产列表预览（AAF-131）

> 🔴 高风险：改上传策略（安全）、导入器契约、入库管道与实体消歧，改 v20，跨前后端，设计经人类审核后开发。

## 被 AAF-133 替换的章节

AAF-133 把 3D 模型改为资产管理的真理源，知识库只保存派生文档（[AAF-133 设计 · 替换清单](../AAF-133/design.md#替换清单禁兼容层)）。下表所列章节不再是现行合同，保留为历史记录；其余章节（GltfImporter 解析、驱动关系、章节化文本、确定性实体身份、管道接入的本体登记与确定性抽取、本体片段登记）仍有效。

| 本文章节 | 状态 | 现行做法 |
|---------|------|---------|
| 一期 · 上传放行 | 已删除 | 知识库直传 glb/gltf 返回"3D 模型请在资产管理中上传"；文件校验迁到资产上传端点 `POST /api/asset/models/files`；配置键 `aaf.knowledge.model-max-size-bytes` 删除，统一用 `aaf.knowledge.document-import.max-model-bytes` |
| 一期 · 原文件接口 | 已删除 | 知识库侧预览改用 `GET /api/asset/models/knowledge/{kbId}/documents/{docId}/file`，按知识库读权限授权 |
| 一期 · 列表筛选 | 部分有效 | `fileCategory=MODEL_3D` 保留，命中派生文档；卡片计数改读 `GET /api/asset/models/knowledge/{kbId}/profiles` |
| 一期 · 共享 ModelViewer | 部分有效 | `ModelViewer` 保留；`AssetPreviewDialog` 迁到 `features/asset` 并改读资产接口 |
| 二期 · 导入器契约 | 已扩展 | `ModelStructure` 增 `nodeNames`；`ModelAssetProfile` 增 `expressionNames`、`partNodes`、`materialNames`；`GltfImporter` 增组成与显示名重载，当前 `gltf-importer/v3`（见 [NexusKB 技术设计 · 派生文档与结构化导入](../../../design/framework/engine/data-knowledge/nexus-knowledge-tech.md#派生文档与结构化导入)） |
| 二期 · 管道接入第 6 步、资产概要列 | 已删除 | `asset_profile` 列删除，`publish(run)` 不再写概要；概要存 `asset_model.profile` |
| 文档同步 | 已由 AAF-133 #13317 完成 | PRD 多模态矩阵写"GLB/glTF 经资产派生进入知识库，知识库不支持直传"；`nexus-knowledge-tech.md` 补派生来源与确定性抽取 |

## 参考文档

- 需求：[requirement.md](requirement.md)
- 入库管道：[NexusKB 技术设计](../../../design/framework/engine/data-knowledge/nexus-knowledge-tech.md)
- 本体与抽取契约：[AAF-122 设计](../AAF-122/design.md)
- 3D 渲染：[AAF-130 设计 · 3D 场景演示](../AAF-130/design.md)

## 路径缩写

- `fw` = `apps/service/aaf-framework/src/main/java/com/xuejiai/aaf/framework`
- `kn` = `fw/engine/knowledge`
- `km` = `apps/service/aaf-api/src/main/java/com/xuejiai/aaf/module/knowledge`
- `web` = `apps/webui/src`

## 分期与依赖

| 阶段 | 内容 | 依赖 |
|------|------|------|
| 一期：上传与预览先行 | 知识库直传放行 GLB、按知识库权限的原文件接口、共享 `ModelViewer`、3D 资产筛选与预览 | 无 |
| 二期：解析入库 | `GltfImporter`、确定性抽取、本体片段登记、资产概要 | AAF-122 #12204～#12213 与 #12222 完成 |

一期上传的 GLB 文档能进列表、能预览；因尚无导入器，处理状态显示为"解析待上线"（见"一期文档状态"）。二期上线后由管理员对这些文档执行重新入库。

二期按 AAF-122 完成后的抽取契约实现：`ExtractedTriple.subjectType` 为 String 类型编码，`ChunkFacts(facts, candidates)`，事实引用关系类型 ID。AAF-122 落地前不动抽取与消歧代码，避免返工。两者都改 v20，AAF-131 的 v20 改动在 AAF-122 合入之后进行。

## 一期：上传与预览先行

### 上传放行（安全变更，已经人类确认）

> ⚠️ 已被 AAF-133 替换，见[被 AAF-133 替换的章节](#被-aaf-133-替换的章节)。

只改知识库上传服务，不改共享的 `UploadPolicy` / `UploadLimits`：其他上传入口（系统文件、URL、字节上传）继续拒收 GLB。

- **位置**：`KnowledgeDocumentUploadService.upload` 对 glTF 扩展名（`.glb`、`.gltf`）的文件走模型分支，其他扩展名走原路径不变。
- **复用现有校验链**：`FileStoragePort`/`FileUploadService` 增加 `uploadCurrent(MultipartFile, FileStoragePurpose, UploadLimits)`，内部仍执行 `new UploadPolicy(limits).validate(...)`（保留 `assertNotActiveContent` 等主动内容拦截）。知识库服务传入只含 `model/gltf-binary`、`model/gltf+json` 两种 MIME、上限为 `aaf.knowledge.model-max-size-bytes`（默认 50 MB）的 `UploadLimits`。现有方法与默认白名单不变，其他入口继续拒收 GLB。
- **先判大小、再校验头**：先用 `file.getSize()` 判断超限；`.glb` 只读前 12 字节校验 magic `glTF` 与 version=2；`.gltf` 校验为 UTF-8 JSON 且 `asset.version` 为 `2.0`。校验逻辑加在 `fw/engine/knowledge/security/DocumentMagicBytes`。不全局放开 `application/octet-stream`。
- **MIME**：按扩展名规范化为 `model/gltf-binary` / `model/gltf+json`，并作为存储对象与文件记录的 MIME（不再使用浏览器上报值）。
- `DocumentImportLimits.maxModelBytes` 在 yml 中以占位符引用 `aaf.knowledge.model-max-size-bytes`。`spring.servlet.multipart.max-file-size` 已为 100 MB，不需调整。
- 只支持知识库直传。"从文档库导入"（`DocImportService` 只支持 md/txt/pdf）不支持 GLB，上传组件写明。
- `DocumentAttachmentGuardService` 有独立扩展名白名单，GLB 不进入对话附件，保持不变。
- 上传组件 `DocumentUpload` 的 `SUPPORTED_EXTENSIONS` 增加 `glb`、`gltf`。

### 一期文档状态

入库管道对**任何没有导入器的文件类型**抛 `NonRetryableTaskException`，失败原因固定为"暂不支持解析该文件类型"，不再按普通异常重试 3 次。这是永久的通用规则，不是 glTF 专用分支，二期无需删除。前端对"3D 资产 + 该失败原因"显示"解析待上线"。文档保持 FAILED 状态，二期上线后用现有重试接口 `POST /api/knowledge-bases/{id}/documents/{documentId}/retry` 重新入库。

### 原文件接口

> ⚠️ 已被 AAF-133 替换，见[被 AAF-133 替换的章节](#被-aaf-133-替换的章节)。

新增 `GET /api/knowledge-bases/{id}/documents/{documentId}/content`：

- 按知识库读权限校验（`requireEntity(id, GET)`），文档必须属于该知识库且未删除。
- 只开放 `glb`、`gltf`，`Content-Type` 为 `model/gltf-binary` / `model/gltf+json`，并加 `X-Content-Type-Options: nosniff`；其他类型返回 400，不在 API 域内联返回任意文档。
- 不复用 `/api/system/files/{id}/content`：它用 `requireCurrentOwner`，只有上传者本人可读，不满足知识库权限。

### 列表筛选

- 文档列表接口增加服务端筛选参数 `fileCategory`：`MODEL_3D` 对应 `file_type IN ('glb','gltf')`，`DOCUMENT` 为其余类型，缺省为全部。按 `file_type` 而非 `asset_profile` 筛选，解析失败的 GLB 仍在列表中显示失败状态。
- `web/app/studio/knowledge/[id]/page.tsx` 文档区增加"全部 / 文档 / 3D 资产"筛选；3D 资产以卡片展示名称、处理状态，二期起增加部件数、材质数、动画数。
- 本页不在 `(workspace)/admin/**` 下，不涉及 EntityDef 规则。

### 共享 ModelViewer

从 AAF-130 `web/features/scene3d/SceneCanvas.tsx` 抽出与清单、全局 store 无关的能力到 `web/features/scene3d/viewer/`：

| 模块 | 职责 |
|------|------|
| `useModelScene(url)` | 加载、克隆（SkeletonUtils）、逐网格材质克隆、按 glTF 节点索引建立部件映射、动画混合器 |
| `ModelViewer` | **受控组件**：画布、相机控制、动画播放、表情、高亮、点选；状态与回调全部经 props 传入，不读写 `useSceneStore` |

- `SceneCanvas` 改为"`useSceneStore` → props → `ModelViewer`"的薄封装，行为不变，AAF-130 现有测试全部通过。
- 鉴权加载：复用 `lib/utils/download-file.ts` 的模式，用 `backendClient` 取 blob，生成 objectURL 交给加载器；卸载时 `useGLTF.clear(url)` 并 revoke objectURL，不另给加载器注入鉴权头。
- 回归保障：AAF-130 现有测试不覆盖画布渲染，新增 `ModelViewer` 单测（受控 props、回调、卸载清理）与 `SceneCanvas` 包装层单测（store 状态正确映射到 props），并在联调清单中列出 3D 场景页的冒烟步骤。抽取范围限于 `features/scene3d`，用于满足"不复制渲染代码"。
- 新增 `AssetPreviewDialog`：基于 `ModelViewer`，状态放组件内；部件、材质、动画、表情列表取自已加载模型。"部件被哪些动画驱动"二期由后端在资产概要中提供，前端不重复推导。

## 二期：解析入库

### GltfImporter

位于 `kn/importer`，实现 `DocumentImporter`，`supportedTypes()` 为 `glb`、`gltf`，由 `ImporterFactory` 自动登记。

- **GLB**：校验头，读取 JSON chunk；BIN chunk 用于读取访问器 `min/max`（包围盒）、动画关键帧幅度与蒙皮权重（见"驱动关系"），不解码网格顶点位置。
- **glTF**：只接受 `buffers[].uri` 为 `data:` 内嵌资源；引用外部文件时抛出"仅支持 GLB 或内嵌资源的 glTF"。
- **面数**：`mode` 为 TRIANGLES（缺省 4）时，有 `indices` 取其 count / 3，无 `indices` 取 `POSITION` count / 3；其他 mode 只计顶点数。
- **上限**：`maxModelNodes`（默认 2000）、`parseTimeoutMillis`、`maxCharacters`。节点上限按"每节点约百字"与 `maxCharacters=200_000` 对齐，超限抛出带原因的异常，文档进入失败状态，不写分块。
- JSON 用项目现有 Jackson 解析为树，不引入新依赖。

### 解析内容与驱动关系

| 内容 | 来源 |
|------|------|
| 节点层级 | `nodes[].children`、`scenes` |
| 网格部件 | 带 `mesh` 的节点；挂载骨骼为其直接父节点 |
| 材质 | `meshes[].primitives[].material` → `materials[].name` |
| 骨骼 | `skins[].joints` 与网格挂载的父节点 |
| 表情 | `meshes[].extras.targetNames` |
| 包围盒 | `POSITION` 访问器 `min/max` |

**驱动关系算法**（确定、可测）：

1. 对每个动画的每个通道，读取关键帧，计算幅度：rotation 为相对首帧的最大旋转角，translation 为最大位移。
2. 幅度 ≥ `significantRotationDegrees`（默认 10°）或 ≥ 模型包围盒对角线的 `significantTranslationRatio`（默认 2%）的通道记为"显著通道"。
3. 非蒙皮网格：显著通道的目标节点是其**挂载骨骼**（直接父节点）时，该动画驱动该部件。
4. 蒙皮网格：先统计**有效关节**，即该网格 `JOINTS_0` 中出现且对应 `WEIGHTS_0` 权重大于 0.01 的关节（`skin.joints` 在 RobotExpressive 中包含全身骨骼，不能直接使用）；显著通道的目标节点属于有效关节时，该动画驱动该部件。
5. 平移幅度与包围盒都换算到模型根空间后比较。
6. 读取 BIN 时处理 accessor/bufferView/byteStride 寻址、小端 float、归一化整数分量（KHR_mesh_quantization）、CUBICSPLINE 三倍步长与稀疏 accessor；旋转幅度按 `2·acos(|q0·qi|)` 计算。
7. 期望结果以 AAF-130 手写清单为准：`Wave` 驱动 `Shoulder.R`、`Arm.R`、`Hand.R`，不驱动 `Hand.L`（RobotExpressive 中 `Hand.L`、`Hand.R` 为蒙皮网格，其余挂在骨骼下）。阈值在开发时以该样本校准并写入单测。

### 章节化文本

每个部件、材质、动画、表情各一节，`level=2`，正文为固定句式中文；另有"模型概览"一节（`level=1`）。实体名称统一为 `{模型名}/{节点名}`（见"确定性实体身份"），例如：

```text
## 部件：RobotExpressive/Arm.R
RobotExpressive/Arm.R 是模型 RobotExpressive 的部件。
RobotExpressive/Arm.R 挂载于骨骼 RobotExpressive/UpperArm.R。
RobotExpressive/Arm.R 使用材质 RobotExpressive/Main。
动画 RobotExpressive/Wave 驱动 RobotExpressive/Arm.R。
```

一句一个关系，句子在全文唯一，作为确定性三元组的 `evidenceQuote`。

**保证证据可定位**：

- 节点名先按 `TextNormalizer` 的同一套规则清洗（含 `REPEATED_DECORATION` 压缩），再用于实体名与证据句，避免规范化后句子对不上。
- 每个部件、材质、动画、表情一节，单节字数控制在分块大小以内；某节超出时拆成多节（如"动画 Wave 驱动关系（续）"），不依赖分块器切分。
- 一句命中多个分块（分块重叠）时取第一个。

### 导入器契约

```java
/** 导入结果；structure 只有结构化格式的导入器填写，其余为 null。 */
public record ImportResult(
        List<DocumentSection> sections, String title, long totalCharacters, ModelStructure structure) {}

/** 结构化导入结果：确定性三元组、资产概要与所需本体片段。 */
public record ModelStructure(
        String importerVersion,
        List<ExtractedTriple> triples,
        ModelAssetProfile profile,
        OntologyFragment ontology) {}

public record ModelAssetProfile(
        String format, int parts, int materials, int animations, int expressions, int bones,
        long triangles, double[] bboxMin, double[] bboxMax,
        Map<String, List<String>> animationDrivenParts) {}
```

`OntologyFragment` 由 AAF-122 新增任务定义（见下）。

**同步修改清单**（协调者同步）：

| 位置 | 改动 |
|------|------|
| `kn/importer` 下 PDF、Word、Markdown、HTML、纯文本导入器 | 构造 `ImportResult` 时 `structure` 传 null |
| `kn/importer/WebScrapingService`（两处） | 同上 |
| aaf-api `DocumentTokenBudgetSplitterTest`（四处） | 同上 |
| aaf-api `DocumentAttachmentGuardService`、`DocImportService` | 只读使用方，确认不受影响 |
| `KnowledgePipelineService` | 见"管道接入" |
| `TrustedKnowledgeStore.publish` | 写入 `asset_profile`（经 `RunContext` 或参数传入） |
| `KnowledgeDocumentVO`、`toDocumentVO` 等构造点 | 增加 `assetProfile` |
| `web/lib/types/knowledge.ts` 与文档列表 hook | 增加 `assetProfile`、`fileCategory` |
| `FileStoragePort` 与 `FileUploadService`（一期） | 增加 `uploadCurrent(MultipartFile, FileStoragePurpose, UploadLimits)`，内部仍走 `UploadPolicy`，现有方法不变 |
| `KnowledgeDocumentUploadService`（一期） | glTF 扩展名分支：先判大小、头校验、MIME 规范化、模型专用 `UploadLimits` |
| `DocumentMagicBytes`（一期） | 增加 `glb`、`gltf` 校验 |
| `KnowledgePipelineService`（一期） | 无导入器的文件类型抛 `NonRetryableTaskException`，通用失败原因 |

不保留旧构造器。

### 确定性实体身份与消歧

问题：现有消歧键是"规范化类型 + 名称"，查找范围是整个知识库，未精确命中时走向量召回（距离 ≤ 0.05 自动关联）与 LLM 批量消歧。RobotExpressive 中骨骼与网格同名，不同模型也会有同名部件，`Hand.L` 与 `Hand.R` 名称相近。

设计：

- **身份**：实体名称为 `{模型名}/{节点名}`；骨骼与网格用不同类型编码（`BONE` 与 `PART`），类型参与消歧键，同名不合并。模型名取 GLB `asset.extras.title`，缺省用文件名（去扩展名）。
- **规范化冲突**：消歧键经 `TrustedKnowledgeStore.normalize` 转小写。导入器在同一模型内检测清洗与小写后重名的节点，重名者追加 `#{节点下标}`（如 `RobotExpressive/Torso#7`），保证模型内唯一。
- **跨文件同名**：不追加文档后缀。同一知识库中两个文件模型名相同时，视为同一模型的不同版本，实体按名称复用，事实按文档各自的证据独立断言（与"多来源独立断言"一致）。需要区分时由用户修改文件名或 `asset.extras.title`。
- **来源标记与消歧分支**：由 AAF-122 #12222 落地（见"本体片段登记"），来源标记带到每个 `EntityMention` 上，消歧器对确定性提及只做"同类型、同名称"精确匹配，命中多个时取最早创建者并记 WARN，未命中则新建；不走向量召回与 LLM，不计费。确定性实体照常写实体向量，供后续检索与 LLM 提及匹配，向量化按现有规则计费。
- AAF-131 只写验收单测（#13108）：同名骨骼与网格不合并、跨模型同名部件不合并、`Hand.L` 与 `Hand.R` 不合并、重复入库同一模型复用实体。

### 管道接入

1. **本体登记先于冻结**：导入后、计算 fingerprint 与 `beginRun` **之前**调用 `OntologyRegistrationPort.ensure`，使本次 run 冻结的本体快照已包含所需类型与关系。片段已全部登记时 `ensure` 不产生新版本，fingerprint 不变。fingerprint 与 run 冻结必须使用同一个本体 `versionId`（由 AAF-122 #12207 规定 `beginRun` 直接使用管道计算 fingerprint 时读到的版本），避免两者之间有新版本提交造成不一致。
2. **fingerprint**：不升全局 `PARSER_VERSION`。结构化文档在 fingerprint 中追加 `ModelStructure.importerVersion`；本体快照摘要按 AAF-122 规则计入。
3. **三元组归属分块**：不依赖节下标（`SectionOutlineBuilder` 不保留来源节，`SectionAwareChunker` 会合并短节）。分块后按 `evidenceQuote` 在各分块正文中定位，命中多个分块时取第一个。
4. **抽取**：结构化文档的**所有分块**（含"模型概览"）都不调用 LLM 抽取。每个分块用 `EntityExtractionService.prepareDeterministic(run, FocusContext, triples)` 构造 `ChunkFacts`：该公开方法复用 `validateAndPrepare`、证据定位与 `validateFocusEvidence`，管道不自行计算偏移。`FocusContext` 按 AAF-122 最终契约构造，本设计不复述字段。
   - **单块事实数**：`validateAndPrepare` 单块超过 `MAX_FACTS_PER_CHUNK=100` 会整块抛错，而分块器会合并短节。确定性路径按块内三元组分批调用 `prepareDeterministic`（每批不超过上限），不依赖分块配置。
5. **完整性校验**：`persist` 返回被接受的三元组数（按三元组逐条计数，同一 fact 多证据合并不影响计数；AAF-122 #12209 的约束校验丢弃不计入）。结构化文档的被接受数必须等于导入器产出的三元组数；不相等即判文档失败，不发布缺少结构事实的版本。`persist` 抛错同样判失败（现有文本文档"吞掉 persist 异常继续发布"的行为不变）。导入器对同一部件、同一材质的多个 primitive 去重，不生成重复句子。
6. **资产概要**：`asset_profile` 在 `TrustedKnowledgeStore.publish` 事务内写入（经 `RunContext` 或 `publish` 参数传入），与发布原子完成；代际复用提前 return 的路径调用同一 `publish`，同样写入。不给 `KnowledgeDocumentStatusPort` 增加 run 之后的写入职责。
7. **计费口径**：结构事实抽取与确定性消歧不调用 LLM；分块向量化、实体向量化与文档摘要（`documentSummaryService.summarize`）仍按现有规则计费。
8. **来源版本**：`freeze` 会把生成的描述文本作为 PLAIN_TEXT 版本记录，沿用现有行为。
9. **对同库文本文档的影响**（已告知人类）：登记的 3D 类型会进入同一知识库文本文档的 LLM 抽取词表，首次登记会使库内所有文档的 fingerprint 变化、下次入库时重新抽取。建议 3D 资产使用独立知识库。

### 本体片段登记（AAF-122 #12222）

AAF-122 默认不预置关系类型，未归类事实不投影；本体按知识库划分；提案类型不含"新增"。因此由 AAF-122 #12222 提供两项能力（已写入 AAF-122 tasks「新增任务」，人类已确认方向）：

- **系统本体片段登记** `OntologyRegistrationPort.ensure(knowledgeBaseId, OntologyFragment)`：
  - 编码在该知识库不存在 → 登记为生效项（含约束），产生一个新本体版本。
  - 已有同编码的生效项 → 直接复用，不改其定义与约束。
  - 同编码项为 MERGED、DELETED 或其他非生效状态，或已有约束与片段声明的约束冲突 → `ensure` 失败，文档判失败，提示管理员处理。
  - 受 `maxActiveEntityTypes` 等容量上限约束，超限即失败。
  - 只登记，不投递回填或 EVOLVE 任务。
- **确定性抽取来源**：来源标记带到 `EntityMention`，消歧器的确定性分支（见"确定性实体身份与消歧"）。

AAF-131 的 `GltfImporter` 声明片段：

| 实体类型 | 关系类型 | 约束 |
|---------|---------|------|
| `MODEL`、`PART`、`BONE`、`MATERIAL`、`ANIMATION`、`EXPRESSION` | `PART_OF`（属于） | PART/BONE → MODEL/PART/BONE |
| | `USES_MATERIAL`（使用） | PART → MATERIAL |
| | `DRIVES`（驱动） | ANIMATION → PART/BONE |
| | `HAS_EXPRESSION`（具有表情） | PART → EXPRESSION |

管道在 `beginRun` 之前调用 `ensure`，三元组按关系类型编码写入，因此能投影到 Neo4j。`confidence=1.0`，`attributes.source=gltf-structure`。

### 资产概要列

> ⚠️ 已被 AAF-133 替换：`asset_profile` 列已删除，见[被 AAF-133 替换的章节](#被-aaf-133-替换的章节)。

`ai_knowledge_document` 增加 `asset_profile JSONB`（直接修改未部署的 v20，在 AAF-122 的 v20 改动合入之后），内容即 `ModelAssetProfile`。只供列表展示，不参与检索；精确属性过滤后置。

## 测试样本

`RobotExpressive.glb` 复制到 `apps/service/aaf-framework/src/test/resources/gltf/`，Java 单测不跨项目读取 `apps/webui/public`。

## 文档同步

> ✅ 已由 AAF-133 #13317 按改写口径完成（GLB/glTF 经资产派生，知识库不支持直传），下列原文为历史记录。

- 知识管理 PRD《知识资产生命周期与多模态》支持矩阵：新增 GLB/glTF 行为 `STRUCTURED`，locator 为"节点路径"；CAD 行保持 `METADATA`。
- `nexus-knowledge-tech.md`：补充结构化导入器、确定性抽取与确定性消歧路径。

## 设计决策（ADR）

| 决策 | 选择 | 原因 |
|------|------|------|
| 首期格式 | GLB 与内嵌资源 glTF | 纯 JSON 结构，Java 直接解析 |
| 真理源 | PostgreSQL，Neo4j 仅投影 | ACL、代际、证据、计费都在 PostgreSQL |
| 分期 | 上传与预览先行，解析入库排在 AAF-122 核心与 #12222 之后 | AAF-122 改抽取契约、消歧与 fingerprint，先做会返工；一期需能上传才能独立交付 |
| 上传放行 | 只在知识库上传服务按扩展名 + 文件头放行，模型单独上限 50 MB | 不影响其他上传入口，不全局放开二进制类型；复用 `DocumentMagicBytes` |
| 结构关系 | 导入器确定性生成，复用抽取校验与 `persist`，写入数必须等于产出数 | 免 LLM 误差与费用，禁止并行存储与并行校验，不静默丢失 |
| 实体身份 | `{模型名}/{节点名}` + 类型区分，模型内重名追加节点下标，确定性提及只精确匹配 | 防止同名骨骼与网格、跨模型同名、近名部件被合并 |
| 三元组归属 | 按证据句定位分块，多命中取第一个 | 分块器会合并短节，节下标不可靠 |
| 驱动关系 | 显著通道 + 挂载骨骼或蒙皮有效关节 | `skin.joints` 包含全身骨骼，只看它会让所有动画驱动所有部件 |
| fingerprint | 只追加结构化导入器版本；本体登记先于冻结 | 避免全部文本文档重新抽取；重复入库可复用代际 |
| 本体 | AAF-122 #12222 系统片段登记，冲突即失败 | 默认不预置关系类型，未归类不投影；不覆盖已有定义 |
| 资产表 | 不新增，只加 `asset_profile` 列 | 列表展示够用；精确过滤后置 |
| 原文件接口 | 新增按知识库权限校验的接口 | 系统文件接口只有上传者可读 |
| 预览组件 | 受控 `ModelViewer`，由 `SceneCanvas` 与预览共用 | 不复制渲染代码，预览与场景指令互不干扰 |
