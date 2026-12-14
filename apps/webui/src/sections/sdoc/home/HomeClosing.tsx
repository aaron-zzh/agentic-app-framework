/**
 * 落地页收尾段：号召语与进入按钮；配色取品牌主题语义色，随亮暗切换。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { motion } from "framer-motion"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { HOME_CLOSING } from "./home-content"

export function HomeClosing() {
  return (
    <div className="relative flex h-full w-full flex-col items-center justify-center bg-[radial-gradient(circle_at_center,_color-mix(in_oklab,var(--color-primary)_22%,var(--color-background))_0%,_var(--color-background)_70%)] px-6 text-center text-foreground">
      <motion.div
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.7, delay: 0.25 }}
      >
        <h2 className="font-semibold text-4xl md:text-6xl">{HOME_CLOSING.title}</h2>
        <p className="mt-5 text-muted-foreground md:text-lg">{HOME_CLOSING.subtitle}</p>
        <Button
          size="lg"
          className="mt-10"
          nativeButton={false}
          render={<Link href={HOME_CLOSING.primary.href} />}
        >
          {HOME_CLOSING.primary.label}
        </Button>
      </motion.div>
      <p className="absolute bottom-6 text-muted-foreground/70 text-xs">数字座舱 · 智能文档</p>
    </div>
  )
}
