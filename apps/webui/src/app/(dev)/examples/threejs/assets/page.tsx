/**
 * Three.js 高清材质示例页
 * 路由：/examples/threejs/assets，?tab=video 直接打开视频纹理标签
 * @author AaronZZH & Kiro
 */

import { AssetsTabs } from "./_components/AssetsTabs"

export default async function AssetsPage({
  searchParams
}: {
  searchParams: Promise<{ tab?: string }>
}) {
  const { tab } = await searchParams
  // 以 tab 作为 key：同一路由内切换链接时重新挂载，使默认标签生效
  return <AssetsTabs key={tab} defaultTab={tab} />
}
