/**
 * Next.js Image 示例页——next/image 常用写法与项目自定义 loader
 * 路由：/examples/next-image
 * 演示：固定宽高、fill + sizes、priority 与懒加载、模糊占位、自定义 loader 的 URL 规则
 * @author AaronZZH & Kiro
 */

import Image from "next/image"
import type { ReactNode } from "react"
import { PageContainer } from "@/components/common/PageContainer"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { TypographyH1, TypographyMuted } from "@/components/ui/typography"
import { $url } from "@/lib/utils"
import cdnImageLoader from "@/lib/utils/image-loader"

const DEMO_1 = $url.cdn("/assets/demos/1.webp")
const DEMO_2 = $url.cdn("/assets/demos/2.webp")
const DEMO_3 = $url.cdn("/assets/demos/3.webp")

/** 1×1 灰色 PNG，作为 blurDataURL 的占位图 */
const BLUR_DATA_URL =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=="

const OSS_SAMPLE = "https://demo.oss-cn-hangzhou.aliyuncs.com/assets/demos/1.webp"

function Section({
  title,
  desc,
  children
}: {
  title: string
  desc: string
  children: ReactNode
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <TypographyMuted>{desc}</TypographyMuted>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  )
}

export default function NextImageExamplePage() {
  return (
    <PageContainer maxWidth="lg">
      <div className="mb-6 space-y-2">
        <TypographyH1>Next.js 图片优化</TypographyH1>
        <TypographyMuted>
          next/image 提供尺寸预留、懒加载、响应式 srcset 与占位。本项目使用自定义 loader，
          图片由浏览器直连 CDN，缩放交给 OSS，见最后一节。
        </TypographyMuted>
      </div>

      <div className="space-y-6">
        <Section
          title="固定宽高"
          desc="传入 width / height 预留版面，避免加载时页面跳动（CLS）。"
        >
          <Image
            src={DEMO_1}
            alt="固定宽高示例"
            width={480}
            height={270}
            className="rounded-lg object-cover"
          />
        </Section>

        <Section
          title="fill + sizes"
          desc="父容器 relative 并限定比例，图片 fill 撑满；sizes 告诉浏览器各断点下的显示宽度，用于选择 srcset。"
        >
          <div className="relative aspect-video w-full overflow-hidden rounded-lg">
            <Image
              src={DEMO_2}
              alt="fill 示例"
              fill
              sizes="(min-width: 1024px) 768px, 100vw"
              className="object-cover"
            />
          </div>
        </Section>

        <Section
          title="priority 与懒加载"
          desc="首屏关键图加 priority 立即加载；其余默认懒加载，滚动接近视口时才请求。"
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <div className="relative aspect-video overflow-hidden rounded-lg">
                <Image
                  src={DEMO_1}
                  alt="priority 示例"
                  fill
                  priority
                  sizes="(min-width: 640px) 50vw, 100vw"
                  className="object-cover"
                />
              </div>
              <TypographyMuted className="text-xs">priority：首屏立即加载</TypographyMuted>
            </div>
            <div className="space-y-2">
              <div className="relative aspect-video overflow-hidden rounded-lg">
                <Image
                  src={DEMO_3}
                  alt="懒加载示例"
                  fill
                  sizes="(min-width: 640px) 50vw, 100vw"
                  className="object-cover"
                />
              </div>
              <TypographyMuted className="text-xs">默认：懒加载</TypographyMuted>
            </div>
          </div>
        </Section>

        <Section
          title="模糊占位"
          desc='placeholder="blur" 配合 blurDataURL，在图片加载完成前显示低清占位。本地静态 import 的图片会自动生成，远程图片需自己提供。'
        >
          <Image
            src={DEMO_2}
            alt="模糊占位示例"
            width={480}
            height={270}
            placeholder="blur"
            blurDataURL={BLUR_DATA_URL}
            className="rounded-lg object-cover"
          />
        </Section>

        <Section
          title="项目自定义 loader"
          desc="next.config.ts 通过 images.loaderFile 指向 src/lib/utils/image-loader.ts。"
        >
          <div className="space-y-3 text-sm">
            <div>
              <p className="mb-1 font-medium">CDN / OSS 图片（http 开头）</p>
              <code className="block break-all rounded-md bg-muted p-3 text-xs">
                {cdnImageLoader({ src: OSS_SAMPLE, width: 640, quality: 75 })}
              </code>
              <TypographyMuted className="mt-1 text-xs">
                阿里云 OSS 域名会追加 x-oss-process 参数，按请求宽度缩放并设置质量。
              </TypographyMuted>
            </div>
            <div>
              <p className="mb-1 font-medium">本地图片（路径开头为 /）</p>
              <code className="block break-all rounded-md bg-muted p-3 text-xs">
                {cdnImageLoader({ src: "/assets/demos/1.webp", width: 640 })}
              </code>
              <TypographyMuted className="mt-1 text-xs">
                原样返回，不经过缩放，因此 srcset 各档宽度指向同一文件。要看到缩放效果，图片需放在
                OSS 上。
              </TypographyMuted>
            </div>
            <TypographyMuted className="text-xs">
              项目里引用静态资源统一用 $url.cdn(path)，配置了 NEXT_PUBLIC_ASSETS_URL
              时会拼上资源域名。
            </TypographyMuted>
          </div>
        </Section>
      </div>
    </PageContainer>
  )
}
