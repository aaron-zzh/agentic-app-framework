---
level: Practice
layer: Model
purpose: AAF-134 文档引擎后端与前端 GraphQL 接入的技术任务：已完成项、剩余项与验证状态
status: draft
version: 1.0.0
date: 2026-12-14
author: AaronZZH & Kiro
tags:
  - AAF-134
  - 文档引擎
  - 技术任务
related:
  - requirement.md
  - design.md
  - dev-log.md
  - ../../../design/sdoc/document-tech.md
---

# AAF-134 文档引擎与前端接入任务

## 任务约束

- 需求真理源：[requirement.md](requirement.md)；范围与决策：[design.md](design.md)；技术方案：[文档引擎技术方案](../../../design/sdoc/document-tech.md)。
- 开发阶段例外（2026-12-13 人类确认）：不编译、不测试、不 lint，所有「已完成」均为静态核对，动态验证改为人工测试；除 v700、v701 外不新增 SQL。
- PostgreSQL 为真理源与读写主库，Neo4j 为可重建投影；内置文档以 `sdoc/builtin/` 下的 Markdown 为唯一来源。
- 不加兼容层：前端读写只走 GraphQL，不回退到冻结的 `features/sdoc/data/`。

## 技术任务

### #13401 存储与内置文档入库

- **状态**：✅ 已完成（2026-12-14）
- v700 建真理层（`sdoc_doc`、`sdoc_object`、`sdoc_version`、`sdoc_doc_user`）与投影层（快照、节点、关系、字段索引、投影进度、outbox）。
- 引擎 `DocObjectWriter`、`DocLinkExtractor`、`DocVersionWriter`、`DocStore`；`DocGraphProjector` 经 outbox 投影到 Neo4j（`:SdocNode`、`CONTAINS`）。
- `SdocBuiltinLoader` 启动时按 revision 入库，类型文档先入（类型的类型最先）；示例演示移至 `examples/` 入库，`samples/` 不入库。
- 新增类型「文档」`t-doc`，内置文档全部有类型。

### #13402 读取接口与类型推导

- **状态**：✅ 已完成（2026-12-14）
- `sdocDoc`、`sdocDocs`（分区、类型含子类型、上级文档、标签、`refs` 批量），全部读取经 `SdocDocQuery`，权限条件写进 SQL。
- `SdocDoc` 摘要字段读 `sdoc_node`；`doc`、`type` 用 `@BatchMapping` 按批加载；`type` 沿 `extends` 合并继承并给出 `lineage`。
- `markSdocDocOpened` 单独记录打开，读取不记。

### #13403 权限（简化版）

- **状态**：✅ 已完成（2026-12-14）
- 种子 v701 注册 `sdoc:doc:read/create/update/delete/share` 并绑定角色；GraphQL 方法上 `hasPermission(null, …)`。
- 读：SYSTEM 人人可读，其余按组织、工作区、所有者与可见性；写：只允许所有者，内置文档拒绝。
- 完整方案（L2 分享、L4 策略、字段级 `access`）见 document-tech「权限」，分步落地。

### #13404 写入接口

- **状态**：✅ 已完成（2026-12-14）
- `SdocDocWriteService`：`createSdocDocs`、`copySdocDoc`（界面「创建副本」）、`saveSdocVersion`（基线版本号冲突返回 CONFLICT、幂等键防重）、`trash/restore/deleteSdocDocs`、`setSdocDocUserState`。
- GraphQL 业务异常经 `GraphQlBusinessExceptionResolver` 映射为 `errors[].extensions.code`。
- 彻底删除为软删除并发图投影 DELETE；投影器能取到已删除文档的 uid。

### #13405 前端切换到 GraphQL

