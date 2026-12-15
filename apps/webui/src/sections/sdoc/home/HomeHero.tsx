/**
 * 落地页首屏：全屏背景视频、一句话介绍与跳转按钮；遮罩与文字取品牌主题语义色，随亮暗切换。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { motion } from "framer-motion"
import { ChevronDown } from "lucide-react"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { HOME_HERO } from "./home-content"

export function HomeHero({ onMore }: { onMore: () => void }) {
  return (
    <div className="relative flex h-full w-full items-center justify-center overflow-hidden text-foreground">
      <video
        className="absolute inset-0 h-full w-full object-cover"
        autoPlay
        muted
        loop
        playsInline
        poster={HOME_HERO.poster}
        aria-hidden="true"
        tabIndex={-1}
      >
        <source src={HOME_HERO.video} type="video/mp4" />
      </video>
      <div className="absolute inset-0 bg-gradient-to-b from-background/70 via-background/40 to-background/85 dark:from-background/50 dark:via-background/20 dark:to-background/80" />

      <motion.div
        className="relative z-10 mx-auto max-w-5xl px-6 text-center"
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.8, delay: 0.2 }}
      >
        <h1 className="font-semibold text-5xl leading-tight tracking-wide md:text-7xl lg:text-8xl">
          {HOME_HERO.title}
        </h1>
        <p className="mt-6 text-lg text-muted-foreground md:text-2xl">{HOME_HERO.subtitle}</p>
        <div className="mt-10 flex flex-wrap items-center justify-center gap-3">
          <Button size="lg" nativeButton={false} render={<Link href={HOME_HERO.primary.href} />}>
            {HOME_HERO.primary.label}
          </Button>
          <Button
            size="lg"
            variant="outline"
            className="border-foreground/30 bg-background/50 text-foreground hover:bg-background/80"
            onClick={onMore}
          >
            {HOME_HERO.secondary}
          </Button>
        </div>
      </motion.div>

      <p className="absolute bottom-4 left-1/2 z-10 -translate-x-1/2 whitespace-nowrap text-muted-foreground/60 text-xs tracking-widest md:text-sm">
        {HOME_HERO.slogan}
      </p>

      <button
        type="button"
        onClick={onMore}
        aria-label="下一页"
        className="absolute bottom-12 left-1/2 z-10 -translate-x-1/2 animate-bounce text-muted-foreground hover:text-foreground"
      >
        <ChevronDown className="size-7" />
      </button>
    </div>
  )
}
