/**
 * 文档中以名称记录的图标 → lucide 组件；未登记的名称显示通用方块图标。
 *
 * @author AaronZZH & Kiro
 */

import {
  BookCheck,
  Bot,
  ChartColumn,
  Clapperboard,
  Clock,
  Columns2,
  Columns3,
  FolderKanban,
  Globe,
  GraduationCap,
  Inbox,
  Landmark,
  LayoutDashboard,
  LayoutGrid,
  LayoutTemplate,
  Library,
  type LucideIcon,
  Mic,
  Network,
  NotebookPen,
  Orbit,
  PanelBottom,
  PanelRight,
  PenTool,
  Presentation,
  Settings,
  Shapes,
  Sparkles,
  Square,
  Star,
  SunMoon,
  Tags,
  Trash2,
  Users
} from "lucide-react"

const ICONS: Record<string, LucideIcon> = {
  "book-check": BookCheck,
  bot: Bot,
  "chart-column": ChartColumn,
  clapperboard: Clapperboard,
  clock: Clock,
  "columns-2": Columns2,
  "columns-3": Columns3,
  globe: Globe,
  "graduation-cap": GraduationCap,
  inbox: Inbox,
  landmark: Landmark,
  "layout-dashboard": LayoutDashboard,
  "layout-grid": LayoutGrid,
  "layout-template": LayoutTemplate,
  "folder-kanban": FolderKanban,
  library: Library,
  mic: Mic,
  network: Network,
  "notebook-pen": NotebookPen,
  orbit: Orbit,
  "panel-bottom": PanelBottom,
  "panel-right": PanelRight,
  "pen-tool": PenTool,
  presentation: Presentation,
  settings: Settings,
  shapes: Shapes,
  sparkles: Sparkles,
  square: Square,
  star: Star,
  "sun-moon": SunMoon,
  tags: Tags,
  trash: Trash2,
  users: Users
}

export function getSdocIcon(name: string): LucideIcon {
  return ICONS[name] ?? Square
}
