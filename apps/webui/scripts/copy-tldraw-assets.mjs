/**
 * 把 @tldraw/assets 的 embed-icons / fonts / icons / translations 复制到 public/tldraw，
 * 供 tldraw 画布本地加载（不依赖 cdn.tldraw.com）。目标目录不纳入版本库；版本未变时跳过复制。
 */
import { cpSync, existsSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { createRequire } from "node:module"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const require = createRequire(import.meta.url)
const appRoot = join(dirname(fileURLToPath(import.meta.url)), "..")
const packageRoot = dirname(require.resolve("@tldraw/assets/selfHosted"))
const { version } = JSON.parse(readFileSync(join(packageRoot, "package.json"), "utf8"))

const FOLDERS = ["embed-icons", "fonts", "icons", "translations"]
const targetRoot = join(appRoot, "public", "tldraw")
const versionFile = join(targetRoot, ".version")

const upToDate =
  existsSync(versionFile) &&
  readFileSync(versionFile, "utf8").trim() === version &&
  FOLDERS.every((folder) => existsSync(join(targetRoot, folder)))

if (upToDate) process.exit(0)

rmSync(targetRoot, { recursive: true, force: true })
for (const folder of FOLDERS) {
  cpSync(join(packageRoot, folder), join(targetRoot, folder), { recursive: true })
}
writeFileSync(versionFile, version)
console.log(`@tldraw/assets ${version} 已复制到 public/tldraw`)
