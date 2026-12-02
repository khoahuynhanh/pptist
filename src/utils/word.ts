import { nanoid } from 'nanoid'
import type { PPTElement, Slide, SlideBackground } from '@/types/slides'

/**
 * Nhập Word (.docx) → slide, theo cùng pattern với src/utils/markdown.ts.
 * Luồng: mammoth.convertToHtml({ arrayBuffer }) → parseWord(html) → buildSlidesFromWord(...)
 * - <h1> bắt đầu slide mới (làm tiêu đề)
 * - <h2> thành dòng phụ đề đậm trong slide
 * - <p> và <li> thành nội dung (chỉ giữ đậm / nghiêng / gạch chân, bỏ màu và cỡ chữ gốc → theo theme)
 * - <img> giữ lại thành ảnh trên slide (đặt bên dưới phần chữ, rộng tối đa 400px, giữ tỉ lệ)
 * - <table> gộp thành chữ: mỗi hàng nối các ô bằng " | "
 * - Màu chữ, cỡ chữ lạ, header/footer, chú thích... được đơn giản hóa về style của theme
 * - Slide rỗng (không tiêu đề, không nội dung, không ảnh) bị loại bỏ
 */
export type WordBlock =
  | { type: 'paragraph'; html: string }
  | { type: 'subtitle'; html: string }
  | { type: 'list'; items: string[] }
  | { type: 'table'; rows: string[]; headerRow: boolean }
  | { type: 'image'; src: string; width: number; height: number }

/** Một slide đã tách từ Word: tiêu đề + các khối nội dung */
export interface WordSlide {
  title: string
  blocks: WordBlock[]
}

/** Kiểu dáng dùng khi dựng slide từ Word (lấy theo theme hiện tại của deck) */
export interface WordSlideStyle {
  width: number
  height: number
  fontName: string
  fontColor: string
  backgroundColor: string
}

/** Thống kê những gì đã xảy ra trong lúc parse (để báo cho user sau khi nhập) */
export interface WordParseStats {
  tableCount: number
  imageCount: number
  droppedImageCount: number
}

export interface WordParseResult {
  slides: WordSlide[]
  stats: WordParseStats
}

type WordImageBlock = Extract<WordBlock, { type: 'image' }>

const TITLE_FONT_SIZE = 36
const SUBTITLE_FONT_SIZE = 24
const BODY_FONT_SIZE = 20
const MAX_IMAGE_WIDTH = 400
const MAX_IMAGE_HEIGHT = 260
const IMAGE_GAP = 12

const escapeHtml = (text: string) =>
  text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')

const sanitizeChildren = (node: Node): string => {
  let html = ''
  node.childNodes.forEach(child => {
    html += sanitizeNode(child)
  })
  return html
}

