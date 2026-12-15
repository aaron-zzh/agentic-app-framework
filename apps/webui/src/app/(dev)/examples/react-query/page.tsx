"use client"

/**
 * React Query 示例页——TanStack Query 基础用法
 * 路由：/examples/react-query
 * 演示：useQuery 缓存与状态、useMutation + invalidateQueries、乐观更新与失败回滚
 * 数据来自内存里的模拟接口（带延迟），无需后端
 * @author AaronZZH & Kiro
 */

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { PageContainer } from "@/components/common/PageContainer"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { TypographyH1, TypographyMuted } from "@/components/ui/typography"

interface Todo {
  id: number
  title: string
  done: boolean
}

const TODOS_KEY = ["examples", "react-query", "todos"] as const

// ===== 模拟服务端：内存数据 + 网络延迟 =====

let serverTodos: Todo[] = [
  { id: 1, title: "阅读 TanStack Query 文档", done: true },
  { id: 2, title: "用 useQuery 获取列表", done: false },
  { id: 3, title: "用 useMutation 提交变更", done: false }
]
let nextId = 4

const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

async function fetchTodos(): Promise<Todo[]> {
  await delay(600)
  return serverTodos.map((t) => ({ ...t }))
}

async function createTodo(title: string): Promise<Todo> {
  await delay(400)
  const todo: Todo = { id: nextId++, title, done: false }
  serverTodos = [...serverTodos, todo]
  return todo
}

async function toggleTodo(id: number): Promise<void> {
  await delay(400)
  serverTodos = serverTodos.map((t) => (t.id === id ? { ...t, done: !t.done } : t))
}

export default function ReactQueryExamplePage() {
  const queryClient = useQueryClient()
  const [title, setTitle] = useState("")

  // 查询：结果按 queryKey 缓存，staleTime 内重复挂载不会重新请求
  const todosQuery = useQuery({
    queryKey: TODOS_KEY,
    queryFn: fetchTodos,
    staleTime: 10_000
  })

  // 变更：成功后让列表缓存失效，触发重新获取
  const createMutation = useMutation({
    mutationFn: createTodo,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: TODOS_KEY })
  })

  // 乐观更新：先改缓存让界面立即响应，失败时回滚，结束后再与服务端对齐
  const toggleMutation = useMutation({
    mutationFn: toggleTodo,
    onMutate: async (id: number) => {
      await queryClient.cancelQueries({ queryKey: TODOS_KEY })
      const previous = queryClient.getQueryData<Todo[]>(TODOS_KEY)
      queryClient.setQueryData<Todo[]>(TODOS_KEY, (old) =>
        old?.map((t) => (t.id === id ? { ...t, done: !t.done } : t))
      )
      return { previous }
    },
    onError: (_error, _id, context) => {
      if (context?.previous) queryClient.setQueryData(TODOS_KEY, context.previous)
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: TODOS_KEY })
  })

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const value = title.trim()
    if (!value) return
    createMutation.mutate(value, { onSuccess: () => setTitle("") })
  }

  return (
    <PageContainer maxWidth="md">
      <div className="mb-6 space-y-2">
        <TypographyH1>React Query</TypographyH1>
        <TypographyMuted>
          TanStack Query
          管理服务端状态：缓存、后台刷新、变更后失效与乐观更新。数据为内存模拟，刷新页面前保持。
        </TypographyMuted>
      </div>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <CardTitle>待办列表</CardTitle>
          <div className="flex items-center gap-2">
            <Badge variant="outline">status: {todosQuery.status}</Badge>
            <Badge variant={todosQuery.isFetching ? "default" : "outline"}>
              {todosQuery.isFetching ? "fetching" : "idle"}
            </Badge>
            <Button
              size="sm"
              variant="outline"
              disabled={todosQuery.isFetching}
              onClick={() => todosQuery.refetch()}
            >
              重新获取
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <form onSubmit={handleSubmit} className="flex gap-2">
            <Input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="输入待办事项"
              disabled={createMutation.isPending}
            />
            <Button type="submit" disabled={createMutation.isPending || !title.trim()}>
              {createMutation.isPending ? "添加中…" : "添加"}
            </Button>
          </form>

          {todosQuery.isPending && <TypographyMuted>加载中…</TypographyMuted>}
          {todosQuery.isError && (
            <p className="text-destructive text-sm">加载失败：{todosQuery.error.message}</p>
          )}

          <ul className="divide-y rounded-lg border">
            {todosQuery.data?.map((todo) => (
              <li key={todo.id}>
                <label className="flex cursor-pointer items-center gap-3 px-4 py-3 text-sm">
                  <input
                    type="checkbox"
                    checked={todo.done}
                    onChange={() => toggleMutation.mutate(todo.id)}
                  />
                  <span className={todo.done ? "text-muted-foreground line-through" : undefined}>
                    {todo.title}
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </PageContainer>
  )
}
