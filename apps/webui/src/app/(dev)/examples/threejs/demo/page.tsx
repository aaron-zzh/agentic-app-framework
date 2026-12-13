"use client"

import dynamic from "next/dynamic"
import { Suspense } from "react"

const Common = dynamic(() => import("@/components/r3f/Common").then((mod) => mod.Common), {
  ssr: false
})
const Logo = dynamic(() => import("@/components/r3f/Examples").then((mod) => mod.Logo), {
  ssr: false
})
const Dog = dynamic(() => import("@/components/r3f/Examples").then((mod) => mod.Dog), {
  ssr: false
})
const Duck = dynamic(() => import("@/components/r3f/Examples").then((mod) => mod.Duck), {
  ssr: false
})

const View = dynamic(() => import("@/components/r3f/helpers/View").then((mod) => mod.View), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full flex-col items-center justify-center">
      <svg
        className="mr-3 -ml-1 size-5 animate-spin text-black"
        fill="none"
        viewBox="0 0 24 24"
        role="img"
        aria-label="Loading"
      >
        <title>Loading</title>
        <circle
          className="opacity-25"
          cx="12"
          cy="12"
          r="10"
          stroke="currentColor"
          strokeWidth="4"
        />
        <path
          className="opacity-75"
          fill="currentColor"
          d="M4 12a8 8 0 0 1 8-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 0 1 4 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
        />
      </svg>
    </div>
  )
})

/**
 * 页面高度 = 视口高度 - 顶栏（3rem），上区与下区按 2:3 分配，视口随屏幕高度伸缩。
 * 小屏（< md）不限高，各视口使用固定高度并纵向排列。
 */
export default function Page() {
  return (
    <div className="mx-auto flex w-full flex-col gap-2 px-6 py-2 md:h-[calc(100dvh-3rem)] lg:w-4/5">
      {/* 上区：标题 + Logo 视口 */}
      <div className="grid min-h-0 grid-cols-1 items-center md:flex-[2] md:grid-cols-5">
        <div className="flex flex-col items-start justify-center px-6 py-2 text-center md:col-span-2 md:text-left">
          <p className="w-full uppercase">Next + React Three Fiber</p>
          <h1 className="my-2 font-bold text-3xl leading-tight lg:text-4xl">Next 3D Starter</h1>
          <p className="text-lg leading-normal">
            A minimalist starter for React, React-three-fiber and Threejs.
          </p>
        </div>

        <div className="h-48 min-h-0 text-center md:col-span-3 md:h-full">
          <View className="flex h-full w-full flex-col items-center justify-center">
            <Suspense fallback={null}>
              <Logo route="/examples/threejs/demo/blob" scale={0.6} position={[0, 0, 0]} />
              <Common />
            </Suspense>
          </View>
        </div>
      </div>

      {/* 下区：2×2 网格，两行平分剩余高度 */}
      <div className="grid min-h-0 grid-cols-1 gap-2 sm:grid-cols-2 md:flex-[3] md:grid-rows-2">
        <div className="min-h-0 overflow-hidden p-2">
          <h2 className="mb-2 font-bold text-gray-800 text-xl leading-none lg:text-2xl">
            Events are propagated
          </h2>
          <p className="text-gray-600 text-sm">
            Drag, scroll, pinch, and rotate the canvas to explore the 3D scene.
          </p>
        </div>
        <div className="h-48 min-h-0 md:h-full">
          <View orbit className="h-full w-full">
            <Suspense fallback={null}>
              <Dog scale={2} position={[0, -1.6, 0]} rotation={[0.0, -0.3, 0]} />
              <Common color={"lightpink"} />
            </Suspense>
          </View>
        </div>

        <div className="h-48 min-h-0 md:h-full">
          <View orbit className="h-full w-full animate-bounce">
            <Suspense fallback={null}>
              <Duck route="/blob" scale={2} position={[0, -1.6, 0]} />
              <Common color={"lightblue"} />
            </Suspense>
          </View>
        </div>
        <div className="min-h-0 overflow-hidden p-2">
          <h2 className="mb-2 font-bold text-gray-800 text-xl leading-none lg:text-2xl">
            Dom and 3D are synchronized
          </h2>
          <p className="text-gray-600 text-sm">
            3D Divs are renderer through the View component. It uses gl.scissor to cut the viewport
            into segments. You tie a view to a tracking div which then controls the position and
            bounds of the viewport. This allows you to have multiple views with a single, performant
            canvas. These views will follow their tracking elements, scroll along, resize, etc.
          </p>
        </div>
      </div>
    </div>
  )
}
