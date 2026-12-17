/**
 * 组装演示（导入插件，与格式无关）：读取器的中间结构 Deck + 已上传的平台文件 → 一份「演示」文档（尚未保存）。
 * - 单元树：根 section → pdf 单元（有 PDF 时）、封面单元（有封面时）、章节 section（有书签时）→ 页 section →
 *   该页的标题、正文、图片与空讲稿 narration；
 * - 分页视图：每页按背景套版式——PDF 原页（pdf-page）、整页图片（图片页）、标题加正文（标题页），有封面时首页为封面；
 *   设计尺寸按 Deck 的首页尺寸与舞台比例取，有封面或标题页时固定为标准比例；视图级轨道放数字人；
 * - 素材全部引用平台文件（sys.file），外部图片引用地址（url）。
 * ID 都是新的 UUIDv7；同一文件两次导入得到相同结构（ID 与短码除外）。
 *
 * @author AaronZZH & Kiro
 */

import type { SdocDocSummary } from "../data/fixtures"
import { newShortCode, newUuidV7 } from "../data/imported-docs"
import {
  avatarTrack,
  coverPage,
  DESIGN_16_9,
  designFor,
  imagePageWithCaption,
  pdfPageWithCaption,
  type StageRatio,
  titledPage
} from "../data/presentation"
import type { AssetRef, ContentUnit } from "../sense-ui/core/model/content.schema"
import type { PagedView } from "../sense-ui/core/model/paged-view.schema"
import type { Deck } from "./readers/types"

/** 已上传为平台文件的原文件 */
export interface UploadedFile {
  fileId: number
  url: string
}

function fileAsset(
  file: File,
  uploaded: Map<File, UploadedFile>,
  mediaType: "image" | "document"
): AssetRef {
  const stored = uploaded.get(file)
  if (!stored) throw new Error(`${file.name} 还没有上传完成`)
  return { source: "sys.file", id: String(stored.fileId), hint: { mediaType } }
}

export function assembleDeck(
  deck: Deck,
  uploaded: Map<File, UploadedFile>,
  options: { ratio: StageRatio; summary: string }
): SdocDocSummary {
  // 封面与标题页按标准尺寸排版；只有 PDF 页或图片页时才跟随原文件比例
  const textual = Boolean(deck.cover) || deck.pages.some((page) => !page.background)
  const design = textual || !deck.firstSize ? DESIGN_16_9 : designFor(deck.firstSize, options.ratio)
  const units: ContentUnit[] = []
  const rootChildren: string[] = []
  const pages: PagedView["pages"] = []
  const pageSections: string[] = []

  let pdfUnit: string | undefined
  if (deck.pdf) {
    pdfUnit = newUuidV7()
    units.push({
      id: pdfUnit,
      semantic: "pdf",
      slot: "pdf",
      data: {
        asset: fileAsset(deck.pdf.file, uploaded, "document"),
        pageCount: deck.pdf.pageCount,
        pageSizes: deck.pdf.pageSizes
      }
    })
    rootChildren.push(pdfUnit)
  }

  if (deck.cover) {
    const section = newUuidV7()
    const title = newUuidV7()
    const subtitle = newUuidV7()
    units.push(
      { id: section, semantic: "section", data: { title: "封面" }, children: [title, subtitle] },
      {
        id: title,
        semantic: "heading",
        slot: "cover.title",
        data: { text: deck.cover.title, level: 1 }
      },
      {
        id: subtitle,
        semantic: "text",
        slot: "cover.subtitle",
        data: { paragraphs: [{ text: deck.cover.subtitle }] }
      }
    )
    rootChildren.push(section)
    pages.push(coverPage(newUuidV7(), { title, subtitle }, design))
  }

  deck.pages.forEach((page, i) => {
    const section = newUuidV7()
    const voice = newUuidV7()
    const children: string[] = []
    let titleUnit: string | undefined
    let textUnit: string | undefined
    let imageUnit: string | undefined
    if (page.title) {
      titleUnit = newUuidV7()
      units.push({ id: titleUnit, semantic: "heading", data: { text: page.title, level: 2 } })
      children.push(titleUnit)
    }
    if (page.texts.length > 0) {
      textUnit = newUuidV7()
      units.push({ id: textUnit, semantic: "text", data: { paragraphs: page.texts } })
      children.push(textUnit)
    }
    if (page.background?.kind === "image") {
      imageUnit = newUuidV7()
      const { width, height } = page.background.size
      units.push({
        id: imageUnit,
        semantic: "image",
        data: {
          asset: {
            ...fileAsset(page.background.file, uploaded, "image"),
            hint: { mediaType: "image", width, height }
          }
        }
      })
      children.push(imageUnit)
    } else if (page.imageUrl) {
      imageUnit = newUuidV7()
      units.push({
        id: imageUnit,
        semantic: "image",
        data: { asset: { source: "url", id: page.imageUrl, hint: { mediaType: "image" } } }
      })
      children.push(imageUnit)
    }
    units.push(
      {
        id: section,
        semantic: "section",
        data: { title: page.title ?? `第 ${i + 1} 页` },
        children: [...children, voice]
      },
      { id: voice, semantic: "narration", data: { transcript: "", cues: [], timing: "estimated" } }
    )
    pageSections.push(section)

    const pageId = newUuidV7()
    if (page.background?.kind === "pdf-page" && pdfUnit) {
      pages.push(
        pdfPageWithCaption(
          pageId,
          { pdf: pdfUnit, narration: voice, source: section },
          page.background.page,
          design
        )
      )
    } else if (page.background?.kind === "image" && imageUnit) {
      pages.push(
        imagePageWithCaption(
          pageId,
          { image: imageUnit, narration: voice, source: section },
          design
        )
      )
    } else {
      // 标题页：没有标题时用正文第一段作标题
      const heading = titleUnit ?? newUuidV7()
      if (!titleUnit)
        units.push({ id: heading, semantic: "heading", data: { text: `第 ${i + 1} 页`, level: 2 } })
      pages.push(
        titledPage(
          pageId,
          { title: heading, text: textUnit, image: imageUnit, narration: voice, source: section },
          design
        )
      )
    }
  })

  // 章节（PDF 书签）：每章包含从它的页到下一章之前的页；第一章之前的页直接挂在根下
  const chapters = deck.chapters
  const firstChapterPage = chapters[0]?.page ?? pageSections.length + 1
  rootChildren.push(...pageSections.slice(0, firstChapterPage - 1))
  chapters.forEach((chapter, i) => {
    const end = (chapters[i + 1]?.page ?? pageSections.length + 1) - 1
    const id = newUuidV7()
    units.push({
      id,
      semantic: "section",
      data: { title: chapter.title },
      children: pageSections.slice(chapter.page - 1, end)
    })
    rootChildren.push(id)
  })

  const root = newUuidV7()
  units.push({ id: root, semantic: "section", data: { title: deck.title }, children: rootChildren })

  return {
    uid: newUuidV7(),
    // 占位：新建时短码由后端生成，这里的不提交
    shortCode: newShortCode(() => false),
    title: deck.title,
    kind: "document",
    typeName: "演示",
    icon: "presentation",
    summary: options.summary,
    tags: [],
    updatedAt: new Date().toISOString(),
    views: ["paged", "outline", "text", "source"],
    defaultView: "paged",
    content: {
      root,
      units: Object.fromEntries(units.map((unit) => [unit.id, unit])),
      relations: []
    },
    layouts: { paged: { design, pages, tracks: [avatarTrack(design)] } }
  }
}
