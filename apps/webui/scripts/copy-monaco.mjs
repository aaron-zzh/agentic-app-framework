/**
 * 把 monaco-editor 的 min/vs 复制到 public/monaco/vs，供 @monaco-editor/react 本地加载（不依赖 CDN）。
 * 目标目录不纳入版本库；版本未变时跳过复制。
 */
import { cpSync, existsSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { createRequire } from "node:module"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const require = createRequire(import.meta.url)
const appRoot = join(dirname(fileURLToPath(import.meta.url)), "..")
const packageRoot = dirname(require.resolve("monaco-editor/package.json"))
const { version } = JSON.parse(readFileSync(join(packageRoot, "package.json"), "utf8"))

const source = join(packageRoot, "min", "vs")
const targetRoot = join(appRoot, "public", "monaco")
const target = join(targetRoot, "vs")
const versionFile = join(targetRoot, ".version")

if (existsSync(versionFile) && readFileSync(versionFile, "utf8").trim() === version && existsSync(target)) {
  process.exit(0)
}

rmSync(targetRoot, { recursive: true, force: true })
cpSync(source, target, { recursive: true })
writeFileSync(versionFile, version)
console.log(`monaco-editor ${version} 已复制到 public/monaco/vs`)