/** Chỉ giữ lại đậm / nghiêng / gạch chân trong một node, bỏ mọi style / màu / cỡ chữ gốc */
const sanitizeNode = (node: Node): string => {
  if (node.nodeType === Node.TEXT_NODE) {
    return escapeHtml((node.textContent || '').replace(/\u00a0/g, ' '))
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return ''

  const el = node as HTMLElement
  const tag = el.tagName
  if (tag === 'BR') return '<br>'
  if (tag === 'STRONG' || tag === 'B') return `<strong>${sanitizeChildren(el)}</strong>`
  if (tag === 'EM' || tag === 'I') return `<em>${sanitizeChildren(el)}</em>`
  if (tag === 'U') return `<u>${sanitizeChildren(el)}</u>`
  // Ảnh / danh sách / bảng lồng trong đoạn được xử lý riêng, không nhét vào chữ
  if (tag === 'IMG' || tag === 'UL' || tag === 'OL' || tag === 'TABLE') return ''
  return sanitizeChildren(el)
}

/** Đọc kích thước thật của ảnh (data URL do mammoth tạo ra); lỗi hoặc quá hạn thì trả null */
const loadImageSize = (src: string, timeoutMs = 5000): Promise<{ width: number; height: number } | null> => {
  return new Promise(resolve => {
    const img = new Image()
    const timer = window.setTimeout(() => {
      img.src = ''
      resolve(null)
    }, timeoutMs)
    img.onload = () => {
      window.clearTimeout(timer)
      resolve(img.naturalWidth > 0 && img.naturalHeight > 0
        ? { width: img.naturalWidth, height: img.naturalHeight }
        : null)
    }
    img.onerror = () => {
      window.clearTimeout(timer)
      resolve(null)
    }
    img.src = src
  })
}

/**
 * Tách HTML do mammoth tạo ra thành danh sách slide.
 * - <h1> bắt đầu slide mới (dòng này làm tiêu đề)
 * - <h2> thành dòng phụ đề đậm; <h3>–<h6> thành đoạn văn thường
 * - <p> thành đoạn văn; ảnh trong đoạn thành khối ảnh riêng (giữ đúng thứ tự)
 * - <ul>/<ol> thành gạch đầu dòng (danh sách lồng nhau được trải phẳng)
 * - <table> gộp thành chữ, mỗi hàng nối các ô bằng " | "
 * - Slide rỗng (không tiêu đề, không nội dung, không ảnh) bị loại bỏ
 */
export const parseWord = async (html: string): Promise<WordParseResult> => {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const slides: WordSlide[] = []
  let current: WordSlide = { title: '', blocks: [] }
  const stats: WordParseStats = { tableCount: 0, imageCount: 0, droppedImageCount: 0 }

  const flushSlide = () => {
    if (current.title || current.blocks.length) slides.push(current)
    current = { title: '', blocks: [] }
  }

  /** Đoạn văn: chữ thành một khối, ảnh trong đoạn thành khối ảnh riêng (giữ đúng thứ tự) */
  const addParagraph = (el: HTMLElement) => {
    let runHtml = ''
    const flushRun = () => {
      const cleaned = runHtml.replace(/^(<br>)+|(<br>)+$/g, '').trim()
      if (cleaned) current.blocks.push({ type: 'paragraph', html: cleaned })
      runHtml = ''
    }

    el.childNodes.forEach(child => {
      if (child.nodeType === Node.ELEMENT_NODE && (child as HTMLElement).tagName === 'IMG') {
        flushRun()
        const src = (child as HTMLImageElement).getAttribute('src') || ''
        if (src) current.blocks.push({ type: 'image', src, width: 0, height: 0 })
        else stats.droppedImageCount++
      }
      else runHtml += sanitizeNode(child)
    })
    flushRun()
  }

  const addList = (el: HTMLElement) => {
    const items: string[] = []
    el.querySelectorAll('li').forEach(li => {
      // Chỉ lấy chữ trực tiếp của li, bỏ danh sách lồng bên trong (đã có li riêng của nó)
      let itemHtml = ''
      li.childNodes.forEach(child => {
        if (child.nodeType === Node.ELEMENT_NODE && ['UL', 'OL'].includes((child as HTMLElement).tagName)) return
        itemHtml += sanitizeNode(child)
      })
      const text = itemHtml.replace(/(<br>)+$/g, '').trim()
      if (text) items.push(text)
    })
    if (items.length) current.blocks.push({ type: 'list', items })
  }

  const addTable = (el: HTMLTableElement) => {
    const rows: string[] = []
    let headerRow = false
    el.querySelectorAll('tr').forEach((tr, rowIndex) => {
      const cells: string[] = []
      tr.querySelectorAll('th, td').forEach(cell => {
        cells.push((cell.textContent || '').replace(/\u00a0/g, ' ').trim())
      })
      if (cells.some(cell => cell)) {
        rows.push(cells.join(' | '))
        if (rowIndex === 0 && tr.querySelector('th')) headerRow = true
      }
    })
    if (rows.length) {
      current.blocks.push({ type: 'table', rows, headerRow })
      stats.tableCount++
    }
  }

  Array.from(doc.body.children).forEach(child => {
    const tag = child.tagName
    if (tag === 'H1') {
      flushSlide()
      current.title = (child.textContent || '').replace(/\u00a0/g, ' ').trim()
    }
    else if (tag === 'H2') {
      const text = sanitizeChildren(child).trim()
      if (text) current.blocks.push({ type: 'subtitle', html: text })
    }
    else if (/^H[3-6]$/.test(tag)) {
      const text = sanitizeChildren(child).trim()
      if (text) current.blocks.push({ type: 'paragraph', html: text })
    }
    else if (tag === 'P') addParagraph(child as HTMLElement)
    else if (tag === 'UL' || tag === 'OL') addList(child as HTMLElement)
    else if (tag === 'TABLE') addTable(child as HTMLTableElement)
    else if (tag === 'IMG') {
      const src = (child as HTMLImageElement).getAttribute('src') || ''
      if (src) current.blocks.push({ type: 'image', src, width: 0, height: 0 })
      else stats.droppedImageCount++
    }
    else if (tag === 'BLOCKQUOTE' || tag === 'DIV') {
      const text = sanitizeChildren(child).trim()
      if (text) current.blocks.push({ type: 'paragraph', html: text })
    }
    // HR và các thẻ khác: bỏ qua
  })

  flushSlide()

  // Đọc kích thước thật của ảnh để dựng slide đúng tỉ lệ; ảnh lỗi thì bỏ
  const imageBlocks: WordImageBlock[] = []
  slides.forEach(slide => slide.blocks.forEach(block => {
    if (block.type === 'image') imageBlocks.push(block)
  }))
  await Promise.all(imageBlocks.map(async block => {
    const size = await loadImageSize(block.src)
    if (size) {
      block.width = size.width
      block.height = size.height
      stats.imageCount++
    }
    else stats.droppedImageCount++
  }))
  slides.forEach(slide => {
    slide.blocks = slide.blocks.filter(block => !(block.type === 'image' && (!block.width || !block.height)))
  })

  return {
    slides: slides.filter(slide => slide.title || slide.blocks.length),
    stats,
  }
}

/** Dựng các đối tượng Slide của app từ kết quả parse Word */
export const buildSlidesFromWord = (wordSlides: WordSlide[], style: WordSlideStyle): Slide[] => {
  const { width, height, fontName, fontColor, backgroundColor } = style
  const margin = 60
  const contentWidth = width - margin * 2

  return wordSlides.map(word => {
    const elements: PPTElement[] = []
    const background: SlideBackground = { type: 'solid', color: backgroundColor }

    if (word.title) {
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
        content: `<p><strong><span style="font-size: ${TITLE_FONT_SIZE}px;">${escapeHtml(word.title)}</span></strong></p>`,
        lineHeight: 1.2,
        textType: 'title',
      })
    }

    const images = word.blocks.filter((block): block is WordImageBlock => block.type === 'image')
    type WordTextBlock = Exclude<WordBlock, { type: 'image' }>
    const textBlocks = word.blocks.filter((block): block is WordTextBlock => block.type !== 'image')

    // Tính kích thước hiển thị cho ảnh: rộng tối đa 400px, cao tối đa 260px, giữ tỉ lệ
    const displaySizes = images.map(img => {
      let w = Math.min(img.width, MAX_IMAGE_WIDTH, contentWidth)
      let h = w * img.height / img.width
      if (h > MAX_IMAGE_HEIGHT) {
        h = MAX_IMAGE_HEIGHT
        w = h * img.width / img.height
      }
      return { width: Math.round(w), height: Math.round(h) }
    })
    let totalImageHeight = displaySizes.reduce((sum, size) => sum + size.height, 0) + IMAGE_GAP * Math.max(0, images.length - 1)

    const contentTop = word.title ? 120 : 40
    const bottomMargin = 40
    // Chừa chỗ cho chữ (tối thiểu 60px) rồi mới chia phần còn lại cho ảnh
    const maxImageArea = height - contentTop - bottomMargin - (textBlocks.length ? 60 + 24 : 0)
    if (images.length && totalImageHeight > maxImageArea && maxImageArea > 0) {
      const scale = maxImageArea / totalImageHeight
      displaySizes.forEach(size => {
        size.width = Math.round(size.width * scale)
        size.height = Math.round(size.height * scale)
      })
      totalImageHeight = displaySizes.reduce((sum, size) => sum + size.height, 0) + IMAGE_GAP * Math.max(0, images.length - 1)
    }

    const textHeight = textBlocks.length
      ? Math.max(60, height - contentTop - (images.length ? totalImageHeight + 24 : 0) - bottomMargin)
      : 0

    if (textBlocks.length) {
      const contentHtml = textBlocks.map(block => {
        if (block.type === 'subtitle') {
          return `<p><strong><span style="font-size: ${SUBTITLE_FONT_SIZE}px;">${block.html}</span></strong></p>`
        }
        if (block.type === 'list') {
          const items = block.items.map(item => `<li><p><span style="font-size: ${BODY_FONT_SIZE}px;">${item}</span></p></li>`).join('')
          return `<ul>${items}</ul>`
        }
        if (block.type === 'table') {
          return block.rows.map((row, index) => {
            const text = index === 0 && block.headerRow ? `<strong>${escapeHtml(row)}</strong>` : escapeHtml(row)
            return `<p><span style="font-size: ${BODY_FONT_SIZE}px;">${text}</span></p>`
          }).join('')
        }
        return `<p><span style="font-size: ${BODY_FONT_SIZE}px;">${block.html}</span></p>`
      }).join('')

      elements.push({
        type: 'text',
        id: nanoid(10),
        left: margin,
        top: contentTop,
        width: contentWidth,
        height: textHeight,
        rotate: 0,
        defaultFontName: fontName,
        defaultColor: fontColor,
        content: contentHtml,
        lineHeight: 1.6,
        textType: 'content',
      })
    }

    // Ảnh đặt bên dưới phần chữ, căn giữa theo chiều ngang
    let imageTop = contentTop + (textBlocks.length ? textHeight + 24 : 0)
    displaySizes.forEach((size, index) => {
      elements.push({
        type: 'image',
        id: nanoid(10),
        src: images[index].src,
        width: size.width,
        height: size.height,
        left: margin + Math.round((contentWidth - size.width) / 2),
        top: Math.round(imageTop),
        fixedRatio: true,
        rotate: 0,
      })
      imageTop += size.height + IMAGE_GAP
    })

    return {
      id: nanoid(10),
      elements,
      background,
      type: 'content',
    }
  })
}
