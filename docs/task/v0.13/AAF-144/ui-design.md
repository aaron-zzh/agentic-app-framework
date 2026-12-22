---
level: Practice
layer: Model
purpose: 审核台（#14418）的界面与交互设计：监控区「审核」页签的页卡条与工具栏、属性区按选中显示本页审核或课程设定与大纲、风险标签、状态、键盘与多端适配、组件拆分与状态归属
status: draft
version: 0.1.0
date: 2026-12-20
author: AaronZZH & Kiro
related:
  - course-review-design.md
  - design.md
  - tasks.md
  - ../AAF-145/design.md
  - ../../../design/sdoc/cockpit.md
  - ../../../design/ui/design-system.md
---

# 审核台 UI 设计（#14418）

依据 [课程设定、大纲先审与审核台](course-review-design.md)（12-20 已审核）。审核台不新开视图：监控区（底栏）加「审核」页签，属性区（右栏）按选中对象切换内容，主区域画板跟随选中页。本文只定界面与交互，数据结构、任务种类与门控规则以上游设计为准。

## 适用范围

| 条件 | 表现 |
|---|---|
| 焦点画板是在线演示（有无 `data.course` 都一样） | 监控区显示「审核」「任务」两个页签，默认「审核」；属性区为审核内容，未选中页时为课程设定表单（可为空，保存即写 `data.course`）与大纲（没有时「生成大纲」） |
| 其他文档或空画板 | 只有「任务」页签；属性区为文档属性 |

> 12-20 修订：审核台适用于所有演示，不再以 `data.course` 为前提；课程设定随时可在属性区填写、修改。

「剪辑」页签由 AAF-145 加在「审核」与「任务」之间，本故事只留位置，不画。

## 布局总览

```text
┌ 顶栏 ───────────────────────────────────────────────────────────────┐
├ 导航 ┬ 主区域：焦点画板（播放器，跳到选中页）          ┬ 属性区（右栏） ┤
│      │                                                 │ 选中页：本页审核 │
│      │                                                 │ 未选中：课程设定 │
│      │                                                 │        + 大纲    │
│      ├ 监控区（底栏）─────────────────────────────────┤                 │
│      │ [审核][任务]   《文档名》                    ✕ │                 │
│      │ 已通过 6/共 12 页 ▰▰▰▱▱ │只看有风险│全部通过(5) │                 │
│      │                   大纲：已确认 │确认大纲│生成视频│                 │
│      │ ┌──┐┌──┐┌──┐┌──┐┌──┐┌──┐┌──┐  ←横向滚动→      │                 │
│      │ │1 ✓││2 ○││3 ○││4 ✓││…  │                     │                 │
│      │ └──┘└──┘└──┘└──┘└──┘                          │                 │
└──────┴─────────────────────────────────────────────────┴─────────────────┘
```

- 监控区在「审核」页签时最小高度 200px（页签头 36 + 工具栏 36 + 页卡 112 + 内边距），用户拖得更低时页卡条内部滚动，不压缩卡片。
- 选中一张卡时，若属性区收起则自动展开（`setAsideOpen(true)`）；用户主动收起后，本次会话内不再自动展开。

## 监控区页签

改造 `monitor/CockpitMonitor.tsx` 的标题栏：左侧 `h2「监控」` 换成 `Tabs` + `TabsList variant="line"`，其后仍是焦点文档名与关闭按钮。

| 页签 | 内容 | 来源 |
|---|---|---|
| 审核 | `ReviewTab`（工具栏 + 页卡条） | 新增 |
| 任务 | 现有 `ActiveTaskList`，外包 `ScrollArea` | 原正文移入 |

- 默认页签：焦点文档满足「适用范围」第一行且本会话没为该文档选过页签时为「审核」，否则「任务」。用户点选后记入编辑会话（按文档 uid），切换焦点画板再切回来保持原选择；不持久化。
- 页签上的计数：「审核」后附待处理数小圆点（未通过且有风险的页数，0 时不显示）；「任务」后附进行中任务数。圆点用 `Badge variant="secondary"`，读屏文本写进 `aria-label`，如「审核，3 页待处理」。
- `TabsContent` 默认 `keepMounted`，页卡条滚动位置在切页签后保留。

## 「审核」页签

### 工具栏

一行，左组为进度与筛选，右组为流程按钮；宽度不足 640px 时右组以外的按钮收进「更多」`DropdownMenu`（触发器直接加 `buttonVariants` 类名，不套 `Button`）。

