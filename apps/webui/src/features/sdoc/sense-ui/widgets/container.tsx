/**
 * 容器语义组件 sense.container：数字座舱中所有区域与画板的共同基础。
 * 画板宿主、导航、导航二级面板、属性区、监控区都由它承载（画板「继承」容器，以组合实现）。
 *
 * 容器提供：
 * - 上下文：自身的上下文键加在外层容器之前，从内到外形成一条链（如 kind:space → doc → board → region:main）；
 * - 右击与长按：带着上下文链、画板与文档请宿主打开上下文菜单（宿主经 SenseUiProvider 的 openMenu 提供，
 *   如数字座舱的环形工具菜单）；嵌套时只由最内层容器响应，外层不重复打开；输入框内保留浏览器菜单；
 * - 指令目标：记录所在画板与对应文档，宿主据此决定菜单中的指令投递到哪里；
 * - 锚点：写了 anchor 时把自身登记为锚点，供引导层（向导、标记）定位。
 *
 * 不带样式：外观由使用方的 className 决定，容器只管行为。
 * 属性类型取自 containerPropsSchema（与组件定义文档同一份 zod）；组件树中以 sense.container 使用时由 ContainerWidget 适配。
 *
 * @example
 * <SenseContainer as="aside" contexts={["region:aside"]} aria-label="属性">…</SenseContainer>
 * <SenseContainer contexts={[`kind:${doc.kind}`, "doc", "board"]} boardId={board.id} docUid={doc.uid}>…</SenseContainer>
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { createContext, useContext, useEffect, useMemo } from "react"
import type { z } from "zod"
import { useGuideAnchor } from "../core/anchor"
import { type MenuMode, useSenseUi } from "../core/provider"
import type { WidgetComponentProps } from "../core/registry"
import { useLongPress } from "../core/use-long-press"
import { containerPropsSchema } from "./container.schema"

/** 容器作用域：嵌套的容器继承外层的上下文链、画板与文档 */
export interface ContainerScope {
  contexts: string[]
  boardId?: string
  docUid?: string
}

const ContainerScopeContext = createContext<ContainerScope>({ contexts: [] })

/** 当前容器作用域，供容器内的组件读取上下文 */
export function useContainerScope(): ContainerScope {
  return useContext(ContainerScopeContext)
}

/** 已被内层容器处理的原生事件，外层容器跳过 */
const claimed = new WeakSet<Event>()

/** 文档中声明的属性：取自 zod 输入形状，带默认值的属性可省略 */
type ContainerDocProps = z.input<typeof containerPropsSchema>

/** 代码中使用时另可传 HTML 属性（className、aria-*、事件等）；文档声明的属性优先 */
export type SenseContainerProps = Omit<React.HTMLAttributes<HTMLElement>, keyof ContainerDocProps> &
  ContainerDocProps

export function SenseContainer({
  as: Tag = "section",
  contexts,
  boardId,
  docUid,
  anchor,
  onPointerDown,
  onContextMenu,
  children,
  ...rest
}: SenseContainerProps) {
  const parent = useContainerScope()
  // 按内容比较上下文键，调用方每次渲染传入新数组也不重建作用域
  const contextKey = contexts.join("|")
  const scope = useMemo<ContainerScope>(
    () => ({
      contexts: [...(contextKey ? contextKey.split("|") : []), ...parent.contexts],
      boardId: boardId ?? parent.boardId,
      docUid: docUid ?? parent.docUid
    }),
    [contextKey, parent, boardId, docUid]
  )
  const { openMenu } = useSenseUi()
  const open = (x: number, y: number, mode: MenuMode) => openMenu({ x, y, ...scope, mode })
  const longPress = useLongPress((x, y) => open(x, y, "press"))
  const anchorRef = useGuideAnchor<HTMLElement>(anchor)

  return (
    <ContainerScopeContext.Provider value={scope}>
      <Tag
        {...rest}
        {...longPress}
        ref={anchorRef}
        onPointerDown={(e: React.PointerEvent<HTMLElement>) => {
          onPointerDown?.(e)
          if (claimed.has(e.nativeEvent)) return
          claimed.add(e.nativeEvent)
          longPress.onPointerDown(e)
        }}
        onContextMenu={(e: React.MouseEvent<HTMLElement>) => {
          onContextMenu?.(e)
          if (claimed.has(e.nativeEvent)) return
          claimed.add(e.nativeEvent)
          if (
            e.target instanceof Element &&
            e.target.closest("input, textarea, [contenteditable]")
          ) {
            return
          }
          e.preventDefault()
          // 菜单已打开（如触屏长按后浏览器补发的 contextmenu）时由宿主忽略
          open(e.clientX, e.clientY, "sticky")
        }}
      >
        {children}
      </Tag>
    </ContainerScopeContext.Provider>
  )
}

/**
 * 组件树中的 sense.container：按 containerPropsSchema 校验节点属性，再交给 SenseContainer。
 * 属性不合法时只渲染子节点，并记一条调试告警。
 */
export function ContainerWidget({ props, children }: WidgetComponentProps) {
  const { report } = useSenseUi()
  const parsed = containerPropsSchema.safeParse(props)
  const issue = parsed.success ? "" : parsed.error.issues.map((item) => item.message).join("；")

  useEffect(() => {
    if (issue) report("组件", `sense.container 属性不合法：${issue}`)
  }, [report, issue])

  if (!parsed.success) return <>{children}</>
  return <SenseContainer {...parsed.data}>{children}</SenseContainer>
}
