/**
 * 落地页功能段：标题、说明、要点与概念图，奇偶页左右交替排列；配色取品牌主题语义色，随亮暗切换。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { motion } from "framer-motion"
import { Check } from "lucide-react"
import Image from "next/image"
import { cn } from "@/lib/utils"
import type { HomeSectionContent } from "./home-content"

interface HomeFeatureSectionProps {
  content: HomeSectionContent
  /** 概念图放在左侧 */
  reverse?: boolean
}

export function HomeFeatureSection({ content, reverse }: HomeFeatureSectionProps) {
  return (
    <div className="flex h-full w-full items-center bg-[radial-gradient(ellipse_at_top,_color-mix(in_oklab,var(--color-primary)_14%,var(--color-background))_0%,_var(--color-background)_65%)] text-foreground">
      <div
        className={cn(
          "mx-auto grid w-full max-w-6xl items-center gap-10 px-6 md:grid-cols-2 md:gap-16",
          reverse && "md:[&>*:first-child]:order-2"
        )}
      >
        <motion.div
          initial={{ opacity: 0, x: reverse ? 32 : -32 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.7, delay: 0.25 }}
        >
          <p className="font-medium text-primary text-sm tracking-widest">{content.eyebrow}</p>
          <h2 className="mt-3 font-semibold text-3xl leading-tight md:text-5xl">{content.title}</h2>
          <p className="mt-5 text-muted-foreground md:text-lg">{content.description}</p>
          <ul className="mt-8 space-y-3">
            {content.points.map((point) => (
              <li key={point} className="flex items-center gap-3 text-foreground/90">
                <span className="flex size-6 items-center justify-center rounded-full bg-primary/15 text-primary">
                  <Check className="size-4" />
                </span>
                {point}
              </li>
            ))}
          </ul>
        </motion.div>
        <motion.div
          initial={{ opacity: 0, scale: 0.94 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.8, delay: 0.35 }}
          className="relative aspect-[800/520] w-full overflow-hidden rounded-3xl border border-border bg-card shadow-[0_0_60px_color-mix(in_oklab,var(--color-primary)_20%,transparent)]"
        >
          <Image
            src={content.image}
            alt={`${content.title}概念图`}
            fill
            unoptimized
            className="object-cover"
          />
        </motion.div>
      </div>
    </div>
  )
}
