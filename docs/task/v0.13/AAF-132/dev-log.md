# 开发记录：AIGC 项目模板简化与通用化（AAF-132）

执行者：AI/developer-service、AI/developer-webui，协调者 Kiro

## #13201 修复确认门键校验与种子解析

✅ 2026-12-05 — developer-service

- 门键按词汇校验，HEAD 上测试复现全部模板被拒
- 初始化布尔字段可省略，缺省 false
- 宣传页门键改 `pagePlan.adopt`
- 数字人蓝图发布策略改 NONE

## #13202 项目资料替代品牌资料

✅ 2026-12-05 — developer-service、developer-webui

- 读资料工具新建阶段支持文档参数
- 品牌并入资料区，防抖自动补全
- 提交前自动补全，名称可派生

## #13203 减少生成人工步骤

✅ 2026-12-05 — developer-service、developer-webui

- 创建后自动生成规划
- 确认规划后自动生成交付物
- 候选默认采用，替换免填理由
- 完成交付一键六步

> 完成项目要求已收录作品，故一键流程含「收录作品」一步。

## #13204 模板通用化第一批

✅ 2026-12-05 — developer-service、developer-webui

- 默认采用由 `.adopt` 门推导
- 通用模板补生成指令
- 动作元数据由快照推导
- 按页摘取显式开启
- 前端按语义角色分阶段

> 后端无需审核的交付路径缺失，前端暂保留固定六步，见 #13208。

## #13205～#13208 第二批前端

✅ 2026-12-05 — developer-webui

- 一键生成按 readiness 分批，会话按项目存
- 删两阶段预置、planConfirm 与 409 重试
- 风格按分类查，默认按内置编码匹配
- 创建表单读 effectiveProjectInitialization
- 免审交付四步，已采用可选项默认纳入

> **沉淀**：Task 事件无 projectId，按 currentTask.taskId 匹配失效 progress，10 秒兜底轮询。

## #13207 初始化字段复用

⏳ 2026-12-06 — developer-service（前端待接入）

- 新增平台基础字段目录，12 键单点定义
- 蓝图 fields 只写键与差异覆盖项
- 编译器合并覆盖，TEXT↔TEXTAREA 外不可改类型
- 蓝图 VO 新增 `effectiveProjectInitialization`
- 种子改写，金样测试逐项一致

## #13206 风格选择通用化（后端）

⏳ 2026-12-06 — developer-service（前端待接入）

- 宣传页 4 风格不再绑定项目类型
- 片段 VO 新增 `builtinCode`
- 宣传页下拉 `default` 声明内置编码
- 7 通用模板加风格下拉，关 AI 补全

> 内置片段在种子与 Listener 两处定义，未合并，待登记改进意见。

## #13208 无需审核的交付（后端）

⏳ 2026-12-06 — developer-service（前端待接入）

- 审核判定单点读冻结快照
- reviewMode 缺省随 reviewRequired
- 免审冻结即进入 DELIVERING，送审拒绝
- 改名 `requireDeliverableManifest`，3 处同步
- 冲突组合于发布与快照校验拒绝

## #13205 按依赖分批推进一键生成（后端/种子）

⏳ 2026-12-06 — developer-service（前端由 developer-webui 并行）

- 博客删选题、来源槽位及关系
- 提纲改依赖项目简介，正文只依赖提纲
- 提纲、正文、封面、合成海报、配音补指令
- 文本目标由 Task 模型经读资料工具取项目文档

> **问题**：同批目标提交前，受控桥接按当前项目版本与图谱修订重算 Proposal 上下文摘要；同批前一目标绑定执行、登记候选或默认采用后摘要失配，后续目标 409。单测复现属实，未修，需另开任务。

## #13209 同批生成目标上下文校验放宽

✅ 2026-12-05 — 协调者 Kiro

- 上下文摘要去掉项目版本与图谱修订
- 确认仍由版本 CAS 把关
- 新建项目默认 auto 连续推进

> manual 模式下助理每次只提交一个目标，与一键分批推进冲突，故默认改 auto。按人类要求本任务未编译、未跑测试。
