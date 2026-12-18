# AAF-134 开发记录

执行者：AI/developer-service

## 后端第一步：建表与文档查询演示

✅ 2026-12-14 — developer-service（技术任务编号待 tasks.md 建立后补）

- v700 建齐真理层四表与投影层六表
- 引擎落 framework engine.document，JDBC 写入
- 内置文档启动入库，先类型后实例
- graph outbox 投影 Neo4j：文档节点与 CONTAINS
- GraphQL sdocDoc 演示 PG 快照、反查与图组合树

> **问题**：设计「按顺序切分保证插入或删除一项只影响一条分段路径」不成立。按位置每 5 个一段，在开头插入一项会使其后所有分段内容改变，影响的是该项之后的全部分段（约 N/5 个），复用只在插入点之前成立。要做到只影响一条路径，需按内容定义分段边界（如以子项哈希决定切点，Prolly Tree 做法）。本步按设计实现位置切分，请 architect 评估。

> **问题**：内置类型文档缺「组件」「模块」「应用」「类型」四个类型名（widgets、modules、views 的 typeName 与 types 目录不对应），这些文档 type_id 为空，启动日志告警。uk_sdoc_node_def 以 (type_id, def_key) 唯一，type_id 为空时不约束定义键唯一。
> **已处理**：四个类型文档直接以 Markdown 补齐（types/widget.md、module.md、app.md、type.md）；内置文档改以 Markdown 为唯一来源，前端 data/ 冻结。

> **问题**：examples 文件夹 contains 了示例演示（samples/ 不入库），该关系入表但组合树中不返回。

## 实现决策

- 存取用 JdbcTemplate，不建 JPA 实体与 Repository（design 类结构列了 DocHead 等实体）：表含 BYTEA[]、JSONB、varchar 数组与部分索引，版本、对象、投影都整行写入，沿用知识库引擎 `TrustedKnowledgeStore` 的做法；sdoc_doc、sdoc_doc_user 仍带齐 BaseEntity 列，以后可改为实体。
- 写入入口为 `DocVersionWriter.write(DocVersionWrite)`，是 `DocEngine.saveVersion` 的引擎内核；`DocEngine` 接口（鉴权、基线冲突、幂等、使用方回调、提案）未建，随保存任务补齐。
- 审计列：可变真理表带完整 BaseEntity 列；sdoc_object、sdoc_version 不可变，只记 create_time（版本另有作者）；投影表可重建，不带审计与软删除列，sdoc_snapshot 补 update_time。真理表不加枚举 CHECK（种类、来源等以后可扩展，避免改真理层结构）；outbox 加状态与事件 CHECK。
- sdoc_outbox 比设计多一列 `available_time`：失败退避与处理中租约（PROCESSING 租约到期可被重新领取，节点中途退出不会卡死）。
- 规范化 JSON：键排序、无空白、RFC 8785 字符串转义；数字未完整实现 ECMAScript 序列化（非整数浮点用 Double.toString），哈希只在后端算与比对，前端同算哈希时需补齐。哈希输入为 `{kind, body, children}` 的规范化 JSON。
- 对象拆分细节：单元表形态按单元树先序，未挂在树上的单元排在其后，最后为 relations；视图对象 body 为 `{key, data}`，分页视图的 data 去掉 pages，页为子对象；没有内容层时为空 `json` 对象。
- contains 项支持 uid 字符串（SOFT）与 `{doc, version}`（HARD）；关系 uid 为 `contains|父 uid|子 uid` 的名字型 UUID（v3）。包含深度按边数计：向上最长链 + 向下最长链 ≤ 5。
- def_key 只对 widget、plugin、template 取 content.key 或 content.app.key。
- JSON 标量自实现（`config/GraphQlJsonScalarConfig`），不引入 graphql-java-extended-scalars；sdoc.graphqls 用 `extend type Query`，因 movie.graphqls 已定义 Query。
- SdocCompositionNode 比任务约定多 `parentUid`，供客户端拼树。

## 注意事项

- 未实现：DocAssembler（读历史版本）、DocValidator、单元行与字段索引投影、全文检索、`sdocDoc` 记最近打开、GraphQL 错误码映射（`extensions.code`）、文件中已删除的内置文档标记 TRASHED、其余关系类型与 DERIVED_FROM / OF_TYPE 边。
- 内置文档只在 revision 变大时追加版本；只改正文不改 revision 不入库（正文本就不入库）。
- Neo4j 不可用时投影暂停、每分钟探测，outbox 失败退避 1、2、4… 分钟，8 次后 DEAD；组合树查询此时报错，其余接口不受影响。
- 按开发阶段例外未编译、未运行测试。

