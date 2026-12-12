---
level: Practice
layer: Model
purpose: S1 集成设计——AIGC 项目中「演示」交付物如何作为一份文档完成编排、确认、发布到本平台与导出
status: draft
version: 0.5.2
date: 2026-12-12
author: AI/architect
changelog:
  - 2026-12-12 | v0.5.2 对齐统一节点树存储：表统一 sdoc_ 前缀（sdoc_node 等），素材白名单改为版本修订中的 uses 关系，全部表建在 v700
  - 2026-12-09 | v0.5.1 工作台改名智能文档：module.workbench → module.sdoc，/api/workbench → /api/sdoc，WbDoc* → Sdoc*，wb_doc_* → sdoc_*，迁移 v700__sdoc_schema.sql
  - 2026-12-06 | v0.5.0 分期标注：本文整体属后续期（AAF-137）；删除 PPTX 导出，AIGC 侧只登记视频生成结果（MP4），去掉导出格式字段
  - 2026-12-06 | v0.4.0 改名对齐：画板文档 → 文档引擎的文档（engine.document），aaf-board → module.workbench，board_propose → doc_propose；AIGC 适配器实现 DocConsumerPort 与 DocAssetSource，放 module.ai.aigc；表名 doc_engine_*
  - 2026-12-06 | v0.3.0 对齐「一切皆文档」：演示 = purpose=presentation 的文档（paged + outline 视图）；compose 按 目的 → 模板文档 → 视图 → 组件 → 内容 产出提案
  - 2026-12-06 | v0.2.0 改为基于通用文档的集成；compose 产出提案
  - 2026-12-06 | v0.1.0 初版
tags:
  - AIGC
  - 演示
  - 文档引擎
  - 发布
  - 导出
related:
  - ../../apps/content-studio/content-studio-tech.md
  - ../document-engine.md
  - ../document-tech.md
  - ../interaction.md
  - ../../../task/v0.13/AAF-137/requirement.md
scope:
  includes:
    - presentation_deliverable 对象类型与文档引用
    - AIGC 适配器：使用方 aigc.project-object 与素材来源 aigc.media-version
    - presentation.compose 的生成决策与提案
    - 蓝图接入、aaf_site 渠道、站点页、公开页、撤回
    - 导出任务与结果登记
    - 与 aigc_timeline_* 的边界、接口与表结构增量、风险
  excludes:
    - 文档模型、指令（见 document-engine.md）与播放（见 sense-ui.md）
    - 文档引擎表结构、智能文档通用接口与导出管线（见 document-tech.md）
    - 需求与验收标准（见 AAF-137 requirement.md）
gains:
  - 能说明一份演示从 compose 到公开链接经过哪些 AIGC 记录与文档引擎记录
  - 能说明 compose 如何把项目素材映射为内容单元、由模板文档放进分页视图
  - 能按接口草案实现 AIGC 适配器、站点发布、撤回与导出
---

# AIGC 演示发布集成设计（S1）