| 元素 | 组件 | 说明 |
|---|---|---|
| 进度 | 文字 + `Progress`（宽 96px，高 4px） | 「已通过 N / 共 M 页」：M 为有讲稿的页（12-20 确认），N 为 `isApproved` 为真的页；`aria-live="polite"` |
| 只看有风险 | `Switch` + `Label` | 后附有风险页数「只看有风险（4）」；开启后页卡条只列 `risks.length > 0` 的页 |
| 全部通过（无风险的页） | `Button variant="outline" size="sm"` | 文案带数量「全部通过（无风险 5 页）」；范围：有讲稿、无风险、未通过、没有进行中任务的页；一次文档写入；完成后 toast「已通过 5 页」 |
| 大纲状态 | `Badge` | 未生成 / 生成中（转圈）/ 草稿 / 已确认 / 生成失败 |
| 确认大纲 | `Button variant="outline" size="sm"` | 见下表 |
| 生成视频 | `Button size="sm"`（主按钮） | 见下表 |

不可用时按钮保持可聚焦（`aria-disabled` 而非 `disabled`），悬停或聚焦时 `Tooltip` 说明原因，读屏经 `aria-describedby` 读到同一句。

「全部通过」不可用：

| 条件 | 提示 |
|---|---|
| 符合范围的页为 0 | 没有可直接通过的页：无风险的页都已通过 |
| 讲稿任务进行中且涉及全部页 | 讲稿生成中，完成后再通过 |

「确认大纲」：

| 大纲状态 | 按钮 | 点击 |
|---|---|---|
| 未生成 | 改为「生成大纲」 | 提交 `OUTLINE` 任务 |
| 生成中 | 不可用，转圈 | — |
| 生成失败 | 改为「重试大纲」 | `useRetrySdocJob` |
| 草稿 | 「确认大纲」 | `ConfirmDialog`：「确认后按大纲起草讲稿，手动修改过的页不覆盖」；确认后写 `outline.status = approved` 并提交讲稿任务（停点与 `next` 由 #14419 决定） |
| 已确认 | 隐藏按钮，只留「已确认」徽标 | 大纲任一项被修改后回到草稿，按钮重新出现 |

「生成视频」不可用（按顺序取第一条作为提示；12-20 修订三：原名「生成课程」，不再要求大纲存在或已确认）：

| 条件 | 提示 |
|---|---|
| 没有已通过的页 | 还没有通过的页 |
| 讲稿、配音或数字人任务进行中 | 任务进行中，完成后再生成 |
| 已通过的页都已配音（开启数字人时还须已生成数字人且未过期） | 通过的页都已生成 |
| 开启了数字人但没有选讲解数字人 | 先在课程设定中选择讲解数字人 |

点击后 `ConfirmDialog` 显示扣费前确认：「N 页待生成配音与数字人，预计 X 秒、约 Y 积分」（未开启数字人时为「N 页待生成配音，…」），另列「M 页未通过，将跳过」；确认后提交带 `reviewedOnly` 与 `next`（开启数字人为 `[AVATAR, EXPORT]`，否则 `[EXPORT]`）的配音任务，后端只处理审核通过的页（12-20 修订）。预估数据来源见 #14419，本故事先显示页数与预计秒数，积分取不到时整行省略。

### 页卡条

横向列表，`role="listbox"` + `aria-orientation="horizontal"` + `aria-label="页卡"`，每张卡 `role="option"`。容器 `overflow-x-auto`，`scroll-snap-type: x proximity`，选中卡变化时 `scrollIntoView({ inline: "nearest" })`。

页卡（宽 128px，圆角 `rounded-md`，边框 `border`）：

```text
┌───────────────────────┐
│ 3               ✓/○/↺ │  ← 页号（左上）  审核状态（右上）
│      缩略图 16:9       │  ← 72px 高
├───────────────────────┤
│ ⚠ ⓘ ⏱ +1     38/40 秒 │  ← 风险图标（至多 3 个 + 「+N」）  估算/目标
└───────────────────────┘
```

