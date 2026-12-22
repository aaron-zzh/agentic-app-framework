/**
 * 当前画板 id（AAF-145）：画板框为其中的视图提供，演示视图据此把时钟登记到编辑会话（按画板 id），
 * 同一份文档开在两个画板时各有时钟，监控区与属性区只取焦点画板的。画板外为 null。
 *
 * @example
 * const boardId = useBoardId()
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { createContext, useContext } from "react"

export const BoardIdContext = createContext<string | null>(null)

export function useBoardId(): string | null {
  return useContext(BoardIdContext)
}
