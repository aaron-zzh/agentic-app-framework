---
level: Practice
layer: Model
purpose: AAF-131 知识库 3D 资产（GLB）解析入库与资产列表预览的技术任务拆分
status: draft
version: 1.2.0
date: 2026-12-05
author: AaronZZH & Kiro
tags:
  - AAF-131
  - 技术任务
related:
  - requirement.md
  - design.md
changelog:
  - 2026-12-05 v1.2.0 | 按 architect 复审与人类决策重排：上传放行移到一期；消歧分支归 AAF-122 #12222，本故事只写验收单测；补完整性校验、本体登记时机、ModelViewer 回归测试
  - 2026-12-05 v1.1.0 | 按 architect 首审重排
  - 2026-12-05 v1.0.0 | 初版
---

# 技术任务：知识库 3D 资产（GLB）解析入库与资产列表预览（AAF-131）

> 需求：[requirement.md](requirement.md)
> 设计：[design.md](design.md)
> 负责人：architect 拆分 | 创建：12-05

## 任务约束

- 🔴 高风险：设计经人类审核前不开发；上传放行属于安全变更
- 禁兼容层：`ImportResult` 契约变更后所有构造点同步，不保留旧构造器；一期"解析待上线"分支在 #13106 删除
- schema 未部署：直接修改 v20，在 AAF-122 的 v20 改动合入之后进行
- 接口签名变更以 design「同步修改清单」为准，由协调者同步
- 测试分层：developer 写 `*Test.java` 与 `*.test.ts(x)`；真实 PostgreSQL/Neo4j 入库验证由 tester 写 `*IT.java` / `*AcceptanceTest.java`
- Java 测试样本放 `apps/service/aaf-framework/src/test/resources/gltf/`，不跨项目读取
- 完工前 `pnpm check:affected` 全绿

## 执行顺序与依赖

1. **一期**（#13101～#13105）无外部依赖，可立即开工。#13105 依赖 #13102、#13103。
2. **二期**（#13106～#13109）依赖 AAF-122 #12204～#12213 与 #12222。
3. #13110 依赖二期全部任务；#13111 依赖 #13110。

## 任务列表

### 一期：上传与预览先行

1. ✅ #13101 知识库上传放行 GLB（developer-service，安全变更）
   - `DocumentMagicBytes` 增加 glb、gltf 校验
   - `FileStoragePort`/`FileUploadService` 增加 `uploadCurrent(MultipartFile, FileStoragePurpose, UploadLimits)`，内部仍走 `UploadPolicy`，现有方法不变
   - `KnowledgeDocumentUploadService` glTF 扩展名分支：先判大小、头校验（只读前 12 字节）、MIME 规范化并写入存储、模型专用 `UploadLimits`（50 MB）
   - 入库管道对任何无导入器的文件类型抛 `NonRetryableTaskException`，通用失败原因"暂不支持解析该文件类型"
   verify: 单测覆盖合法 GLB、伪造扩展名、超限（先于读字节判断）、主动内容拦截仍生效、普通文件行为不变、系统文件上传接口仍拒收 GLB、无导入器类型不重试
2. ✅ #13102 原文件接口与列表筛选（developer-service）
   - `GET /api/knowledge-bases/{id}/documents/{documentId}/content`：`requireEntity(id, GET)`、文档归属校验、只开放 glb/gltf、`X-Content-Type-Options: nosniff`
   - 文档列表增加 `fileCategory`（`MODEL_3D` / `DOCUMENT`）服务端筛选，按 `file_type`
   verify: 单测覆盖无权限拒绝、跨库文档拒绝、非 glTF 拒绝、筛选结果
3. ✅ #13103 抽取共享 ModelViewer（developer-webui）
   - `features/scene3d/viewer/`：`useModelScene`（blob + objectURL 鉴权加载、克隆、节点索引映射、动画混合器）与受控 `ModelViewer`
   - `SceneCanvas` 改为 `useSceneStore` → props → `ModelViewer` 的薄封装
   - 卸载时 `useGLTF.clear(url)` 并 revoke objectURL
   verify: AAF-130 现有 scene3d 测试通过；新增 `ModelViewer` 单测（受控 props、回调、卸载清理）与 `SceneCanvas` 包装层单测；联调清单列出 3D 场景页冒烟步骤
4. ✅ #13104 上传组件、筛选与卡片（developer-webui）
   - `DocumentUpload` 支持 glb、gltf，提示"从文档库导入"不支持
   - 知识库详情页"全部 / 文档 / 3D 资产"筛选与 3D 资产卡片；对"3D 资产 + 暂不支持解析"的失败显示"解析待上线"
   - `lib/types/knowledge.ts` 与文档列表 hook 增加 `fileCategory`
   verify: webui 单测覆盖筛选参数、卡片渲染与"解析待上线"状态
5. ✅ #13105 资产预览对话框（developer-webui，依赖 #13102、#13103）
   - `AssetPreviewDialog`：旋转缩放、动画、表情、点选部件；状态在组件内
   verify: webui 单测覆盖列表数据来自已加载模型、点选部件

