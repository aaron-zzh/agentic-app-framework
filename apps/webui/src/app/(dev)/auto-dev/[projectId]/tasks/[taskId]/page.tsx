/**
 * 自动开发：任务详情。
 * @author AaronZZH & Kiro
 */

import { parseId } from "@/sections/auto-dev/parse-id"
import { AutoDevTaskView } from "@/sections/auto-dev/view/AutoDevTaskView"

export default async function Page({
  params
}: {
  params: Promise<{ projectId: string; taskId: string }>
}) {
  const { projectId, taskId } = await params
  return <AutoDevTaskView projectId={parseId(projectId)} taskId={parseId(taskId)} />
}
