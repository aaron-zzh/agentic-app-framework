/**
 * 语义组件共用的基础样式（类名）：按钮与徽标。只用主题变量，跟随宿主的亮暗与主题色；不依赖宿主的 UI 组件库。
 *
 * @author AaronZZH & Kiro
 */

/** 描边小按钮 */
export const BUTTON_OUTLINE_SM =
  "inline-flex h-8 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-md border bg-background px-3 font-medium text-sm shadow-xs outline-none transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0"

/** 次要徽标 */
export const BADGE_SECONDARY =
  "inline-flex shrink-0 items-center rounded-md bg-secondary px-2 py-0.5 font-medium text-secondary-foreground text-xs"

/** 主色小按钮 */
export const BUTTON_PRIMARY_SM =
  "inline-flex h-8 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-md bg-primary px-3 font-medium text-primary-foreground text-sm shadow-xs outline-none transition-colors hover:bg-primary/90 focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0"

/** 无底色小按钮 */
export const BUTTON_GHOST_SM =
  "inline-flex h-8 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-3 font-medium text-muted-foreground text-sm outline-none transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0"
