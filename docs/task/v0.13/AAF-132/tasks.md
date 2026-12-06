---
level: Practice
layer: Model
purpose: AAF-132 AIGC 项目模板简化与通用化的技术任务
status: draft
version: 1.0.0
date: 2026-12-05
author: AaronZZH & Kiro
---

# 技术任务：AIGC 项目模板简化与通用化（AAF-132）

目标：有无品牌资料走同一流程，人工节点只保留选模板、提供资料、创建并开始、确认规划、完成交付；模板行为由蓝图声明驱动，不按对象类型或模板写死。

确认门键词汇（`AigcConfirmationGateKeys` 唯一定义）：已声明 actionKey、`<槽位>.adopt`、`<槽位>.publish`、`project.archive`、`project.complete`。未设 `<槽位>.adopt` 的蓝图槽位默认采用首个候选。

## 第一批

1. ✅ #13201 修复确认门键校验与种子解析
   - 门键改按词汇校验，原规则要求门键必须是动作键，所有目录模板创建项目失败
   - 初始化字段布尔开关可省略；动作目标按槽位模板校验，`defaultCount=0` 槽位不再误报
   - 宣传页门键 `concept.adopt` 改为 `pagePlan.adopt`；`CatalogBlueprintSeedSnapshotTest` 覆盖全部内置蓝图
2. ✅ #13202 项目资料替代品牌资料
   - `read_content_materials` 新建阶段接受 `brandProfileVersionId`、`documentVersionIds`、`documentIds`，至少一项，文档逐个校验权限
   - 创建表单：品牌并入「项目资料」区，资料多选与就地新建，任一资料变化防抖补全，提交前自动补全，名称由介绍派生，无品牌时取模板首个风格
3. ✅ #13203 减少生成人工步骤
   - 创建后自动生成规划；确认规划后自动生成全部交付物，409 重试
   - 候选自动采用（`AUTO_DEFAULT`），替换默认采用无需理由；对象版本返回 `decisionMode`
   - 「完成交付」一键串起评估、冻结、提交审核、批准审核、收录作品、完成项目
4. ✅ #13204 模板通用化第一批
   - 删除 `autoAdoptActionKeys`，默认采用由 `<槽位>.adopt` 门推导
   - 7 个通用模板补创意方向、图片、文案指令；删除未使用的种子列
   - 动作列表与适用对象类型由项目快照推导，修复 `image.highlight_generate` 不可执行
   - 按页摘取改为 `inputPreset.pagePlanExcerpt` 显式开启
   - 前端一键生成按 `semanticRole` 分阶段，提示文案用对象名

## 第二批

5. ✅ #13205 按依赖分批推进一键生成
   - 下一批 = 依赖均已采用、自身未采用、有默认动作与指令的对象；有 `.adopt` 门停下等待确认，否则自动进入下一批
   - 覆盖博客 topic→outline→article→cover、合成海报依赖图片、配音依赖文案
   - 生成提议面板残留的「全部页面与文案」文案通用化
6. ✅ #13206 风格选择通用化
   - 内置风格片段改为视觉类模板共享，视觉类通用模板加风格下拉
7. ✅ #13207 初始化字段复用
   - 平台基础字段模板 + 蓝图覆盖项（label、description、required、selects、validation）
8. ✅ #13208 无需审核的交付
   - 后端 `reviewRequired=false` 或 `reviewMode=NONE` 时冻结后直接进入交付、收录作品不要求已批准审核
   - 前端「完成交付」按审核策略裁剪步骤
9. ✅ #13209 同批生成目标上下文校验放宽
   - `resolveApprovedTarget` 用当前项目版本与图谱修订重算上下文摘要，同批前一目标执行或产出候选后，后续目标即 409，一批实际只能成功一个
   - 上下文摘要只锚定项目、配置快照与目标键；确认时版本一致由 approve 的 CAS 保证，执行时依赖由 readiness 保证
   - 新建项目 `generationMode` 默认 `auto`，助理在已确认集合内连续推进，manual 下每次只提交一个目标

<!-- 状态标记：[ ] 待开始 | ⏳ 进行中 | ✅ 已完成 | ❌ 已取消 | 🚫 阻塞中 -->
