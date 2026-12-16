/**
 * 顶栏「我的」：当前登录用户的账号菜单，接上用户信息、套餐、主题与退出登录。
 * 在线状态尚无后端，只存在菜单组件内。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { Coins, IdCard, MessageSquare, UserRound } from "lucide-react"
import { useRouter } from "next/navigation"
import { useTheme } from "next-themes"
import {
  ProfileDropdown,
  type ProfileMenuItem,
  type ProfileTheme
} from "@/components/common/ProfileDropdown"
import { useCurrentSubscription } from "@/lib/api/rest/billing"
import { useAuth } from "@/lib/auth/use-auth"
import { paths } from "@/lib/constants/paths"
import { $url } from "@/lib/utils"

const ITEMS: ProfileMenuItem[] = [
  { label: "个人中心", icon: <UserRound className="size-4" />, href: paths.studio.me },
  { label: "账号资料", icon: <IdCard className="size-4" />, href: paths.studio.meAccount },
  { label: "会员与积分", icon: <Coins className="size-4" />, href: paths.studio.meCredits },
  {
    label: "反馈",
    icon: <MessageSquare className="size-4" />,
    href: paths.feedback,
    external: true
  }
]

function toTheme(theme: string | undefined): ProfileTheme {
  return theme === "light" || theme === "dark" ? theme : "system"
}

export function MeMenu() {
  const { user, logout } = useAuth()
  const { data: subscription } = useCurrentSubscription()
  const { theme, setTheme } = useTheme()
  const router = useRouter()

  return (
    <ProfileDropdown
      account={{
        name: user?.nickname || user?.username || "用户",
        email: user?.email,
        avatar: user?.avatar || $url.cdn("/assets/avatar/avatar.png"),
        plan: subscription?.planName ?? undefined
      }}
      items={ITEMS}
      theme={toTheme(theme)}
      onThemeChange={setTheme}
      onSignOut={async () => {
        await logout()
        router.push(paths.auth.login)
      }}
    />
  )
}