> **调整**：版本根对象 `doc` 的 body 加入文档身份（uid、shortCode、kind、typeName），版本自身即完整文档，为以后自建 DSL 无损表示做准备；文档本体与库中状态的划分见 document-tech.md「文档本体与库中状态」。

## 文档引擎核心单元测试

✅ 12-14 — developer-service

- 补 DocCanonicalJson、DocObjectWriter.split、DocLinkExtractor、SdocBuiltinParser 单测
- 包含判定用 mock JdbcTemplate，只测参数与结果处理
- 未改被测代码；按开发阶段例外未编译、未运行

> **问题**：设计「标识」表定 sdoc_link.uid 为 UUIDv7，实现为名字型 UUID（v3）；视图 body 设计为 `{key, design, tracks}` 平铺，实现为 `{key, data}`；YAML 语法错误时异常不含文件路径。请 architect 评估。

> **已处理（协调者）**：document-tech.md 按实现修正关系 uid（抽取的关系用名字型 UUID）、content 与 view 的 body 形状；深度口径定为按包含边计，至多 5 条边，同步改注释与文档；SdocBuiltinParser 的 YAML 错误带文件路径、空代码块报错；超限提示不再出现「上 null 层」。

> **问题（已修）**：dev 开启 `clean-on-start` 清库时只删知识库节点，不删文档图；PG 重建后版本号从 1 起，Neo4j 旧节点的 projectedVersionNo 更大，投影被跳过，图不再更新。FlywayCleanConfig 增加删除 `:SdocNode`；Neo4j 主标签由 `:Node` 改为 `:SdocNode`（与知识库共用单库，避免混淆），约束与索引名同步加 `sdoc_` 前缀。

> **启动验证（12-14）**：v700 已执行；入库 102 份、版本 102、对象 318（doc 102、meta 102、json 95、unit 8、page 3 等）、快照 102、节点 102、contains 78；版本根对象均含身份。问题：① 13 份类型文档 type_id 为空——类型文档按路径入库，「类型」本身（types/type.md）排在后面，已改为「类型的类型」最先入库（清库重建后生效）；② GraphQL 中带 `@PreAuthorize` 的字段（sdocDoc、示例 searchMovies）一律 HTTP 403，同一令牌访问 REST 正常，判断为安全上下文未传入 GraphQL 执行线程，待引入 Micrometer context-propagation 修复；③ Neo4j 未启动，outbox 102 条 PENDING，启动 Neo4j 后自动探测恢复，无需重启。

> **启动验证（12-14 二次）**：403 实因 mock 令牌过滤器不处理异步二次分派，`MockTokenFilter` 覆写 `shouldNotFilterAsyncDispatch` 后 `sdocDoc` 正常；Neo4j 投影 102 份完成，组合树展开至 3 层；`t-type` 自指类型生效。

## 类型推导与简化权限

✅ 12-14 — 协调者

- `SdocDoc.type`：类型沿 extends 合并，带 lineage
- 新增类型「文档」t-doc，补 welcome、coming-soon
- 种子 v701 注册 sdoc:doc 五个权限码
- sdocDoc 加 L1 读权限；canRead 加组织与工作区
- 完整权限方案记入 document-tech「权限」

## 文档列表 sdocDocs

✅ 12-14 — 协调者

- 新增 sdocDocs：分区、类型含子类型、上级、标签
- 读取统一经 SdocDocQuery，权限条件写进 SQL
- sdocDoc 记本人最近打开（sdoc_doc_user）
- SdocDoc 补 status、updatedAt、favorite、inInbox

> **问题**：内置 welcome.md 的 front matter 含 `favorite: true`，被写进文档本体；收藏是每人状态，应只在 sdoc_doc_user。待清理内置 md 与解析器。

## 前端读路径切 GraphQL

✅ 12-14 — developer-webui

- graphqlRequest 经 backendClient，复用认证与刷新
- 新增 graphqlDocResolver，替换 localDocResolver
- 写方法 reject「保存接口开发中（AAF-134）」
- 类型判断改用 type.lineage（SDOC_TYPE_CODES）
- 按开发阶段例外未编译、未运行

> **问题**：backendClient 请求拦截器在组织/工作区为 `all` 时只放行 GET 与仪表盘取数，POST /graphql 会被拒（403「聚合范围仅支持读取」），sdoc 在聚合范围下不可用，待协调者评估是否放行 GraphQL 查询。

## 座舱加载请求瘦身

✅ 12-14 — developer-webui

- 分摘要、完整两套字段，摘要不取快照
- 同批单篇读取合并为一次 refs 查询
- 模块、视图定义各一次全量，select 按键取
- 画板显示文档时调 markSdocDocOpened
- 按开发阶段例外未编译、未运行

> **问题**：导航中的应用项仍需完整文档取入口地址（content.app.href），可考虑由投影层提供或由 listApps 带 uid 后复用。