| 部位 | 规则 |
|---|---|
| 缩略图 | 复用分页视图的页面图（导入时的整页图，经 `AssetResolver.load`）；没有时为 `bg-muted` 加居中页号；`loading="lazy"`，只渲染可见区附近的卡片图 |
| 审核状态 | 已通过：`CircleCheck` 绿色，`aria-label="已通过"`；待审：`Circle` 灰色「待审核」；改稿后待重审（`review.status = approved` 但哈希不符）：`RotateCcw` 琥珀色「已改稿，待重新通过」；无讲稿：不显示图标，底部写「无讲稿」 |
| 风险 | `RiskBadge` 只图标形态，按风险顺序（FABRICATION、UNREADABLE、JARGON、ABRUPT、OVERTIME）取前 3 个 |
| 时长 | `estimateSeconds` 取整 / `pageTargetSeconds`，`tabular-nums`；超时时数字用超时色 |
| 选中 | `ring-2 ring-primary`，`aria-selected="true"` |
| 正在播放的页 | `bg-primary/10`（与 `TimelinePanel` 一致） |
| 已通过 | 卡片不降低透明度（保证可读），只靠右上图标区分 |

卡片的可读名（`aria-label`）由文字拼成，如「第 3 页，待审核，2 个风险：疑似编造、超时，约 52 秒，目标 40 秒」。

### 选中与画板联动

- 点击卡片或按 Enter / Space：编辑会话写入选中页；焦点画板的演示视图订阅本文档的选中页并 `clock.seek(page.startMs)`，只定位不播放。
- 画板翻页或播放到别的页时，不改变选中页（避免属性区内容在编辑时被切走），只移动「正在播放」底色。
- 再次点击已选中的卡片不取消选中；取消选中用 Esc（页卡条内）或属性区头部的「返回课程设定」。

## 属性区

`properties/CockpitProperties.tsx` 外加一层分派：焦点文档满足适用范围时渲染 `ReviewProperties`，原「文档属性」作为其底部的 `Collapsible`（默认收起）；不满足时原样渲染。

### 选中页时：本页审核

自上而下：

| 区块 | 内容 |
|---|---|
| 头部 | 「第 3 页 · 章节名」（大纲没有时只写页号）；右侧审核状态徽标（同页卡三态，带文字）；左侧「← 课程设定」返回按钮 |
| 本页目标 | 大纲中本页 `goal` 与 `points`（`Badge variant="outline"` 列表）；大纲没有本页时整块省略；只读，修改去大纲编辑器（链接「在大纲中修改」，取消选中并滚动到该页） |
| 讲稿 | `Textarea`（`rows` 自适应，最少 6 行）；下方一行：字数、「约 38 秒 / 目标 40 秒」，超时时整行用超时色；离开输入框保存（与 `TimelinePanel` 同一逻辑，见组件拆分） |
| 改稿提示 | 本页已通过且输入框内容与已存讲稿不同：输入框上方 `Alert`「保存后需要重新通过」；保存后头部徽标变为「已改稿，待重新通过」 |
| 风险 | 每条一行：`RiskBadge`（图标 + 名称）+ `note`；OVERTIME 的说明随输入实时重算；没有风险时写「AI 自检未发现问题」 |
| 操作 | 「通过」主按钮、「按要求重写」次按钮、「播放本页」幽灵按钮；已通过时「通过」换成「撤销通过」（写回 `pending`） |
| 重写表单 | 点「按要求重写」在操作行下方展开：`Textarea`（≤ 500 字，计数）+「提交」「取消」；本页讲稿为手动修改时附说明「会覆盖手动修改，可在版本历史找回」；提交单页讲稿任务（`pages: [i]`、`force: true`、`instruction`） |
| 本页任务 | 本页有进行中的讲稿任务时，讲稿区块覆盖半透明层与转圈「正在重写本页讲稿」，输入框只读；失败时 `Alert` 显示错误与「重试」 |

按钮可用规则：

| 按钮 | 不可用条件 | 提示 |
|---|---|---|
| 通过 | 讲稿为空；本页有进行中讲稿任务；输入框有未保存修改 | 本页没有讲稿 / 讲稿生成中 / 先保存讲稿（离开输入框即保存） |
| 按要求重写 | 本页有进行中讲稿任务 | 讲稿生成中 |
| 播放本页 | 无 | — |

- 有风险时「通过」照常可用：风险是提示，判断交给老师。
- 「通过」后自动选中当前筛选下的下一张未通过卡片，焦点留在原处（键盘在页卡条时移到新卡片）；已是最后一张时保持选中。
- 「播放本页」向焦点画板投递指令，从本页开头播放到本页结尾停住。

