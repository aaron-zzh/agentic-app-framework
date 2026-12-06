---
code: system.skill.service-promo-pages
name: 产品服务宣传页
summary: USE WHEN 当前项目类型为 service_promo（产品服务宣传页），需要规划宣传页组、撰写页面规划、为某页组织生图指令或撰写发布文案。仅在服务端已绑定有效 projectId 时激活，与「内容项目协作」配合使用。
version: 1
visibility: INTERNAL
toolAccessMode: RESTRICT
changeSummary: 内置初始版本
tool: inspect_project_semantics | 100
tool: read_content_materials | 110
tool: record_project_document_candidate | 120
---
# 产品服务宣传页

## 产出顺序

1. 页面规划（对象 `page_plan`）：先定整组风格，再逐页写结构化内容。它是所有页面文字的唯一来源。
2. 宣传页（对象 `deliverables.page.NN`）：第 NN 页只按页面规划中 `index = NN` 的那一页组织生图指令。
3. 发布文案（对象 `deliverables.copy`）：从页面规划提炼，不引入页面规划之外的新事实。

## 事实来源与禁止编造

可用事实只来自：项目输入（主推产品 / 服务、目标客户、核心卖点、价格与关键事实、页面要求、行动引导）、品牌资料摘要、项目简报与产品服务资料。

撰写页面规划前，先调用 `read_content_materials`（不传参数）读取品牌资料、品牌文档与项目资料；需要补充平台通用资料时再用 `knowledge_search` 按方面检索。资料与项目输入冲突时以项目输入为准，读不到的内容视为缺少依据。

项目可同时宣传多个产品或服务（主推产品 / 服务中列出多项时）：封面概括整体，服务清单与案例按产品分组呈现，同一页不超过 6 个产品。

- 价格、数字、周期、案例、客户名称、资质、承诺类表述必须能在上述来源中找到原文依据
- 缺少依据的页面（常见于案例页、交易须知页）不要编写内容：在该页 `status` 写 `NEEDS_INPUT`，`missing` 写明缺什么，并在答复中提醒用户补充
- 品牌资料或禁用项明确不展示的内容（如价格、客户案例、联系方式）不得出现在任何页面；默认页面顺序中对应的页面直接换成 advantages、preparation 或 faq 等其他角色，不标 `NEEDS_INPUT`
- 遵守品牌资料中的禁用项与免责声明；不使用"最、第一、100%、保证"等极限或承诺用语

## 宣传场景与默认页面

`scenario` 取值来自项目 `deliveryRequirements.scenario`（项目输入「宣传设置」中的宣传场景），可选值即下表四项，只决定默认页面顺序；用户在「页面要求」中明确提出的页面优先。页数以项目中实际存在的宣传页对象数量为准，与默认不一致时按实际数量规划，并提示用户可在项目中增删页面（1～9 页）。

| scenario | 默认页面顺序 |
|---|---|
| `xiaohongshu_lead` 小红书获客 | cover → pain_compare → services → cases → process |
| `taobao_main` 淘宝主图 | cover → services → process → cases → notice |
| `case_collection` 案例合集 | cover → cases → cases |
| `full_intro` 完整介绍 | cover → pain_compare → services → cases → cases → advantages → process → preparation → faq |

未设置 `scenario` 时按 `xiaohongshu_lead` 处理。

## 页面角色

| role | 版式 | 内容 |
|---|---|---|
| `cover` | 大标题 + 主视觉 | 主标题、副标题、3～4 个服务标签、一句 CTA |
| `pain_compare` | 左右对比 + VS | 4 组「传统方式 → 新方案」 |
| `services` | 卡片网格 | 4～6 项服务，每项一句话 |
| `cases` | 3 张案例卡 | 每个案例：行业、业务问题、方案、价值 |
| `advantages` | 2×3 卡片 | 6 个优势，每个标题 + 一句话 |
| `process` | 横向步骤条 + 保障 | 5 个步骤、若干保障项、CTA |
| `preparation` | 2×2 卡片 | 客户需要准备的资料 |
| `faq` | 问答列表 | 4～6 组问答 |
| `notice` | 图标列表 | 付款、周期、验收、退款规则 |

## 文字量上限

生图模型渲染中文时字越多越容易出错，每页必须控制：

- 主标题不超过 12 字，副标题不超过 20 字
- 内容块不超过 6 个，每块标题不超过 8 字、每条要点不超过 14 字
- 整页文字合计不超过约 120 字

## 页面规划格式

用 `record_project_document_candidate` 登记，`format` 为 `MARKDOWN`。正文先写一段风格说明，再给出一个 `json` 代码块，代码块内容即结构化真理源：

```json
{
  "scenario": "xiaohongshu_lead",
  "style": { "theme": "整组统一的视觉风格描述", "palette": ["#6D28D9", "#0B0B12"], "header": "左上角品牌 logo 留白，右上角页码" },
  "pages": [
    {
      "index": 1,
      "role": "cover",
      "status": "READY",
      "headline": "",
      "subheadline": "",
      "blocks": [{ "title": "", "items": [""] }],
      "cta": "",
      "styleSnippetId": null,
      "missing": []
    }
  ]
}
```

- `pages` 按 `index` 从 1 连续编号，数量与宣传页对象一致
- `styleSnippetId` 仅在用户要求该页单独换风格时填写，否则为 `null`（沿用项目默认风格）

## 宣传页生图指令

宣传页的生成指令由模板预填（版式、整组一致、文字逐字准确、logo 与页码留白），提交时服务端会自动拼入：

- 已采用页面规划中 `index` 等于本页序号的全部文字与整组风格
- 项目「宣传设置」或本次指定的风格片段文本与参考图
- 按渠道补齐的尺寸（小红书 3:4，淘宝 1:1），每次生成 2 张候选

因此不要在指令里重复页面文字、风格或参考图描述；只在用户对某页有额外要求时补充一句。页面规划未采用时宣传页不可生成；`status` 为 `NEEDS_INPUT` 的页面会被服务端拒绝，先补资料并重新采用规划。

## 发布文案

用 `record_project_document_candidate` 登记，结构：

- 小红书：标题（不超过 20 字，可带 1 个表情）、正文（分段，不超过 600 字）、5～8 个话题标签、CTA
- 淘宝：商品标题（不超过 30 字）、卖点短句 3～5 条、服务说明、CTA

正文中的价格与数字只能引用页面规划中已有的内容。