## 前端缓存第一步

✅ 12-14 — developer-webui

- 定义类查询会话内不过期、不回收
- 用户文档与列表保鲜 30 秒，切窗重取
- 单篇按 builtin 定保鲜，摘要补 builtin
- 画板菜单加「刷新」（useRefreshSdocDoc）
- 按开发阶段例外未编译、未运行

## 导航应用项去单读

✅ 12-14 — developer-webui

- SdocApp 加 uid，toApp 填文档 uid
- 导航应用入口改取 useSdocApps，按 uid 对应
- 合并器改 10ms 窗口，跨提交读取可合并
- 代价：每批首个读取最多晚 10ms
- 按开发阶段例外未编译、未运行

## 示例入库与复制

✅ 12-14 — 协调者

- 示例演示移至 examples/，随内置入库
- 新增 copySdocDoc：复制为本人私有文档
- DocVersionWrite 加 derivedFromId；common 加 UuidV7
- GraphQL 业务异常映射 extensions.code
- 定义文档、垃圾箱文档不可复制

## 前端「复制为我的文档」

✅ 12-14 — developer-webui

- DocResolver 加 copyDoc，取完整字段
- useCopySdocDoc 写缓存，失效列表、统计、标签
- 画板菜单加该项，定义与垃圾箱文档隐藏
- 子文档读不到时显示「文档不存在或无权读取」
- 按开发阶段例外未编译、未运行

## 写入接口

✅ 12-14 — 协调者

- 新增 SdocDocWriteService：新建、副本、保存、垃圾箱、删除、收藏
- 保存校验基线版本，冲突返回 CONFLICT；幂等键防重
- DocVersionWrite 加 idempotencyKey；复制服务并入
- 彻底删除软删并发图投影 DELETE
- 投影器按 id 取已删文档 uid

> **未做**：内容按类型 schema 校验（DocValidator）、新建写 OWNER 关系、使用方回调。

## 前端写路径接入

✅ 12-14 — developer-webui

- 保存与改内容走 saveSdocVersion，基线取缓存
- 新建走 createSdocDocs，导入 IMPORT、模板 TEMPLATE
- 加垃圾箱、恢复、彻底删除、收藏、收集箱 hook
- 删恢复默认；内置文档源码只读，提示创建副本
- 冲突提示刷新；保存后只失效相关查询

> **注意**：按开发阶段例外未编译、未运行。

> **已修**：元数据丢键——metaOf 改以快照原样 docMeta 为底再盖映射字段，保存须完整基线。

## 垃圾箱可打开与导航打开方式

✅ 12-14 — developer-webui

- 导航项加 open：panel / board
- 垃圾箱导航项设 board，画板中可恢复
- 垃圾箱文档可只读打开，滚轮不再禁用
- 源码视图对垃圾箱文档只读并提示
- 演示时间线面板对垃圾箱文档隐藏

> **注意**：按开发阶段例外未编译、未运行；冻结的 data/nav.ts 未加 open（本地仓库仍按目录进面板）。

## 我的文档与模板产出类型

✅ 12-14 — 协调者

- 新分区 MINE：本人非内置文档，按更新排
- 新目录「我的文档」，入空间、导航与数据文档
- 目录类型 section 枚举加 mine
- 四个文档模板 creates 补类型「文档」
- 「我的文档」与「设置」列表显示类型徽标

> **注意**：按开发阶段例外未编译、未运行；冻结的 data/ 本地数据未加 mine。

## #13406 内容按类型校验（DocValidator）

✅ 12-14 — 协调者

- 引入 networknt json-schema-validator 3.0.9
- DocValidator：内容层、视图层按类型 schema 校验
- 新建与保存前校验，副本不校验
- 失败附 extensions.issues，至多 20 处
- 内置文档入库前全量校验，不合法即启动失败

> **注意**：按开发阶段例外未编译、未运行；现有内置 Markdown 是否全部合法待首次启动验证。

## #13407 版本历史（后端）

✅ 12-14 — 协调者

- DocAssembler：对象树拼回快照同形文档
- DocStore 增版本列表、单版本与对象树读取
- sdocVersions / sdocVersion，doc 按需拼装
- 拆分后拼回的往返单测

> **注意**：按开发阶段例外未编译、未运行；空 pages 数组拼回后丢失。

## #13407 版本历史（前端）

✅ 12-14 — developer-webui

- DocResolver 增版本列表与单版本读取
- 版本列表分页累加，单版本缓存不过期
- 保存与刷新时失效版本列表
- 前端逐行 diff：LCS，大文本退化前后缀
- 画板菜单「版本历史」右侧抽屉，只读比较

> **注意**：按开发阶段例外未编译、未运行。