> **分期**：本文整体属后续期（AAF-137），第一期不实现。第一期只交付它依赖的文档引擎、编辑模式与智能文档视频生成（见 [智能文档 PRD](../prd.md#范围与分期)）。PPTX 导出不做。

本文把 [文档引擎](../document-engine.md) 与智能文档接入 AIGC 工程领域，对应场景 S1（AAF-137）。命名、子模块边界与依赖方向沿用 [Content Studio 技术设计](../../apps/content-studio/content-studio-tech.md)，本文只写增量。「演示」是 AIGC 对一份文档的业务名：`meta.purpose = "presentation"`，视图为 paged（默认）+ outline，素材是 AIGC 媒体版本。文档存储由 framework `engine.document` 提供，保存、导出等通用接口由 aaf-api `module.sdoc.doc` 提供（见 [文档引擎技术方案](../document-tech.md)）。

## 核实结论

沿用上一版已读代码与 schema 得出的事实：

| 项 | 现状 | 对本方案的影响 |
|---|---|---|
| Work 冻结模型 | `aigc_work.manifest_object_version_id` 固定 DeliverableSet manifest 版本，manifest 冻结各对象 `adoptedObjectVersionId` | 演示 ObjectVersion 指向不可变文档版本，冻结语义不变 |
| Work 收录前置 | `collect` 要求项目 `DELIVERING`；`reviewRequired=false` 时跳过审核 | 空白演示蓝图可免审；进入 `DELIVERING` 的路径需 developer 核实 |
| Work 归属 | `project_id` 必填；可见范围 `PRIVATE / WORKSPACE / PUBLIC` | 只服务项目内演示；非项目文档的公开访问由智能文档分享链接提供 |
| Publication | 无渠道派发器，结果靠 `markPublicationResult` 回写；取消只覆盖活动态 | 需本平台渠道内部派发者；撤回需新增状态 |
| 稳定链接 | Publication 无 slug，每次更新产生新 Work 与 Publication | 需跨 Work 稳定的站点页记录 |
| ObjectVersion | `content_payload JSONB` 为结构化业务数据 | 存文档引用 |
| 媒体来源 | `aigc_media.source_type` 已含 `EXPORT` | 导出结果登记为 EXPORT 媒体 |
| 异步任务 | framework `TaskHandler` + Redis Stream | 导出由 sdoc.doc 承担，AIGC 只登记结果 |

## 对象类型与存储

| 字段 | 取值 |
|---|---|
| objectType | `presentation_deliverable` |
| semanticRole | `DELIVERABLE` |
| outputContract | `INLINE_OBJECT_VERSION`，`content_payload = { "docId": 1001, "docVersionId": 5003 }` |
| 文档归属 | `sdoc_node.consumer_key = "aigc.project-object"`，`consumer_ref = 对象 ID`，`purpose = presentation`；一个演示对象对应一份文档 |

文档内容只存在文档引擎的版本表，AIGC 不保存第二份 JSON。

### AIGC 适配器

| 接口 | 实现（`module.ai.aigc` 子模块） | 行为 |
|---|---|---|
| `DocConsumerPort(aigc.project-object)`（framework 端口） | `project` 的 `AigcDocConsumerAdapter` | `checkAccess`：按项目成员与权限判定 READ / WRITE；SHARE 一律拒绝（演示经站点页发布，不用文档分享）。`onVersionSaved`（同事务）：追加 ObjectVersion 候选（`consumerOptions.adopt=true` 时同时采用）；对 `source=aigc.media-version` 的全部素材引用调 `attachMedia(role=presentation_asset, object_version_id)`；`docRefs` 非空时拒绝保存（MVP 演示不引用其他文档） |
| `DocAssetSource(aigc.media-version)`（sdoc.doc 接口） | `media` 的 `AigcDocAssetSource` | MEMBER：按工作区与所有者鉴权，只允许已挂在本项目上的 MediaVersion；PUBLIC：只解析调用方给出的白名单。返回签名 URL、尺寸、时长 |

- 编辑器与对话卡片统一调用 `/api/sdoc/docs/{id}/versions` 保存，AIGC 不另开保存接口；乐观锁由 `baseVersionId` 保证。
- `aigc_project_media_ref` 的 `presentation_asset` 记录复用 `ON DELETE RESTRICT`，与文档版本修订中的 `uses` 关系一起构成公开页素材白名单。

## 自动编排：compose

### 动作定义

| 项 | 设计 |
|---|---|
| actionKey | `presentation.compose` |
| 目标槽位 | `presentation` 模板 |
| 依赖槽位 | 同包内蓝图实际存在的 `image`、`copy`、`voiceover`、`video`、数字人视频 |
| ExecutionBinding | `target_type=AGENT`，`target_ref=aigc.presentation-composer`，`confirmation_required=false`（不调媒体生成，只耗对话模型积分） |
| 工具 | 通用 `doc_propose`，指令子集见 [文档引擎技术方案 · 助理工具](../document-tech.md#sdocdsl助理工具) |
| 输出 | 一个提案（`source_kind=EXECUTION_RUN`，`source_ref=runId`）；Run 完成，结果引用提案 ID |
| 生效 | 用户在项目工作台打开演示，看到分层差异，点「应用」生成文档新版本，经 `onVersionSaved` 成为 ObjectVersion 候选并可采用 |

### 生成决策

composer 按生成链路逐级决定，写入提案 `intent`：

| 决策 | S1 取值 |
|---|---|
| 场景 | `aigc.project-object`（宿主给出项目类型、品牌、渠道） |
| 目的 | `presentation` |
| 模板 | 从 `purpose=presentation` 的模板文档中按素材选：封面、标题正文、左图右文、右图左文、全图配字幕、多图网格、视频页、数字人讲解 |
| 视图 | 模板自带 paged（设计尺寸按目标渠道 16:9 或 9:16）+ outline；不加三维视图 |
| 组件 | 默认映射，不切换 |
| 内容 | 素材映射为内容单元（见下表），经 `template.apply` 的 `fills` 填入槽位 |
| 动效 | 模板默认动效预设；按品牌调性在预设枚举中替换 |

| 项目素材 | 内容单元 |
|---|---|
| 已采用文案 | 按标题与段落切为若干 `section`，各含 `heading` + `text` 或 `list` |
| 图片 MediaVersion | `image`，`asset.source = aigc.media-version` |
| 视频 / 数字人视频 | `video` / `avatar`（`speaks=true`） |
| 配音 | `narration`：`audio` + `transcript` + 分句 `cues` |

agent 输入（execution 从 reservation 冻结的依赖对象构造 `effective_input_json`）：

```json
{
  "scene": { "kind": "aigc.project-object", "projectType": "marketing", "channel": "aaf_site" },
  "doc": { "docId": 1001, "baseVersionId": null, "design": "1920x1080" },
  "brand": { "palette": ["#0A5BFF", "#111111"], "tone": "专业、简洁" },
  "materials": [
    { "slot": "deliverables.image.01", "asset": { "source": "aigc.media-version", "id": "8790" }, "mediaType": "image", "width": 1024, "height": 1024, "caption": "主图" },
    { "slot": "deliverables.copy", "text": "（已采用文案全文）" },
    { "slot": "deliverables.audio.voiceover", "asset": { "source": "aigc.media-version", "id": "8812" }, "mediaType": "audio", "durationMs": 38200, "transcript": "（配音文本）" }
  ],
  "catalog": { "purpose": "presentation", "templates": ["tpl-cover", "tpl-image-left-text-right", "..."], "views": ["paged", "outline"] }
}
```

- 首次 compose 时若对象尚无文档，execution 先调 `DocEngine.create`（`kind=DOCUMENT`、`purpose=presentation`、`consumer_key=aigc.project-object`），基线为空文档。
- 字幕分句：按句末标点切分 `transcript`，时间按字符比例分配；TTS 在 `generation_info` 给出句级时间戳时优先使用。
- 素材不足：以 AAF-137 需求为准，无已采用文案时工具拒绝；无图片时只用纯文字模板；只缺配音时页时长取 `manual`，不出字幕。
- 「一键发布并自动优化」由 Workflow 串联：缺配音先 `audio.generate`，选数字人再生成数字人视频，最后 `presentation.compose`。
- 过期提示：演示引用的兄弟素材被重新采用后，`evaluateDeliverableSet` 对 `presentation_deliverable` 给出 `validationStatus=STALE_REFERENCE`，只提示「重新编排」，不阻断冻结。

## 蓝图接入

种子直接改 `db/seed/v18__aigc_blueprint_seed.sql`（项目未部署）。

| 蓝图 | 演示槽位 | 理由 |
|---|---|---|
| 营销蓝图（图片 + 文案 + 可选配音/视频） | `defaultCount=1, OPTIONAL, userRemovable` | 素材齐全；OPTIONAL 不改现有完成合同 |
| 数字人讲解视频蓝图 | `defaultCount=1, OPTIONAL` | 「数字人讲解」模板的主场景 |
| 单一素材蓝图 | `defaultCount=0, userAddable` | 素材种类不足 |
| 新增 `presentation-blank` | `REQUIRED`，无生成依赖；`reviewRequired=false`；默认渠道 `aaf_site` | 手动创建入口，打开即进入编辑模式 |

槽位模板（每个蓝图各复制一份，遵守种子「不共用模板」约定）：

```json
{"templateKey":"presentation","stableKeyPattern":"deliverables.presentation","objectType":"presentation_deliverable",
 "displayNamePattern":"演示","parentTemplateKey":"package","orderNo":90,
 "defaultCount":1,"minCount":0,"maxCount":1,"userAddable":true,"userRemovable":true,
 "defaultContractRole":"OPTIONAL","semanticRole":"DELIVERABLE","outputContract":"INLINE_OBJECT_VERSION"}
```

动作项 `{"actionKey":"presentation.compose","targetTemplateKey":"presentation","dependencyTemplateKeys":[...],"isDefault":true}`，依赖按蓝图裁剪；`presentation` 加入包的 `allowedSlotTemplateKeys`。

## 发布到本平台

### 渠道与站点页

- `aigc_channel_spec` 新增 `code=aaf_site`，`aspect_ratio/width/height` 为空，`export_format=doc`；相关项目类型 `default_channels` 加入 `aaf_site`。
- 新表 `aigc_site_page`（work 子模块）：唯一键 `(project_id, presentation_object_id)`；`slug` 首次发布生成（12 位 base62），之后不变；`current_publication_id` 指向当前生效 Publication；`status ∈ ACTIVE / WITHDRAWN`。

### 发布流程

```text
AigcSitePublishService.publishPresentation(projectId, presentationObjectId, visibility)
  → project.evaluateDeliverableSet + freezeDeliverableSetManifest（已最新则跳过）
  → work.collect（同 manifest 幂等）
  → 校验 manifest 含该演示的采用版本
  → work.publish(channel=aaf_site) → Publication=PENDING
  → 提交后 AigcSiteChannelPublisher：PUBLISHING → PUBLIC 时做内容安全检查
       → upsert aigc_site_page，切换 current_publication_id
       → markPublicationResult(SUCCEEDED, externalId=slug, externalUrl=/p/{slug})
       → 检查不通过：FAILED，failure_code=CONTENT_SAFETY
```

- 更新发布：采用新版本后再次调用，得到新 manifest、Work、Publication，站点页指针切换，slug 不变。
- 撤回：站点页置 `WITHDRAWN`，当前 Publication 置新状态 `WITHDRAWN`（该列无 CHECK，代码状态集合同步加入）；再发布沿用原 slug。
- 可见范围以当前 Publication 所属 Work 的 `visibility` 为准；改为 PUBLIC 时同样触发内容安全检查。

### 公开页

```text
GET /api/public/aigc/site-pages/{slug}
  → 站点页 ACTIVE？否 → 404（不区分不存在与已撤回）
  → current_publication → Work.visibility：PUBLIC 匿名；WORKSPACE 需成员；PRIVATE 仅所有者；否则 404
  → Work.manifest → 演示采用 ObjectVersion → docVersionId
  → DocEngine.requireVersion → 整份文档（meta + 内容层 + 视图层）
  → 素材白名单 = DocEngine.listRefs(versionId, ASSET) ∩ aigc_project_media_ref(object_version_id, role=presentation_asset)
  → AigcDocAssetSource.resolve(mode=PUBLIC) 签发短期 URL（TTL 1 小时），已删除的返回 missing
```

- 前端 `app/(present)/p/[slug]` 以 browse 模式挂 `DocSurface`，默认打开 paged 视图，可切换到 outline；`AssetResolver` 只查响应中的素材表。
- `/api/public/**` 已在 framework 安全配置整体放行；端点加 `@RateLimit`；响应不含项目、对象、所有者等内部 ID。
- 公开读取不经 `/api/sdoc/docs/**`，由 AIGC 服务在自己完成鉴权后调用 `DocEngine.requireVersion`；该方法不暴露为 REST。

## 导出（视频生成）

- `AigcPresentationExportService`（work 子模块）校验 ObjectVersion 属于项目且调用方有权限，取 `docVersionId` 调 `SdocExportApi.submit`（`viewId` 为空，取第一个 paged 视图），`consumerKey=aigc.presentation-export`，`consumerRef=aigc_presentation_export.id`。输出只有 MP4。
- 新表 `aigc_presentation_export`：对象、ObjectVersion、导出 ID、状态、结果 MediaVersion、时长、失败码、重试来源、幂等键。
- 监听 `SdocExportCompletedEvent`（按 eventId 幂等）：成功时 `media.createFromStoredFile(sourceType=EXPORT)`，回填结果，并以 `role=presentation_export` 写 `aigc_project_media_ref`；失败记录失败码。
- 计费：按视频时长扣积分、失败退还；提交时按 `compileView` 估算预占，完成后按实际时长结算，走 billing 现有预占 / 结算接口。智能文档第一期的视频生成不计费，计费随本文落地。
- 导出结果不写回演示，不产生 ObjectVersion。

## 与 timeline 的边界

边界分离，单向衔接，不合并。`aigc_timeline_*` 是视频交付物在绝对时间轴上的剪辑组合；演示是一份文档，其分页视图中时间相对页。演示导出的 MP4 作为 EXPORT 媒体可被 timeline 片段引用；timeline 不引用文档，文档引擎不写 timeline 表。日后 timeline 需要文字叠层动效时复用 `@aaf/sense-ui/motion`。

## 接口草案

### REST 增量

| 方法 | 路径 | 说明 |
|---|---|---|
| POST | `/api/aigc/projects/{projectId}/actions` | 已有；`actionKey=presentation.compose` |
| GET | `/api/aigc/projects/{projectId}/objects/{objectId}/presentation` | 返回 `docId`、采用版本、待确认提案数；内容经 `/api/sdoc/docs/**` 读取 |
| POST | `/api/aigc/projects/{projectId}/site-publications` | 一步发布或更新发布 |
| GET | `/api/aigc/site-pages?projectId=` | 站点页列表 |
| POST | `/api/aigc/site-pages/{sitePageId}/withdraw` | 撤回 |
| GET | `/api/public/aigc/site-pages/{slug}` | 公开读取，匿名可达 |
| POST | `/api/aigc/projects/{projectId}/presentation-exports` | 提交导出 |
| GET | `/api/aigc/projects/{projectId}/presentation-exports?objectId=` | 导出记录与进度 |
| POST | `/api/aigc/projects/{projectId}/presentation-exports/{exportId}/retry` | 失败重试 |

### DTO

```java
package com.xuejiai.aaf.module.ai.aigc.project.vo;

public record AigcPresentationRefVO(
        Long projectId, Long objectId, Long docId,
        Long adoptedObjectVersionId, Long adoptedDocVersionId,
        Integer pendingProposalCount, String validationStatus) {}
```

```java
package com.xuejiai.aaf.module.ai.aigc.work.vo;

public record AigcSitePublishDTO(
        @jakarta.validation.constraints.NotNull Long presentationObjectId,
        @jakarta.validation.constraints.NotBlank String visibility, // PRIVATE | WORKSPACE | PUBLIC
        Long coverMediaVersionId,
        @jakarta.validation.constraints.NotNull Integer expectedProjectVersion,
        @jakarta.validation.constraints.NotBlank String idempotencyKey) {}

public record AigcSitePageVO(
        Long id, Integer version, Long projectId, Long presentationObjectId,
        String slug, String url, String status, Long currentPublicationId, Long currentWorkId,
        Long publishedObjectVersionId, String visibility, java.time.LocalDateTime publishedTime) {}

public record AigcSitePageWithdrawDTO(
        @jakarta.validation.constraints.NotNull Integer expectedVersion,
        @jakarta.validation.constraints.NotBlank String reason,
        @jakarta.validation.constraints.NotBlank String idempotencyKey) {}

/** 公开端点响应；不含任何内部 ID。 */
public record AigcPublicSitePageVO(
        String slug, String title, String coverUrl,
        com.fasterxml.jackson.databind.JsonNode doc, // 整份 Doc
        java.util.Map<String, AigcDocAssetVO> assets) {} // key = "aigc.media-version:{id}"

public record AigcDocAssetVO(String status, String url, String mimeType, Integer width, Integer height, Long durationMs) {}

public record AigcPresentationExportDTO(
        @jakarta.validation.constraints.NotNull Long objectVersionId,
        boolean withCaptions,
        @jakarta.validation.constraints.NotBlank String idempotencyKey) {}

public record AigcPresentationExportVO(
        Long id, Long objectVersionId, String status, Integer progress,
        Long exportMediaVersionId, String failureCode, java.time.LocalDateTime createTime) {}
```

依赖方向：`aigc.project / media / execution / work → framework.engine.document` 与 `module.sdoc.doc.api`；sdoc 与文档引擎不依赖 aigc。

## 表结构增量

直接改原文件（项目未部署）：

| 位置 | 变更 |
|---|---|
| v7 Work 段 | 新增 `aigc_site_page`（project_id、presentation_object_id、slug、status、current_publication_id、撤回幂等键 / 哈希 / 原因 / 时间、审计列；唯一 slug；`(project_id, presentation_object_id)` 活动唯一） |
| v7 Work 段 | 新增 `aigc_presentation_export`（project_id、object_id、object_version_id、sdoc_export_id、with_captions、status、export_media_version_id、duration_ms、failure_code、retry_of_export_id、幂等键 / 请求哈希、审计列；CHECK 状态） |
| `aigc_work_publication.status` | 允许值加 `WITHDRAWN`（无 CHECK，仅代码与注释） |
| `aigc_project_media_ref.role` | 新增 `presentation_asset`、`presentation_export` |
| v17 种子 | 渠道 `aaf_site`；项目类型 `presentation`；`default_channels`；ExecutionBinding `presentation.compose` |
| v18 种子 | 营销与数字人蓝图加演示槽位与动作；新增 `presentation-blank` |
| agent 种子 | `aigc.presentation-composer` 定义，挂载 `doc_propose` |
| 权限 | `AigcAuthorities` 增加站点页管理与导出权限 |

文档引擎与智能文档表见 [文档引擎技术方案 · 表结构](../document-tech.md#表结构)：全部表（`sdoc_node`、`sdoc_node_rev`、`sdoc_version`、`sdoc_link`、`sdoc_field_index`、`sdoc_proposal`、`sdoc_export`、`sdoc_share`）建在 `v700__sdoc_schema.sql`。

## 风险与待确认项

| 级别 | 事项 | 建议 |
|---|---|---|
| 🔴 | compose 动作的产出从「ObjectVersion 候选」变为「待确认提案」，用户应用后才有候选，与现有 AIGC 动作合同不同；需 developer 核实 ExecutionRun 能以提案为结果完成 | 采纳，与「助理修改需用户确认」一致 |
| 🔴 | 新增匿名公开端点与发布模型增量（`aigc_site_page`、Publication `WITHDRAWN`、slug 跨更新稳定） | 采纳 |
| 🔴 | 独立演示 = 空白蓝图项目，免审收录；非项目文档只能用智能文档分享链接，不能发布到 AIGC 站点 | 采纳 |

非 🔴 风险：

- 字幕按字符比例分配的时间精度取决于 TTS 是否给时间戳。
- 演示引用素材被删后公开页只显示失效占位；如需「发布后素材不可删」，在 media 删除时查 `presentation_asset` 引用。
- ObjectVersion 与文档版本 1:1，由 `onVersionSaved` 同事务写入；适配器抛异常时整个保存回滚。
- 公开页可切到大纲视图，大纲展示全部内容单元；未放进分页视图的内容也会在公开页可见，发布前编辑器需提示「存在未放置内容」。
