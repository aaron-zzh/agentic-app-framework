/**
 * 应用列表：数字座舱中的内置应用（主要用于挂载的智能模板）。
 * 列出的应用由应用结构文档注入；已上线的应用跳转对应入口，其余显示「即将上线」。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import Link from "next/link"
import { Badge } from "@/components/ui/badge"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle
} from "@/components/ui/dialog"
import { useSdocApps } from "../data/queries"
import { getSdocIcon } from "../runtime/icons"

interface AppLauncherProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** 列出的应用键及顺序，由应用结构文档注入 */
  apps: string[]
}

export function AppLauncher({ open, onOpenChange, apps: appKeys }: AppLauncherProps) {
  const { data: apps = [] } = useSdocApps(appKeys)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>应用</DialogTitle>
          <DialogDescription>
            应用由模板、插件、视图与流程组成，可挂载到你的文档上
          </DialogDescription>
        </DialogHeader>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {apps.map((app) => {
            const Icon = getSdocIcon(app.icon)
            const body = (
              <>
                <Icon className="size-6 text-primary" />
                <span className="font-medium text-sm">{app.name}</span>
                <span className="line-clamp-2 text-muted-foreground text-xs">
                  {app.description}
                </span>
                {!app.href && (
                  <Badge variant="secondary" className="mt-auto">
                    即将上线
                  </Badge>
                )}
              </>
            )
            const cardClass =
              "flex h-full flex-col gap-2 rounded-xl border bg-card/60 p-4 text-left transition-colors"
            return (
              <li key={app.key}>
                {app.href ? (
                  <Link
                    href={app.href}
                    onClick={() => onOpenChange(false)}
                    className={`${cardClass} hover:border-primary/60 hover:bg-accent`}
                  >
                    {body}
                  </Link>
                ) : (
                  <div className={`${cardClass} opacity-70`}>{body}</div>
                )}
              </li>
            )
          })}
        </ul>
      </DialogContent>
    </Dialog>
  )
}