### 未选中时：课程设定与大纲

两块用 `Accordion`，默认都展开。

课程设定（表单，显式保存）：

| 字段 | 组件 | 校验 |
|---|---|---|
| 受众 | `Input` | ≤ 50 字 |
| 单页时长（秒） | `Input type="number"` | 10～300，空为 40 |
| 风格 | `Input` | ≤ 50 字 |
| 生成数字人 | `Switch` | 默认关闭（12-20 追加，写 `avatarEnabled`） |
| 讲解数字人 | 现有 `DigitalHumanSelect` | 可空；「生成数字人」关闭时隐藏（已选的保留） |
| 其他要求 | `Textarea` + 字数 | ≤ 500 字 |

- 有修改时底部出现「保存」「还原」；保存为一次文档写入，成功 toast「已保存课程设定」。
- 表单下方一行说明：「修改后，重新起草讲稿时受影响的页会重写」。
- 音色与语速不在此编辑（跟随数字人），只读显示一行「音色 · 语速 1.0」。

大纲编辑器：

```text
▾ 第一章  [智能体是什么      ]  ↑ ↓ 🗑
    第 1 页  目标 [引出主题与三个指标 ]  要点 [效率、参与度]  [35] 秒  章节 [第一章 ▾]
    第 2 页  …
▾ 未分章（2 页）
＋ 新增章节
```

- 章节：标题 `Input`；上移 / 下移（`Button size="icon-sm" variant="ghost"`，带 `aria-label`）；删除只对空章节可用，非空时提示「先把页移到其他章节」。
- 页：页号（点击即选中该页，进入本页审核）；目标 `Input`；要点 `Input`，以「、」或逗号分隔，保存时拆为数组；建议时长 `Input type="number"` 宽 64px；「章节」`Select` 把页移到另一章。
- 章节内页按页号排序，不提供页内排序：页序是课件本身的顺序，改页序不属于审核台。
- 不在任何章节的页列在「未分章」组。
- 字段离开时保存（与讲稿一致），每次保存都让大纲回到草稿；大纲已确认时，编辑器顶部 `Alert`「修改大纲后需要重新确认」。
- 没有大纲：`Empty`「还没有大纲」+「生成大纲」按钮；生成中：章节骨架（3 组 `Skeleton`）+「正在生成大纲」。

## 风险标签

`RiskBadge` 两种形态：只图标（页卡）与图标 + 名称（属性区）。颜色从不单独表达含义，始终配图标；只图标形态必须有 `aria-label` 与 `Tooltip`（内容为名称 + 说明）。

| 代码 | 名称 | 图标（lucide） | 色调 | 理由 |
|---|---|---|---|---|
| FABRICATION | 疑似编造 | `ShieldAlert` | danger | 事实错误代价最高 |
| UNREADABLE | 页面不清 | `EyeOff` | warning | 讲稿可能失真 |
| JARGON | 术语未解释 | `BookOpenText` | info | 改进建议 |
| ABRUPT | 衔接突兀 | `Unlink` | warning | 影响连贯 |
| OVERTIME | 超时 | `Timer` | warning | 读时推算，改稿即消失 |

色调映射（Tailwind，亮 / 暗）：

| 色调 | 设计 token | 前景 | 底色（名称形态） |
|---|---|---|---|
| danger | `danger` | `text-red-600 dark:text-red-400` | `bg-red-500/10` |
| warning | `warning` | `text-amber-600 dark:text-amber-400` | `bg-amber-500/10` |
| info | `info` | `text-sky-600 dark:text-sky-400` | `bg-sky-500/10` |
| success（已通过） | `success` | `text-emerald-600 dark:text-emerald-400` | `bg-emerald-500/10` |

名称、图标、色调集中在 `review/risk-meta.ts`，页卡、属性区、以后的剪辑页签共用。

## 状态

