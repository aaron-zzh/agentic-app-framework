---
level: Practice
layer: Model
purpose: 定义 AAF 不可违背的架构约束，作为代码实现和 AI 生成的硬性边界
status: published
version: 1.3.1
date: 2026-12-12
author: AaronZZH
changelog:
  - 2026-12-12 | v1.3.1 v700-v799 号段说明：文档引擎表与 sdoc 业务表统一用 sdoc_ 前缀
  - 2026-12-09 | v1.3.0 登记 asset 与 knowledge、scene3d 的模块边界及对应 ArchUnit 规则
  - 2026-12-06 | v1.2.0 登记智能文档 sdoc 模块边界、文档引擎实体归属、v700-v799 号段、文档引擎 ArchUnit 规则与 @aaf/sense-ui 前端包边界
scope:
  includes:
    - 依赖方向约束
    - 模块边界约束
    - 分层纪律约束
    - 数据库迁移版本号号段规划
gains:
  - 架构约束可被人和 AI 共同遵守和验证
---

# 架构约束规范

> 本文档定义 AAF 的架构硬约束。所有代码实现（人工或 AI 生成）必须遵守，违反即为架构缺陷。

## 依赖方向

```
aaf-api → aaf-framework → aaf-common
aaf-auto-dev → aaf-framework → aaf-common
```

- ❌ 禁止反向依赖（如 aaf-common 依赖 aaf-framework）
- ❌ 禁止 aaf-api 内不同业务包直接访问彼此的 entity/repository（通过事件或 service 接口解耦）
- ❌ 禁止业务包依赖 aaf-auto-dev

## 模块限制清单

| 模块 | 允许 | 禁止 |
|------|------|------|
| **aaf-dependencies** | 仅声明依赖版本（BOM） | ❌ 任何 Java 代码、❌ 任何运行时依赖 |
| **aaf-common** | 工具类、常量、异常定义、通用注解、第三方工具封装 | ❌ 业务逻辑、❌ Spring Bean 定义、❌ 数据库访问、❌ 依赖 framework/api/auto-dev |
| **aaf-framework** | AI/Agent/工作流/知识库/记忆等框架级能力、Spring 扩展；引擎可持有自身实体（如 memory、credit、prompt、document），其 DDL 放 aaf-api 并落在使用方模块号段 | ❌ 具体业务逻辑、❌ 依赖 aaf-api、❌ 依赖 aaf-auto-dev、❌ 业务实体 |
| **aaf-auto-dev** | 代码生成、分析、自进化相关能力 | ❌ 具体业务逻辑、❌ 依赖 aaf-api |
| **aaf-api** | 业务模块（按包隔离）、REST 控制器、启动类 | ❌ 跨业务包直接访问 entity/repository、❌ 框架级通用能力（应放 framework） |

## 分层纪律

业务模块内部分层：`controller/ → service/ → domain/`

- ❌ controller 禁止直接访问 domain/repository
- ❌ domain 层禁止依赖 Spring 框架注解（@Service、@Autowired 等）
- ❌ service 层禁止返回 Entity 给 controller（必须转为 VO/DTO）

## 模块边界

- 所有业务代码必须在 `aaf-api/module/` 下开发
- 包命名：`com.xuejiai.aaf.module.{name}`
- 每个业务包独立，不共享数据库表（跨包通过 service 接口或事件通信）
- 智能文档 `module.sdoc`（sdoc = 智能文档，仅用于代码）分 `doc`（文档业务）、`ui`（Sense-UI 组件目录与生成，原 `module.ui` 并入后删除）、`dsl`（Magic 指令校验与助理工具）三个子包；其他业务包只能通过 `framework.engine.document` 的 `DocEngine` / `DocConsumerPort` 接口使用文档引擎，禁止访问引擎 repository
- 前端共享包 `packages/sense-ui`（`@aaf/sense-ui`）禁止依赖 `apps/*`；`src/core` 与 `src/motion` 禁止导入 react、three
- 资产模块 `module.asset` 是 3D 模型的真理源，经 `KnowledgeDerivedDocumentApi` 向知识库写派生文档；`module.knowledge` 禁止依赖 `module.asset`
- `module.ai.scene3d` 只经 `module.asset.api.AssetSceneApi` 读取资产，按当前工作区 + 解析成功授权，不得使用 `runIgnoring` 绕过租户，也不得访问 asset 的 repository

## 决策树：一段逻辑放哪个模块？

```text
D1. 这段代码是否与具体业务无关（纯工具/通用能力）？
 ├─ 是 → D2
 └─ 否 → D4

D2. 是否依赖 Spring / 框架能力？
 ├─ 否 → 放 aaf-common（纯工具类、常量、异常定义）
 └─ 是 → D3

D3. 是否属于 AI/Agent/工作流/知识库等框架级能力？
 ├─ 是 → 放 aaf-framework
 └─ 否 → 放 aaf-common（通用 Spring 扩展，如自定义注解处理器）

D4. 是否属于 AI 自动开发（代码生成/分析/自进化）？
 ├─ 是 → 放 aaf-auto-dev
 └─ 否 → D5

D5. 是具体业务逻辑（用户、文档、聊天等）？
 └─ 是 → 放 aaf-api/module/{业务名}
```

## 决策树：一段逻辑放业务包的哪一层？

