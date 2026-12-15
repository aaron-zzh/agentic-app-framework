/**
 * 合并 Tailwind 类名，后写的覆盖先写的冲突类。语义组件自带一份，不依赖宿主的工具函数。
 *
 * @author AaronZZH & Kiro
 */

import { type ClassValue, clsx } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs))
}