| 场景 | 页卡条 | 属性区 |
|---|---|---|
| 文档加载中 | 8 张 `Skeleton` 卡；工具栏按钮不可用 | 表单骨架 |
| 文档加载失败 | `Alert variant="destructive"`「读取文档失败」+「重试」（`refetch`） | 同左 |
| 演示没有页 | `Empty`「这份演示还没有页」 | 只显示课程设定 |
| 还没有讲稿 | 卡片正常显示，底部「无讲稿」；工具栏旁提示「大纲确认后起草讲稿」 | — |
| 筛选后为空 | 「没有带风险的页」+「显示全部」链接 | — |
| 讲稿任务进行中 | 任务涉及的页（`job.pages`，缺省为全部页）卡片盖半透明层与居中转圈，`aria-busy="true"`；完成后由任务事件失效文档缓存，卡片刷新 | 选中页在任务内时见「本页任务」 |
| 大纲任务进行中 | 卡片不受影响；工具栏徽标转圈 | 大纲编辑器骨架 |
| 任务失败 | 涉及页卡片右上换为红色 `TriangleAlert`「生成失败」 | 选中页显示错误与「重试」；大纲失败见工具栏 |
| 保存冲突 | 由保存 hook 统一提示刷新（同 `TimelinePanel`） | 同左 |

## 键盘与焦点

页卡条采用 roving tabindex：整个条只占一个 Tab 停靠点，停在选中卡（无选中时第一张）。

| 按键 | 作用域 | 行为 |
|---|---|---|
| ← / → | 页卡条 | 焦点移到上 / 下一张卡，不改选中 |
| Home / End | 页卡条 | 焦点到第一 / 最后一张 |
| Enter / Space | 页卡条 | 选中焦点所在卡并跳转画板 |
| A | 页卡条或属性区（焦点不在输入框） | 通过选中页；不可用时 toast 说明原因 |
| Esc | 页卡条 | 取消选中，属性区回到课程设定 |
| Ctrl/⌘ + Enter | 重写表单输入框 | 提交 |

- Tab 顺序：页签 → 工具栏 → 页卡条 → 属性区。
- 选中后焦点不跳到属性区；属性区顶部有 `aria-live="polite"` 的隐藏摘要，读出「第 3 页，待审核，2 个风险」。
- 「返回课程设定」与 Esc 之后，焦点回到原选中卡。
- 快捷键 A 只在审核页签可见时注册，不与命令行 Ctrl/⌘+K 冲突；按钮上用 `Kbd` 样式标注「A」。

## 多端适配

| 断点 | 监控区 | 属性区 | 页卡 |
|---|---|---|---|
| ≥ 1024px | 底栏，可拖高 | 右栏，可拖宽（审核时建议最小 320px） | 128px |
| 768～1023px | 底栏 | 右栏收起，选中页时以 `Sheet side="right"`（宽 360px）弹出 | 112px |
| < 768px | 底栏收起，「审核」以 `Drawer` 从底部弹出（高 45%） | `Sheet side="right"` 全宽 | 96px，缩略图隐藏时只留页号与图标 |

- 小屏工具栏只保留进度与「生成视频」，其余收进「更多」。
- 触屏：卡片点击即选中；长按交给容器的环形菜单，不另做手势。
- 所有过渡尊重 `prefers-reduced-motion`。

## 组件拆分

新增文件在 `apps/webui/src/features/sdoc/review/`：

| 文件 | 内容 |
|---|---|
| `ReviewTab.tsx` | 「审核」页签正文：工具栏 + 页卡条，读文档与任务 |
| `ReviewToolbar.tsx` | 进度、筛选、全部通过、大纲状态与按钮、生成视频，含不可用原因 |
| `PageCardStrip.tsx` | listbox、roving tabindex、键盘、滚动定位 |
| `PageCard.tsx` | 单张页卡 |
| `RiskBadge.tsx`、`risk-meta.ts` | 风险标签与名称、图标、色调映射 |
| `review-rows.ts` | 纯函数：文档内容 + 各页讲稿哈希 + 任务 → 每页一行（讲稿、是否通过、是否改稿待重审、风险、估算、目标、进行中任务）；基于 `presentation/review.ts` |
| `use-review-rows.ts` | 调 `transcriptHash`（异步，按讲稿文本缓存）后调用 `review-rows.ts` |
| `use-review-actions.ts` | 通过、撤销通过、全部通过、保存讲稿、按要求重写、生成或确认大纲、生成视频；全部经现有 `useUpdateSdocDocContent` / `useSubmitSdocMedia` |
| `ReviewProperties.tsx` | 属性区分派：选中页 → `PageReviewPanel`，否则 `CourseSettingsForm` + `OutlineEditor`，底部折叠「文档属性」 |
| `PageReviewPanel.tsx` | 本页审核（含重写表单） |
| `CourseSettingsForm.tsx` | 课程设定表单 |
| `OutlineEditor.tsx` | 大纲编辑器 |

改动的现有文件：

