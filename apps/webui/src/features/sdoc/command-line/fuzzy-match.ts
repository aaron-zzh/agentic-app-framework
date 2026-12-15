/**
 * 模糊匹配：查询是文本的子序列即命中，返回命中字符的下标与得分。
 * 得分偏向连续命中、词首命中与靠前命中；整段包含时得分最高。
 * 算法取自 Kokonut UI Action Search Bar（MIT），按本项目代码风格整理。
 *
 * @example
 * fuzzyMatch("自由排列", "排列") // { score: 98, matches: [2, 3] }
 * fuzzyMatch("layout-split", "ls") // 命中 l 与 s（词首优先）
 *
 * @author AaronZZH & Kiro
 */

const WORD_BREAK = /[\s\-_/.]/
const WHITESPACE = /\s+/g

export interface FuzzyHit {
  score: number
  /** 命中字符在原文中的下标，用于加粗 */
  matches: number[]
}

function isWordStart(text: string, i: number) {
  return i === 0 || WORD_BREAK.test(text[i - 1] ?? "")
}

/** from 之后第一个以 ch 开头的词首；没有时原样返回 from */
function nextWordStart(text: string, ch: string, from: number) {
  for (let j = from; j < text.length; j++) {
    if (text[j] === ch && isWordStart(text, j)) return j
  }
  return from
}

function subsequence(text: string, query: string, preferWordStarts: boolean): FuzzyHit | null {
  const matches: number[] = []
  let score = 0
  let from = 0
  for (const ch of query) {
    let i = text.indexOf(ch, from)
    if (i < 0) return null
    const prev = matches.at(-1)
    // 不是接着上一个字符时，尽量跳到以 ch 开头的词首
    if (preferWordStarts && (prev === undefined || i !== prev + 1)) {
      i = nextWordStart(text, ch, i)
    }
    score += prev !== undefined && i === prev + 1 ? 6 : 1
    score += isWordStart(text, i) ? 8 : 0
    score -= prev === undefined ? i * 0.5 : (i - prev - 1) * 0.2
    matches.push(i)
    from = i + 1
  }
  return { score, matches }
}

/** 模糊匹配；query 不是 text 的子序列时为 null，query 为空时命中且得分为 0 */
export function fuzzyMatch(text: string, query: string): FuzzyHit | null {
  const t = text.toLowerCase()
  const q = query.toLowerCase().replace(WHITESPACE, "")
  if (!q) return { score: 0, matches: [] }
  const at = t.indexOf(q)
  if (at >= 0) {
    const matches = Array.from({ length: q.length }, (_, k) => at + k)
    return { score: 100 - at + (isWordStart(t, at) ? 30 : 0), matches }
  }
  return subsequence(t, q, true) ?? subsequence(t, q, false)
}

/**
 * 先匹配显示的名称；没命中时再匹配关键词（不显示的别名，如命令键、命令名），得分减半、不加粗。
 */
export function matchWithKeywords(
  label: string,
  keywords: readonly string[],
  query: string
): FuzzyHit | null {
  const onLabel = fuzzyMatch(label, query)
  if (onLabel) return onLabel
  let best: number | null = null
  for (const word of keywords) {
    const hit = fuzzyMatch(word, query)
    if (hit && (best === null || hit.score > best)) best = hit.score
  }
  return best === null ? null : { score: best / 2, matches: [] }
}
