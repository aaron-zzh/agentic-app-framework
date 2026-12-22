/**
 * 监控区「协作」页签正文（AAF-145 12-20 修订三，浏览模式）：焦点文档的成员、可见性与分享。
 * 数据来源（只读，不复制到 Zustand）：
 * - 成员：后端 SdocDoc 只提供本人是否为所有者（owned）与是否内置（builtin），据此显示所有者（本人头像取登录用户）；
 *   成员列表与角色、在线状态没有接口，显示「即将上线」占位；
 * - 可见性：内置文档为「所有登录用户可读」；其余文档后端记有私有 / 工作区，但 GraphQL 未暴露，显示占位；
 * - 分享：没有分享链接接口，显示占位。
 * 占位只说明将提供的能力，不放可点的按钮。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import type { SdocDocSummary } from "@/features/sdoc/data/fixtures"
import { useAuthStore } from "@/lib/store/auth-store"

function ComingSoon({ children }: { children: React.ReactNode }) {
  return (
    <p className="flex items-center gap-2 text-muted-foreground text-xs">
      <span>{children}</span>
      <Badge variant="outline" className="h-4 px-1.5 text-[10px]">
        即将上线
      </Badge>
    </p>
  )
}

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section aria-label={title} className="min-w-48 flex-1 space-y-2">
      <h3 className="font-medium text-xs">{title}</h3>
      {children}
    </section>
  )
}

export function CollabPanel({ doc }: { doc: SdocDocSummary }) {
  const user = useAuthStore((s) => s.user)
  const name = user?.nickname || user?.username || "我"

  return (
    <div className="flex flex-wrap gap-6 p-3">
      <Block title="成员">
        {doc.builtin ? (
          <p className="text-sm">系统内置文档，没有个人所有者</p>
        ) : doc.owned ? (
          <div className="flex items-center gap-2">
            <Avatar size="sm">
              {user?.avatar && <AvatarImage src={user.avatar} alt="" />}
              <AvatarFallback>{name.slice(0, 1)}</AvatarFallback>
            </Avatar>
            <span className="truncate text-sm">{name}</span>
            <Badge variant="secondary">所有者</Badge>
          </div>
        ) : (
          <p className="text-sm">由其他成员所有，你可读取</p>
        )}
        <ComingSoon>成员列表、角色与正在查看的人</ComingSoon>
      </Block>
      <Block title="可见性">
        {doc.builtin ? (
          <p className="text-sm">所有登录用户可读（系统内置）</p>
        ) : (
          <ComingSoon>私有 / 工作区可见性的查看与修改</ComingSoon>
        )}
      </Block>
      <Block title="分享">
        <ComingSoon>分享链接与公开播放</ComingSoon>
      </Block>
    </div>
  )
}
