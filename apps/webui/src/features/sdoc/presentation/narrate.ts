/**
 * 按句配音（剪辑插件）：讲稿分句后逐句调用现有流式 TTS（16 kHz、单声道、16 位 PCM），
 * 每句时长 = 字节数 ÷ 32000 秒；各句 PCM 拼接为本页音频（WAV），句子时间点由拼接结果直接得出。
 * TTS 接口不返回时间点，也不需要它返回（见 docs/design/sdoc/presentation.md「配音与数字人」）。
 *
 * @example
 * const result = await narrate("第一句。第二句。", "", "p3-voice", signal)
 * // { wav: Blob, cues: [{ id: "p3-voice-c1", text: "第一句。", startMs: 0, endMs: 1830 }, …], durationMs }
 *
 * @author AaronZZH & Kiro
 */

import { serverTtsStream } from "@/lib/store/voice-config"
import type { CaptionCue } from "../sense-ui/core/model/content.schema"
import { splitSentences } from "../sense-ui/core/timeline/paged-timeline"

const SAMPLE_RATE = 16000
const BYTES_PER_MS = (SAMPLE_RATE * 2) / 1000
/** 句间留白 */
const GAP_MS = 200

export interface NarrationResult {
  wav: Blob
  cues: CaptionCue[]
  durationMs: number
}

/** 一句的 PCM：拼接各分片，去掉不成对的末尾字节 */
async function synthesize(text: string, voice: string, signal?: AbortSignal): Promise<Uint8Array> {
  const chunks: Uint8Array[] = []
  await serverTtsStream(text, voice, (chunk) => chunks.push(new Uint8Array(chunk)), signal)
  const total = chunks.reduce((sum, chunk) => sum + chunk.byteLength, 0)
  const pcm = new Uint8Array(total - (total % 2))
  let offset = 0
  for (const chunk of chunks) {
    pcm.set(chunk.subarray(0, Math.min(chunk.byteLength, pcm.byteLength - offset)), offset)
    offset += chunk.byteLength
  }
  return pcm
}

function wavHeader(dataBytes: number): ArrayBuffer {
  const header = new ArrayBuffer(44)
  const view = new DataView(header)
  const ascii = (at: number, text: string) => {
    for (let i = 0; i < text.length; i++) view.setUint8(at + i, text.charCodeAt(i))
  }
  ascii(0, "RIFF")
  view.setUint32(4, 36 + dataBytes, true)
  ascii(8, "WAVE")
  ascii(12, "fmt ")
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true) // PCM
  view.setUint16(22, 1, true) // 单声道
  view.setUint32(24, SAMPLE_RATE, true)
  view.setUint32(28, SAMPLE_RATE * 2, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  ascii(36, "data")
  view.setUint32(40, dataBytes, true)
  return header
}

/** 合成一页讲稿；idPrefix 保证句子 id 全文档唯一 */
export async function narrate(
  transcript: string,
  voice: string,
  idPrefix: string,
  signal?: AbortSignal
): Promise<NarrationResult> {
  const sentences = splitSentences(transcript)
  if (sentences.length === 0) throw new Error("讲稿为空，无法配音")
  const gap = new Uint8Array(GAP_MS * BYTES_PER_MS)
  const parts: Uint8Array[] = []
  const cues: CaptionCue[] = []
  let startMs = 0
  for (const [i, text] of sentences.entries()) {
    const pcm = await synthesize(text, voice, signal)
    const durationMs = Math.round(pcm.byteLength / BYTES_PER_MS)
    cues.push({ id: `${idPrefix}-c${i + 1}`, text, startMs, endMs: startMs + durationMs })
    parts.push(pcm, gap)
    startMs += durationMs + GAP_MS
  }
  const dataBytes = parts.reduce((sum, part) => sum + part.byteLength, 0)
  const wav = new Blob([wavHeader(dataBytes), ...parts.map((part) => part.slice().buffer)], {
    type: "audio/wav"
  })
  return { wav, cues, durationMs: startMs }
}
