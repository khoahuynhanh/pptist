import { nanoid } from 'nanoid'
import type { PPTElement, Slide, SlideBackground } from '@/types/slides'

/**
 * Một khối nội dung trong slide Markdown
 * - paragraph: một đoạn văn
 * - list: một danh sách gạch đầu dòng
 */
export type MarkdownBlock =
  | { type: 'paragraph'; text: string }
  | { type: 'list'; items: string[] }

/** Một slide đã tách từ Markdown: tiêu đề + các khối nội dung */
export interface MarkdownSlide {
  title: string
  blocks: MarkdownBlock[]
}

/** Kiểu dáng dùng khi dựng slide từ Markdown (lấy theo theme hiện tại của deck) */
export interface MarkdownSlideStyle {
  width: number
  height: number
  fontName: string
  fontColor: string
  backgroundColor: string
}

const TITLE_FONT_SIZE = 36
const BODY_FONT_SIZE = 20

const escapeHtml = (text: string) =>
  text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')

/** Chuyển **đậm** / *nghiêng* trong văn bản thuần thành thẻ HTML */
const inlineToHtml = (text: string) => {
  const escaped = escapeHtml(text)
  return escaped
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>')
}

const isSlideBreak = (line: string) => /^---+\s*$/.test(line)
const isTableRow = (line: string) => line.startsWith('|')

const matchHeading = (line: string) => {
  const match = /^(#{1,6})\s+(.*)$/.exec(line)
  return match ? { level: match[1].length, text: match[2].trim() } : null
}

/**
 * Tách văn bản Markdown thành danh sách slide.
 * - `# ` bắt đầu slide mới (dòng này làm tiêu đề)
 * - `## ` trở xuống thành đoạn văn thường (bỏ dấu #)
 * - `- ` hoặc `* ` thành gạch đầu dòng (gom liên tiếp thành một danh sách)
 * - `---` ngắt slide
 * - Dòng thường thành đoạn văn (các dòng liền nhau gộp thành một đoạn)
 * - Bảng (dòng bắt đầu bằng `|`) và khối code (``` ... ```) bị bỏ qua
 * - Slide rỗng (không tiêu đề, không nội dung) bị loại bỏ
 */
export const parseMarkdown = (text: string): MarkdownSlide[] => {
  const slides: MarkdownSlide[] = []
  let current: MarkdownSlide = { title: '', blocks: [] }
  let paragraphLines: string[] = []
  let listItems: string[] = []
  let inCodeBlock = false

  const flushParagraph = () => {
    if (!paragraphLines.length) return
    current.blocks.push({ type: 'paragraph', text: paragraphLines.join(' ') })
    paragraphLines = []
  }

  const flushList = () => {
    if (!listItems.length) return
    current.blocks.push({ type: 'list', items: [...listItems] })
    listItems = []
  }

  const flushSlide = () => {
    flushParagraph()
    flushList()
    if (current.title || current.blocks.length) slides.push(current)
    current = { title: '', blocks: [] }
  }

  for (const rawLine of text.split('\n')) {
    const line = rawLine.trim()

    if (!line) {
      flushParagraph()
      flushList()
      continue
    }
    if (/^```/.test(line)) {
      inCodeBlock = !inCodeBlock
      continue
    }
    if (inCodeBlock || isTableRow(line)) continue

    const heading = matchHeading(line)
    if (heading) {
      if (heading.level === 1) {
        flushSlide()
        current.title = heading.text
      }
      else {
        // Tiêu đề cấp 2 trở xuống thành một đoạn văn riêng (bỏ dấu #)
        flushParagraph()
        flushList()
        current.blocks.push({ type: 'paragraph', text: heading.text })
      }
      continue
    }
    if (isSlideBreak(line)) {
      flushSlide()
      continue
    }

    const bullet = /^[-*]\s+(.*)$/.exec(line)
    if (bullet) {
      flushParagraph()
      listItems.push(bullet[1].trim())
      continue
    }

    flushList()
    paragraphLines.push(line)
  }

  flushSlide()
  return slides
}

/** Dựng các đối tượng Slide của app từ kết quả parse Markdown */
export const buildSlidesFromMarkdown = (mdSlides: MarkdownSlide[], style: MarkdownSlideStyle): Slide[] => {
  const { width, height, fontName, fontColor, backgroundColor } = style
  const margin = 60
  const contentWidth = width - margin * 2

  return mdSlides.map(md => {
    const elements: PPTElement[] = []
    const background: SlideBackground = { type: 'solid', color: backgroundColor }

    if (md.title) {
      elements.push({
        type: 'text',
        id: nanoid(10),
        left: margin,
        top: 36,
        width: contentWidth,
        height: 64,
        rotate: 0,
        defaultFontName: fontName,
        defaultColor: fontColor,
        content: `<p><strong><span style="font-size: ${TITLE_FONT_SIZE}px;">${inlineToHtml(md.title)}</span></strong></p>`,
        lineHeight: 1.2,
        textType: 'title',
      })
    }

    if (md.blocks.length) {
      const contentHtml = md.blocks.map(block => {
        if (block.type === 'list') {
          const items = block.items.map(item => `<li><p><span style="font-size: ${BODY_FONT_SIZE}px;">${inlineToHtml(item)}</span></p></li>`).join('')
          return `<ul>${items}</ul>`
        }
        return `<p><span style="font-size: ${BODY_FONT_SIZE}px;">${inlineToHtml(block.text)}</span></p>`
      }).join('')

      elements.push({
        type: 'text',
        id: nanoid(10),
        left: margin,
        top: md.title ? 120 : 40,
        width: contentWidth,
        height: height - (md.title ? 160 : 80),
        rotate: 0,
        defaultFontName: fontName,
        defaultColor: fontColor,
        content: contentHtml,
        lineHeight: 1.6,
        textType: 'content',
      })
    }

    return {
      id: nanoid(10),
      elements,
      background,
      type: 'content',
    }
  })
}