### 二期：解析入库（依赖 AAF-122 #12204～#12213、#12222）

6. ✅ #13106 导入器契约与 GltfImporter（developer-service）
   - `ImportResult` 增加 `ModelStructure`；按同步修改清单更新所有构造点与测试
   - `GltfImporter`：头校验、内嵌 glTF、外部引用拒绝、节点上限、面数规则、包围盒、驱动关系算法（显著通道、挂载骨骼、蒙皮有效关节、BIN 读取）、节点名清洗与模型内重名下标、primitive 去重、章节化文本、确定性三元组、资产概要、本体片段
   verify: 单测用 RobotExpressive.glb 断言部件 14、材质 3、动画 14、表情 3；`Wave` 驱动 `Shoulder.R`、`Arm.R`、`Hand.R` 且不驱动 `Hand.L`；超限与外部引用拒绝；单节不超过分块大小
7. ✅ #13107 确定性抽取接入管道（developer-service）
   - `ensure` 在 fingerprint 与 `beginRun` 之前调用；fingerprint 追加导入器版本
   - `EntityExtractionService.prepareDeterministic` 复用现有校验与证据定位，按块分批调用（每批不超过 `MAX_FACTS_PER_CHUNK`）；结构化文档全部分块不调 LLM；按证据句定位分块，多命中取第一个
   - 完整性校验：`persist` 返回的被接受数不等于产出数即失败；`persist` 抛错判失败
   verify: 单测覆盖不调 LLM、证据定位、分批、完整性失败不发布、`ensure` 冲突失败；只追加 `importerVersion` 时文本文档 fingerprint 不变；管道层调用两次 `process`，第二次 `beginRun` 返回已发布 run 且不调用 `persist`
8. ❌ #13108 确定性实体验收单测（developer-service，消歧分支由 AAF-122 #12222 实现）（❌ 12-10 人类决定取消测试类任务）
   verify: 单测覆盖同名骨骼与网格不合并、跨模型同名不合并、`Hand.L` 与 `Hand.R` 不合并、重复入库复用实体
9. ✅ #13109 资产概要（developer-service + developer-webui）
   - v20 `ai_knowledge_document.asset_profile`；在 `TrustedKnowledgeStore.publish` 事务内写入（经 `RunContext` 或参数），含代际复用路径
   - `KnowledgeDocumentVO` 与前端类型增加 `assetProfile`；卡片显示部件、材质、动画数；预览显示材质与驱动动画
   verify: 单测覆盖概要写入、复用路径、写入失败回滚、卡片字段

### 联调、验收与文档

10. ❌ #13110 联调（developer-service + developer-webui）——12-06 取消，由 AAF-133 #13315 承接（入口改为资产管理上传）
    - 直传 RobotExpressive.glb、入库、检索问答、图谱关系、卡片与预览端到端跑通；3D 场景页冒烟
    verify: `pnpm check:affected` 全绿
11. ❌ #13111 验收测试（tester）——12-06 取消，由 AAF-133 #13316 承接（一期知识库直传 Feature 作废）
    - `*AcceptanceTest.java` 覆盖二期 Feature（复用 AC 在管道层调用两次处理验证）；`*.accept.test.tsx` 覆盖一期 Feature
    - 产出 `test-report.md`
    verify: `pnpm acceptance:affected` 全绿
12. ❌ #13112 文档同步（协调者）——12-06 并入 AAF-133 #13317
    - PRD 多模态支持矩阵新增 GLB/glTF 为 `STRUCTURED`
    - `nexus-knowledge-tech.md` 补结构化导入器、确定性抽取与消歧
    verify: 文档链接有效

<!-- 状态标记：[ ] 待开始 | ⏳ 进行中 | ✅ 已完成 | ❌ 已取消 | 🚫 阻塞中 -->

## 新增任务

> 开发过程中发现需要新增的任务，由开发者提出，协调者评估后写入

## 评审状态（🔴 高风险适用）

> 12-05 人类已审核通过设计 v1.2.1，一期 #13101～#13105 开工；二期待 AAF-122 依赖完成。

| 阶段 | 执行次数 | 最后执行 | 状态 | 必须 |
|------|---------|---------|------|------|
| product（需求细化） | 3 | 12-05 | 🔄 IN_PROGRESS | 🔴 是 |
| architect（技术设计） | 3 | 12-05 | ✅ CLEAR（三审修改后通过，v1.2.1 已按意见修订；待人类审核） | 🔴 是 |
| designer（UI 审查） | 0 | — | ⏳ PENDING | 涉及前端时 |
| developer（编码） | 0 | — | ⏳ PENDING | 🔴 是 |
| architect（代码审查） | 0 | — | ⏳ PENDING | 🔴 是 |
| tester（验收测试） | 0 | — | ⏳ PENDING | 🔴 是 |
| qa（过程审计） | 0 | — | ⏳ PENDING | 🔴 是 |
