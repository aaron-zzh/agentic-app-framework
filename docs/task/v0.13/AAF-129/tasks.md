---
level: Practice
layer: Model
purpose: AAF-129 角色绑定技能时工具授权一致性的技术任务
status: draft
version: 1.0.0
date: 2026-11-13
author: AaronZZH & Kiro
---

# 技术任务：角色绑定技能时工具授权一致性（AAF-129）

规则：角色已绑定技能的当前已批准版本中 `required=true` 的工具（INHERIT 技能除外）必须都在 `tool_whitelist` 内，否则保存被拒绝。技能声明不构成授权，运行时解析与 HITL 不变。开发阶段不新增 SQL，内置角色种子已满足校验。

## 任务列表

1. ✅ #12901 保存时校验技能必需工具
   - `SkillAccessQuery.requiredToolsByCodes`：批量读取必需工具
   - `RoleReferenceValidator.validate`：缺失时与现有违规合并报错"技能必需工具未授权：{skillKey}（缺少 a、b）"，覆盖系统/公开/私有角色全部保存入口
2. ✅ #12902 用户端编辑器绑定技能时自动补全白名单
   - `MyRoleEditorDialog.toggleSkill`：勾选技能时并入其必需工具；解绑不移除
3. ✅ #12903 协作画布技能数据改取角色库
   - `RoleLibraryVO.skills`：已绑定角色所用技能的名称、内置标记、声明工具，不受技能目录可见性过滤（INTERNAL 技能也返回）
   - 画布不再用 `/ai/skills/visible`，修复 INTERNAL 技能显示编码、被标为"我的"、工具从角色直连的问题；工具显示中文名

<!-- 状态标记：[ ] 待开始 | ⏳ 进行中 | ✅ 已完成 | ❌ 已取消 | 🚫 阻塞中 -->
