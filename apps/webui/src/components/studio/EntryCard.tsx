/**
 * EntryCard——入口卡片
 *
 * 基于 GlassCard 的入口型卡片：图标 + 标题 + 描述，hover 时右上角浮现跳转图标。
 * 用于工具箱、示例库等"点击进入某个功能"的列表页。
 * 传 href 且非 soon 时整卡可点击；soon 为真时置灰并显示"敬请期待"。
 *
 * @example
 *   <EntryCard title="二维码生成" desc="本地生成二维码" icon={QrCode} tone="violet" href="/qr" />
 *   <EntryCard title="数据表格" desc="排序筛选" href="/examples/data-table" />
 */

import { ArrowUpRight, Lock } from "lucide-react"
import Link from "next/link"
import type * as React from "react"
import { cn } from "@/lib/utils/index"
import { GlassCard } from "./GlassCard"
import { NeonChip } from "./NeonChip"

type EntryCardTone = "violet" | "cyan" | "emerald" | "amber" | "rose"

interface EntryCardProps {
  title: string
  desc: string
  /** 左上角图标，不传则不显示图标块 */
  icon?: React.FC<{ className?: string }>
  /** 图标主题色 */
  tone?: EntryCardTone
  /** 跳转地址；为空或 soon 为真时卡片不可点击 */
  href?: string
  /** 敬请期待：置灰、不可点击、不显示跳转图标 */
  soon?: boolean
  className?: string
}

const ICON_TONE_MAP: Record<EntryCardTone, string> = {
  violet: "text-violet-300",
  cyan: "text-cyan-300",
  emerald: "text-emerald-300",
  amber: "text-amber-300",
  rose: "text-rose-300"
}

export function EntryCard({
  title,
  desc,
  icon: Icon,
  tone = "violet",
  href,
  soon = false,
  className
}: EntryCardProps) {
  const clickable = Boolean(href) && !soon

  const card = (
    <GlassCard
      glow={soon ? "none" : "accent"}
      interactive={clickable}
      className={cn("group h-full", soon && "opacity-60", className)}
    >
      <div className="relative flex h-full flex-col gap-3 p-4">
        {clickable && (
          <ArrowUpRight className="absolute top-3.5 right-3.5 size-4 text-muted-foreground opacity-0 transition-opacity duration-200 group-hover:opacity-100" />
        )}
        {(Icon || soon) && (
          <div className="flex items-start justify-between gap-2">
            {Icon ? (
              <div
                className={cn(
                  "flex size-9 items-center justify-center rounded-lg bg-foreground/[0.04]",
                  ICON_TONE_MAP[tone]
                )}
              >
                <Icon className="size-[18px]" />
              </div>
            ) : (
              <span />
            )}
            {soon && (
              <NeonChip tone="neutral" size="sm">
                <Lock className="size-3" />
                敬请期待
              </NeonChip>
            )}
          </div>
        )}
        <div className={cn("space-y-1", clickable && "pr-5")}>
          <p className="font-medium text-sm">{title}</p>
          <p className="text-muted-foreground text-xs leading-5">{desc}</p>
        </div>
      </div>
    </GlassCard>
  )

  if (clickable && href) {
    return (
      <Link href={href} className="block focus-visible:outline-none">
        {card}
      </Link>
    )
  }
  return <div>{card}</div>
}