- **状态**：✅ 已完成（2026-12-14）
- `graphqlDocResolver` 取代本地解析器；GraphQL 请求复用 `backendClient` 的认证、组织头与 401 刷新。
- 单篇读取按 10ms 窗口合并为 `refs` 批量请求；摘要与完整两档字段；定义列表各取一次；按类别设置保鲜时间，画板菜单「刷新」。
- 类型判断改用 `type.lineage` 与 `SDOC_TYPE_CODES`，不按中文类型名。
- 写路径接入：保存（冲突提示刷新）、新建、创建副本、垃圾箱、恢复、彻底删除、收藏、收集箱；内置文档与垃圾箱文档只读。
- 导航入口 `open: panel | board`，垃圾箱在画板打开；全局事件 SSE 重连改为指数退避。

### #13406 内容按类型校验（DocValidator）

- **优先级**：P0
- **状态**：✅ 已完成（未编译、未运行）
- 保存与新建时按类型文档的 `contentSchema` / `layoutsSchema` 校验，失败返回 BAD_REQUEST 并附字段级问题（`extensions.issues`）。校验库 networknt json-schema-validator 3.0.9（Jackson 3）；创建副本不校验；内置文档入库前按文件中的类型校验，不合法即启动失败。

### #13407 版本历史读取

- **优先级**：P1
- **状态**：✅ 已完成（未编译、未运行）
- `sdocVersions(ref, first, offset)`、`sdocVersion(ref, versionNo)`：按对象树还原历史版本（DocAssembler）；前端版本列表与对比（画板菜单「版本历史」）。未做：恢复为新版本、素材解析与被引文档摘要。

### #13408 分享与关系权限

- **优先级**：P1
- **状态**：⏳ 待开发
- 新建时写 OWNER 关系；`shareSdocDoc` 写 EDITOR / VIEWER；单篇读取以 `can_read` 兜底，「与我共享」分区；L4 策略接入 `AuthorizationService`。

### #13409 拆为子文档与并入父文档

- **优先级**：P2
- **状态**：⏳ 待开发
- 指令 `doc.extract` / `doc.inline`（document-engine「拆为子文档与并入父文档」）：同一事务保存父文档新版本与子文档新建或移入垃圾箱，引用改写，包含深度与无环照常校验。

### #13410 单元行与字段索引投影

- **优先级**：P2
- **状态**：⏳ 待开发
- `sdoc_node` 单元行与 `sdoc_field_index`：按类型字段的 `indexed` 写入，用于筛选、排序与全文检索。

### #13411 清理冻结的前端数据

- **优先级**：P1
- **状态**：⏳ 待开发
- 把 `graphql-doc-resolver` 等仍引用的类型与常量（`SdocDocSummary`、`SDOC_SAMPLE_LEARNING`、`COCKPIT_STRUCTURE_UID` 等）迁出 `features/sdoc/data/`，再删除 `data/` 与 `local-repo`；`builtin-docs.test.ts` 改为只比对 Markdown 与 zod。

## 遗留问题

- 内置 `welcome.md` 等的 front matter 含 `favorite`，进入了文档本体；写入时已按状态键剔除，需清理 Markdown 与解析器。
- 内置文档在编辑模式下仍显示演示时间线面板，修改会被后端拒绝；应与其他只读入口统一隐藏。
- 「全部组织」聚合范围下 GraphQL POST 被前端拦截器拒绝，sdoc 不可用；需按查询与变更区分后放行。
- 全局事件 SSE：令牌刷新失败后是否跳转登录页未核实；「连上即断」时仍约每秒重连。
- 服务端组件与流式加载暂不做，接入步骤见 [Sense-UI 技术方案 · 服务端组件与流式加载](../../../design/sdoc/sense-ui-tech.md#服务端组件与流式加载)。

## 评审状态

| 阶段 | 状态 |
|------|------|
| 编译与单元测试 | ⏳ 未执行（开发阶段例外，已写单测未运行） |
| 人工联调 | 🟡 进行中：读取、批量请求、垃圾箱已联调；写入待验证 |
| architect（代码审查） | ⏳ PENDING |
| tester（验收测试） | ⏳ PENDING |
| qa（过程审计） | ⏳ PENDING |
