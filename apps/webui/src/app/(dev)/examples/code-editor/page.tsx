"use client"

/**
 * 代码编辑器示例页——Monaco Editor（@monaco-editor/react）
 * 路由：/examples/code-editor
 * 演示：多语言高亮、光标状态、格式化、主题跟随暗色模式、左右对比（DiffEditor）
 * @author AaronZZH & Kiro
 */

import Editor, { DiffEditor, type OnMount } from "@monaco-editor/react"
import { useTheme } from "next-themes"
import { useRef, useState } from "react"
import { PageContainer } from "@/components/common/PageContainer"
import { Button } from "@/components/ui/button"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { TypographyH1, TypographyMuted } from "@/components/ui/typography"
import "@/lib/monaco/configure-monaco"

type MonacoEditor = Parameters<OnMount>[0]

type LangId = "typescript" | "json" | "java" | "sql" | "python" | "markdown"

const LANGUAGES: { id: LangId; label: string; code: string }[] = [
  {
    id: "typescript",
    label: "TypeScript",
    code: `interface User {
  id: number
  name: string
}

export async function fetchUser(id: number): Promise<User> {
  const res = await fetch(\`/api/users/\${id}\`)
  if (!res.ok) throw new Error("请求失败")
  return res.json()
}
`
  },
  {
    id: "json",
    label: "JSON",
    code: `{
  "name": "aaf",
  "private": true,
  "scripts": { "check": "nx run-many -t lint test typecheck build" }
}
`
  },
  {
    id: "java",
    label: "Java",
    code: `@RestController
@RequestMapping("/examples")
public class HelloController {

    @GetMapping("/hello")
    public String hello(@RequestParam String name) {
        return "你好，" + name;
    }
}
`
  },
  {
    id: "sql",
    label: "SQL",
    code: `SELECT d.name AS dept, COUNT(*) AS headcount, AVG(e.salary) AS avg_salary
FROM employee e
JOIN department d ON d.id = e.dept_id
WHERE e.status = 'ACTIVE'
GROUP BY d.name
ORDER BY headcount DESC;
`
  },
  {
    id: "python",
    label: "Python",
    code: `def fibonacci(n: int) -> list[int]:
    result = [0, 1]
    while len(result) < n:
        result.append(result[-1] + result[-2])
    return result[:n]


print(fibonacci(10))
`
  },
  {
    id: "markdown",
    label: "Markdown",
    code: `# 标题

- 列表项一
- 列表项二

\`\`\`ts
const answer = 42
\`\`\`
`
  }
]

const DIFF_ORIGINAL = `function sum(list) {
  var total = 0
  for (var i = 0; i < list.length; i++) {
    total += list[i]
  }
  return total
}
`

const DIFF_MODIFIED = `function sum(list: number[]): number {
  return list.reduce((total, item) => total + item, 0)
}
`

export default function CodeEditorExamplePage() {
  const { resolvedTheme } = useTheme()
  const monacoTheme = resolvedTheme === "dark" ? "vs-dark" : "vs"

  const [lang, setLang] = useState<LangId>("typescript")
  // 每种语言各自保留编辑内容，切换语言不会丢失
  const [codes, setCodes] = useState<Record<LangId, string>>(
    () => Object.fromEntries(LANGUAGES.map((l) => [l.id, l.code])) as Record<LangId, string>
  )
  const [cursor, setCursor] = useState({ line: 1, column: 1 })
  const editorRef = useRef<MonacoEditor | null>(null)

  const code = codes[lang]

  return (
    <PageContainer maxWidth="lg">
      <div className="mb-6 space-y-2">
        <TypographyH1>代码编辑器</TypographyH1>
        <TypographyMuted>
          Monaco Editor（VS Code
          同款内核）：语法高亮、智能缩进、格式化与差异对比，主题跟随亮暗模式。
        </TypographyMuted>
      </div>

      <Tabs defaultValue="editor">
        <TabsList variant="line">
          <TabsTrigger value="editor">编辑器</TabsTrigger>
          <TabsTrigger value="diff">差异对比</TabsTrigger>
        </TabsList>

        <TabsContent value="editor" keepMounted={false} className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            {LANGUAGES.map((l) => (
              <Button
                key={l.id}
                size="sm"
                variant={l.id === lang ? "default" : "outline"}
                onClick={() => setLang(l.id)}
              >
                {l.label}
              </Button>
            ))}
            <Button
              size="sm"
              variant="ghost"
              className="ml-auto"
              onClick={() => editorRef.current?.getAction("editor.action.formatDocument")?.run()}
            >
              格式化
            </Button>
          </div>

          <div className="overflow-hidden rounded-lg border">
            <Editor
              height={420}
              language={lang}
              theme={monacoTheme}
              value={code}
              onChange={(value) => setCodes((prev) => ({ ...prev, [lang]: value ?? "" }))}
              onMount={(editor) => {
                editorRef.current = editor
                editor.onDidChangeCursorPosition((e) =>
                  setCursor({ line: e.position.lineNumber, column: e.position.column })
                )
              }}
              options={{
                minimap: { enabled: false },
                fontSize: 13,
                tabSize: 2,
                automaticLayout: true,
                scrollBeyondLastLine: false
              }}
            />
          </div>
          <TypographyMuted className="text-xs">
            行 {cursor.line}，列 {cursor.column} · {code.length} 个字符
          </TypographyMuted>
        </TabsContent>

        <TabsContent value="diff" keepMounted={false} className="space-y-3">
          <TypographyMuted className="text-xs">
            左侧为修改前，右侧为修改后，右侧可直接编辑。
          </TypographyMuted>
          <div className="overflow-hidden rounded-lg border">
            <DiffEditor
              height={420}
              language="typescript"
              theme={monacoTheme}
              original={DIFF_ORIGINAL}
              modified={DIFF_MODIFIED}
              options={{
                renderSideBySide: true,
                minimap: { enabled: false },
                fontSize: 13,
                automaticLayout: true,
                scrollBeyondLastLine: false
              }}
            />
          </div>
        </TabsContent>
      </Tabs>
    </PageContainer>
  )
}
