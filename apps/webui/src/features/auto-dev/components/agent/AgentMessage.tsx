/**
 * 助理或用户的一条消息气泡，助理消息按 Markdown 渲染
 * @author AaronZZH & Kiro
 */

"use client"

import Markdown from "react-markdown"
import { cn } from "@/lib/utils/cn"

interface AgentMessageProps {
  role: "user" | "agent"
  text: string
}

export function AgentMessage({ role, text }: AgentMessageProps) {
  const isUser = role === "user"
  return (
    <div className={cn("flex", isUser ? "justify-end" : "justify-start")}>
      <div
        className={cn(
          "max-w-[92%] rounded-2xl px-3.5 py-2 text-sm",
          isUser ? "bg-primary text-primary-foreground" : "bg-muted text-foreground"
        )}
      >
        {isUser ? (
          <p className="whitespace-pre-wrap break-words">{text}</p>
        ) : (
          <div className="prose prose-sm dark:prose-invert max-w-none prose-pre:overflow-x-auto break-words">
            <Markdown>{text}</Markdown>
          </div>
        )}
      </div>
    </div>
  )
}