| 文件 | 改动 |
|---|---|
| `monitor/CockpitMonitor.tsx` | 标题栏换页签，正文按页签渲染 |
| `properties/CockpitProperties.tsx` | 适用时交给 `ReviewProperties` |
| 演示视图（`PresentationView`） | 订阅编辑会话的选中页并定位；接收「播放本页」指令 |
| `editing/editing-session-store.ts`（新，AAF-145 约定位置） | 编辑会话 |

复用：`Tabs`、`Switch`、`Progress`、`Badge`、`Tooltip`、`ConfirmDialog`、`Accordion`、`Collapsible`、`Select`、`Empty`、`Skeleton`、`Alert`、`Sheet`、`Drawer`、`DigitalHumanSelect`、`useRetrySdocJob`、`useSdocJobs`、`JOB_KIND_LABELS`。

- 讲稿保存逻辑（手改后配音作废、句子时间回到估算、来源记为手动、数字人过期）从 `TimelinePanel.saveTranscript` 抽成 `presentation/use-save-transcript.ts`，时间线面板与审核台共用，不写第二份。
- 课程设定字段与 `import/ImportDialog.tsx` 的 `CourseForm` 同形，建议抽出 `CourseSettingsFields` 供导入窗口与审核台共用（改 `ImportDialog` 一处，属于复用已有模式）。
- `TimelinePanel` 本故事保留不动，AAF-145 分期一删除。
- 单测：只给 `review-rows.ts` 加（纯逻辑，放 `review-rows.test.ts`），其余按开发阶段例外不加。

## 状态归属

| 状态 | 存在哪里 | 说明 |
|---|---|---|
| 文档内容（页、讲稿、`course`、`outline`、`review`、`transcriptMeta.risks`） | TanStack Query 文档缓存 | 只读；修改走文档写入，任务事件失效缓存 |
| 任务列表与进度 | TanStack Query（`useSdocJobs`） | 同上 |
| 派生行（风险、OVERTIME、是否通过、估算） | 不存，渲染时由 `use-review-rows` 计算 | 讲稿哈希按文本 memo |
| 焦点文档 uid | 工作区（`useFocusedDoc`），编辑会话跟随 | 不复制文档数据 |
| 当前监控页签（按文档 uid） | 编辑会话（Zustand） | 不持久化 |
| 选中对象 `{ kind: "page", index }`（按文档 uid） | 编辑会话 | AAF-145 扩展为句、节点、片段 |
| 筛选「只看有风险」（按文档 uid） | 编辑会话 | 不持久化 |
| 讲稿输入框草稿、重写表单、课程设定表单脏值 | 组件本地 `useState` | 离开或保存即丢弃 |
| 属性区、监控区开合 | 现有 `shell/store.ts` | 不变 |

编辑会话接口（示意）：

```ts
interface EditingSession {
  monitorTab: Record<string, "review" | "tasks">            // 文档 uid → 页签，AAF-145 加 "cut"
  selection: Record<string, { kind: "page"; index: number } | null>
  reviewFilter: Record<string, "all" | "risky">
  setMonitorTab(uid: string, tab: "review" | "tasks"): void
  select(uid: string, target: { kind: "page"; index: number } | null): void
  setReviewFilter(uid: string, filter: "all" | "risky"): void
}
```

## 已确认（12-20）

1. 外部驱动画板：先做最小版。演示视图订阅编辑会话中本文档的选中页并定位到该页开头（不自动播放）；「播放本页」经命令总线投递 `presentation.play-page`（`{ page }`），从本页开头播到本页结尾停住。不做共享时钟登记（属 AAF-145）。
2. ~~不提供「开启审核」入口：课程设定只在导入时填写。没有 `course` 的演示不显示「审核」页签（按「适用范围」），属性区保持文档属性。~~ 12-20 修订：审核台适用于所有演示，课程设定可随时在属性区填写。
3. 「确认大纲」置 `outline.status = approved`，并沿用现有提交路径为全部页提交讲稿任务（手动讲稿由后端跳过），toast 提示。
4. 「生成视频」确认框只显示页数与预计秒数，积分预估由 #14419 补上；本故事只为已通过且未生成的页提交配音，`next` 串联数字人，导出串联属 #14419。
5. 「全部通过」不做一键撤销，依赖版本历史与逐页「撤销通过」。
6. 进度「已通过 N / 共 M 页」只计有讲稿的页。