```text
L1. 这段代码是否直接处理 HTTP 请求/响应（参数校验、路由、返回格式）？
 ├─ 是 → 放 controller/
 └─ 否 → L2

L2. 是否是纯领域概念（实体、值对象、枚举、领域事件）？
 ├─ 是 → 放 domain/（禁止 Spring 注解）
 └─ 否 → L3

L3. 是否是数据访问（查询、持久化）？
 ├─ 是 → 放 repository/
 └─ 否 → L4

L4. 是否是对象转换（Entity ↔ VO/DTO）？
 ├─ 是 → 放 mapper/
 └─ 否 → 放 service/（业务编排、事务、跨实体协调）
```

## 决策树：跨业务包通信方式？

```text
C1. 调用方是否需要同步获取返回值？
 ├─ 是 → 通过目标包暴露的 Service 接口调用（注入 interface，不直接依赖实现）
 └─ 否 → C2

C2. 是否是"通知"性质（发生了某事，不关心谁处理）？
 └─ 是 → 发布领域事件（Spring ApplicationEvent），目标包监听处理
```

## 数据安全

- Entity 的 `password`、`secret` 等敏感字段必须标注 `@JsonIgnore`
- 禁止在日志中输出敏感信息
- 数据库连接信息禁止硬编码在代码中

## 数据库迁移版本号规划

Flyway 通过 `spring.flyway.locations`（`classpath:db/migration,classpath:db/seed[,classpath:db/testdata]`）扫描 `db/migration`（schema）与 `db/seed`（种子数据）两个目录，版本号（`v{N}`）是**跨目录全局单序列**——Flyway 按数值大小统一排序执行，不区分子目录、不区分 schema/seed，因此不能在两个目录下各自独立编号。

**历史号段（v1-v99，已固定，不再变动）**：v1-v10 为基础模块 schema，v11-v14 为早期 seed，v15-v16 为 workspace 相关迁移。混杂 schema/seed 是历史遗留，不追溯整理。

**模块号段（v100 起）**：从 v100 开始，每个新增业务板块独占一个百位号段，号段内该模块的 schema 变更与 seed 数据混合累加使用，不再按 migration/seed 分类：

| 号段 | 模块 | 备注 |
|------|------|------|
| v1-v99 | （历史遗留，混合） | 不再分配，不追溯整理 |
| v100-v199 | Entity Engine 资源视图 | 既有 v100-v106 资源定义，后续沿用本号段 |
| v200-v299 | Intelligent runtime | Assistant、canonical Task 与智能治理迁移 |
| v300-v399 | 通用设备层（device） | AAF-120；先于场景包执行；schema 放 `db/migration/`、seed 放 `db/seed/`；EntityDef 种子用 v100-v199 号段（`view/v110__device_entity_def.sql`） |
| v400-v499 | 养老业务模块（elder） | AAF-120；device 的首个场景包；EntityDef 种子用 v100-v199 号段（`view/v109__elder_entity_def.sql`） |
| v500-v599 | 回忆录模块（memoir） | 老人回忆录平台 P0，需求见 [P0 需求规格](../../prd/memoir/一期需求规格.md)；讲述者档案经服务接口复用 elder 模块，不跨包访问其表；EntityDef 种子用 v100-v199 号段 |
| v600-v699 | 资产模块（asset） | AAF-133；3D 模型等资产管理，经 `KnowledgeDerivedDocumentApi` 向知识库同步派生文档；EntityDef 种子用 v100-v199 号段（`view/v111__asset_entity_def.sql`） |
| v700-v799 | 智能文档（sdoc）与文档引擎 | AAF-134 起；`framework.engine.document` 的引擎表与 `module.sdoc` 业务表统一用 `sdoc_*` 前缀，共用本号段 |

**规则**：

- 新增业务板块首次需要迁移脚本时，向本表登记一个新的空闲百位号段（v200-299、v300-399……依次递增），不与已登记号段重叠
- 号段内文件命名不变：`v{N}__{描述}.sql`，`N` 必须落在该模块登记的号段范围内，按时间顺序递增，不跳号
- 单号段（100 个版本号）预期覆盖单个模块的全生命周期迭代；确有特殊情况用尽时，顺延登记下一个空闲号段，不影响其他模块
- 文件仍分别放在 `db/migration/`（schema）与 `db/seed/`（种子数据）目录下，号段只约束数字范围，不改变目录归属
- 号段登记只能由协调者更新本表；开发者发现号段冲突或需要新号段时，在 `dev-log.md` 中提出，不得自行分配

## ArchUnit 守护规则（待激活）

以下规则在 Maven 拆分完成 + P2.3 阶段激活 `LayeringTest.java`：

```java
// 智能层不直接访问数据库
noClasses().that().resideInPackage("..intelligent..")
    .should().accessClassesThat().resideInPackage("..repository..")

// 引擎层不调用智能层
noClasses().that().resideInPackage("..engine..")
    .should().accessClassesThat().resideInPackage("..intelligent..")

// common 无 Spring Bean
noClasses().that().resideInPackage("..common..")
    .should().beAnnotatedWith(Component.class)

// 文档引擎不依赖业务模块
noClasses().that().resideInPackage("..framework.engine.document..")
    .should().dependOnClassesThat().resideInPackage("..module..")

// 知识库不依赖资产模块（资产单向写派生文档）
noClasses().that().resideInPackage("..module.knowledge..")
    .should().dependOnClassesThat().resideInPackage("..module.asset..")

// 3D 场景只经 AssetSceneApi 读资产
noClasses().that().resideInPackage("..module.ai.scene3d..")
    .should().dependOnClassesThat().resideInPackage("..module.asset.repository..")
```
