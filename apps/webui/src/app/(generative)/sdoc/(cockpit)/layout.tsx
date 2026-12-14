/**
 * 数字座舱路由布局。
 *
 * @author AaronZZH & Kiro
 */

import { CockpitLayout } from "@/layouts/cockpit/CockpitLayout"

export default function Layout({ children }: { children: React.ReactNode }) {
  return <CockpitLayout>{children}</CockpitLayout>
}
