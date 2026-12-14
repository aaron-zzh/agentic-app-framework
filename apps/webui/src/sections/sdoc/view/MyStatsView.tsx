/**
 * 「我的」应用：个人统计看板，展示文档与知识概况、学习情况、类型与标签分布、最近更新。
 * 文档与知识按本地数据计算；学习数据尚无来源，当前为示例并明确标注。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { useRouter } from "next/navigation"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Progress } from "@/components/ui/progress"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Skeleton } from "@/components/ui/skeleton"
import { useSdocMyStats } from "@/features/sdoc/data/queries"
import { TagCloud } from "@/features/sdoc/tags/TagCloud"
import { useTagFilterStore } from "@/features/sdoc/tags/tag-filter-store"
import { useWorkspaceStore } from "@/features/sdoc/workspace/workspace-store"

function StatCard({ label, value, unit }: { label: string; value: number; unit?: string }) {
  return (
    <Card size="sm">
      <CardHeader>
        <CardDescription>{label}</CardDescription>
        <CardTitle className="text-2xl tabular-nums">
          {value}
          {unit && <span className="ml-1 font-normal text-muted-foreground text-sm">{unit}</span>}
        </CardTitle>
      </CardHeader>
    </Card>
  )
}

function BarList({ items }: { items: { name: string; count: number }[] }) {
  const max = Math.max(1, ...items.map((item) => item.count))
  if (items.length === 0) return <p className="text-muted-foreground text-sm">暂无数据</p>
  return (
    <ul className="space-y-2">
      {items.map((item) => (
        <li key={item.name} className="flex items-center gap-3 text-sm">
          <span className="w-20 shrink-0 truncate">{item.name}</span>
          <span className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
            <span
              className="block h-full rounded-full bg-primary"
              style={{ width: `${(item.count / max) * 100}%` }}
            />
          </span>
          <span className="w-6 text-right text-muted-foreground tabular-nums">{item.count}</span>
        </li>
      ))}
    </ul>
  )
}

export function MyStatsView() {
  const { data: stats, isLoading } = useSdocMyStats()
  const openDoc = useWorkspaceStore((s) => s.openDoc)
  const router = useRouter()
  const openTag = useTagFilterStore((s) => s.openTag)

  if (isLoading || !stats) {
    return (
      <div className="grid gap-4 p-6 md:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-24" />
        ))}
      </div>
    )
  }

  const { learning } = stats
  const maxDaily = Math.max(1, ...learning.daily.map((d) => d.minutes))

  return (
    <ScrollArea className="absolute inset-0">
      <div className="mx-auto max-w-6xl space-y-6 p-6">
        <header>
          <h1 className="font-semibold text-xl">我的</h1>
          <p className="text-muted-foreground text-sm">文档、知识与学习的个人统计</p>
        </header>

        <section aria-label="概况" className="grid grid-cols-2 gap-4 md:grid-cols-5">
          <StatCard label="文档" value={stats.docCount} unit="份" />
          <StatCard label="空间" value={stats.spaceCount} unit="个" />
          <StatCard label="知识点" value={stats.knowledgeCount} unit="个" />
          <StatCard label="收藏" value={stats.favoriteCount} unit="份" />
          <StatCard label="收集箱待整理" value={stats.inboxCount} unit="条" />
        </section>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              本周学习
              {learning.sample && <Badge variant="secondary">示例数据</Badge>}
            </CardTitle>
            <CardDescription>
              共 {learning.weekMinutes} 分钟 · 连续学习 {learning.streakDays} 天 · 待复习{" "}
              {learning.reviewDue} 项
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="flex h-32 items-end gap-3" role="img" aria-label="每日学习时长">
              {learning.daily.map((d) => (
                <div key={d.day} className="flex flex-1 flex-col items-center gap-1">
                  <span className="text-muted-foreground text-xs tabular-nums">{d.minutes}</span>
                  <span
                    className="w-full rounded-t-md bg-primary/80"
                    style={{ height: `${(d.minutes / maxDaily) * 80}px` }}
                  />
                  <span className="text-muted-foreground text-xs">{d.day}</span>
                </div>
              ))}
            </div>
            <div className="space-y-2">
              <div className="flex justify-between text-sm">
                <span>复习完成率</span>
                <span className="tabular-nums">{Math.round(learning.reviewDoneRate * 100)}%</span>
              </div>
              <Progress value={learning.reviewDoneRate * 100} />
            </div>
          </CardContent>
        </Card>

        <div className="grid gap-4 md:grid-cols-3">
          <Card>
            <CardHeader>
              <CardTitle>文档类型</CardTitle>
            </CardHeader>
            <CardContent>
              <BarList items={stats.byType} />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>常用标签</CardTitle>
            </CardHeader>
            <CardContent>
              <TagCloud tags={stats.topTags} onSelect={(tag) => tag && openTag(tag)} />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>最近更新</CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="space-y-1">
                {stats.recent.map((doc) => (
                  <li key={doc.uid}>
                    <button
                      type="button"
                      onClick={() => {
                        // 打开到工作区焦点画板并回到工作区
                        openDoc(doc.uid)
                        router.push("/sdoc")
                      }}
                      className="w-full truncate rounded-md px-2 py-1 text-left text-sm hover:bg-accent"
                    >
                      {doc.title}
                    </button>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        </div>
      </div>
    </ScrollArea>
  )
}
