/**
 * 自动开发：项目任务看板。
 * @author AaronZZH & Kiro
 */

import { parseId } from "@/sections/auto-dev/parse-id"
import { AutoDevBoardView } from "@/sections/auto-dev/view/AutoDevBoardView"

export default async function Page({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params
  return <AutoDevBoardView projectId={parseId(projectId)} />
}
