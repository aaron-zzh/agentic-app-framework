/**
 * 数字座舱内置的数据源：myStats（个人统计）。组件树用 { "@path": "/source/myStats/docCount" } 绑定。
 * 查询键与「我的」页面、仪表盘卡片用的一致（sdocQueryKeys.myStats），共用一份缓存。
 *
 * @author AaronZZH & Kiro
 */

import { z } from "zod"
import { sdocQueryKeys } from "../data/queries"
import { createSourceRegistry } from "../runtime/source-registry"
import { semantic } from "../sense-ui/core/semantics"

const countItem = z.object({ name: z.string(), count: z.number() })

/** 个人统计的结果形状（与 DocResolver.getMyStats 一致），字段带语义标注 */
const myStatsSchema = z.object({
  docCount: z.number().meta(semantic("quantity", "文档数（不含已删除）")),
  spaceCount: z.number().meta(semantic("quantity", "空间数")),
  knowledgeCount: z.number().meta(semantic("quantity", "知识点数")),
  favoriteCount: z.number().meta(semantic("quantity", "收藏数")),
  inboxCount: z.number().meta(semantic("quantity", "收集箱待整理数")),
  byType: z.array(countItem).meta(semantic("distribution", "按业务类型计数")),
  topTags: z.array(countItem).meta(semantic("distribution", "按标签计数")),
  learning: z
    .object({
      weekMinutes: z.number().meta(semantic("quantity", "本周学习时长（分钟），示例数据")),
      streakDays: z.number().meta(semantic("quantity", "连续学习天数，示例数据")),
      reviewDue: z.number().meta(semantic("quantity", "待复习项数，示例数据")),
      reviewDoneRate: z.number().meta(semantic("ratio", "复习完成率，示例数据")),
      daily: z
        .array(z.object({ day: z.string(), minutes: z.number() }))
        .meta(semantic("series", "每日学习时长，示例数据"))
    })
    .describe("学习统计，学习记录接入前为示例")
})

export const builtinSources = createSourceRegistry([
  {
    key: "myStats",
    label: "个人统计",
    description: "当前用户的文档、知识与学习统计",
    schema: myStatsSchema,
    query: (docs) => ({ queryKey: sdocQueryKeys.myStats(), queryFn: () => docs.getMyStats() })
  }
])
