/**
 * tldraw 静态资源地址：tldraw 默认从 cdn.tldraw.com 加载字体、图标和翻译，
 * 这里改为加载由 scripts/copy-tldraw-assets.mjs 复制到 public/tldraw 的同版本文件。
 * 使用 <Tldraw /> 的组件传入 assetUrls={tldrawAssetUrls} 即可。
 */
import { getAssetUrls } from "@tldraw/assets/selfHosted"

export const tldrawAssetUrls = getAssetUrls({ baseUrl: "/tldraw" })
