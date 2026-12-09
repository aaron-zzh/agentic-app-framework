/**
 * Monaco 本地加载配置：@monaco-editor/react 默认从 jsdelivr CDN 拉取，内网或无法访问 CDN 时编辑器无法初始化。
 * 改为加载由 scripts/copy-monaco.mjs 复制到 public/monaco/vs 的同版本文件。使用 Monaco 的组件导入本模块即可。
 */
import { loader } from "@monaco-editor/react"

loader.config({ paths: { vs: "/monaco/vs" } })
