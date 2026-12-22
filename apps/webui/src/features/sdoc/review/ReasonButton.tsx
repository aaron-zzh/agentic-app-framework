/**
 * 带不可用原因的按钮（AAF-144 #14418）：不可用时保持可聚焦（aria-disabled 而非 disabled），
 * 悬停或聚焦时 Tooltip 说明原因，读屏经 aria-describedby 读到同一句；可用时与 Button 相同。
 *
 * @example
 * <ReasonButton reason={blocker} size="sm" onClick={approve}>通过</ReasonButton>
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { type ComponentProps, useId } from "react"
import { Button } from "@/components/ui/button"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"

type ReasonButtonProps = Omit<ComponentProps<typeof Button>, "disabled"> & {
  /** 不可用的原因；为 null 时可用 */
  reason: string | null
}

export function ReasonButton({
  reason,
  onClick,
  className,
  children,
  ...props
}: ReasonButtonProps) {
  const id = useId()
  if (!reason) {
    return (
      <Button onClick={onClick} className={className} {...props}>
        {children}
      </Button>
    )
  }
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            {...props}
            aria-disabled="true"
            aria-describedby={id}
            onClick={(event) => event.preventDefault()}
            className={cn("cursor-not-allowed opacity-50", className)}
          />
        }
      >
        {children}
        <span id={id} className="sr-only">
          {reason}
        </span>
      </TooltipTrigger>
      <TooltipContent>{reason}</TooltipContent>
    </Tooltip>
  )
}
