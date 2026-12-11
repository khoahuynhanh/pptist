// Thuần túy (không phụ thuộc Vue/DOM ngoại trừ extractTextParagraphs dùng
// DOMParser có sẵn trong trình duyệt): dùng chung cho luồng nhập PPTX để
// ước lượng chiều cao chữ khi parser trả về height = 0 (vd: file PptxGenJS
// không ghi `h` cho textbox), thu thập font dùng trong file, và cắt tỉa ô
// chữ ẩn/trống (pruneHiddenTextElements — thuần regex, chạy được cả node).

import type { Element } from 'pptxtojson'

export interface ImportTextParagraph {
  text: string
  fontSizePt: number
  lineHeight: number
}

const DEFAULT_FONT_SIZE_PT = 18
const DEFAULT_LINE_HEIGHT = 1.2

// Tách HTML nội dung (định dạng pptxtojson: các <p style="..."> chứa <span
// style="font-size: ..pt">) thành từng đoạn kèm cỡ chữ lớn nhất của đoạn.
export const extractTextParagraphs = (html: string): ImportTextParagraph[] => {
  if (!html) return []
  const doc = new DOMParser().parseFromString(`<div>${html}</div>`, 'text/html')
  const root = doc.body.firstElementChild as HTMLElement | null
  if (!root) return []
  const blocks = root.querySelectorAll('p, div, li')
  const list = (blocks.length ? Array.from(blocks) : [root]) as HTMLElement[]
  return list.map(block => {
    const text = (block.textContent || '').replace(/ /g, ' ').trim()
    let fontSizePt = 0
    let lineHeight = 0
    const sizeMatches = block.innerHTML.match(/font-size\s*:\s*([\d.]+)pt/gi) || []
    for (const m of sizeMatches) {
      const v = parseFloat(m.replace(/[^0-9.]/g, ''))
      if (Number.isFinite(v) && v > fontSizePt) fontSizePt = v
    }
    const lhMatch = /line-height\s*:\s*([\d.]+)/i.exec(block.getAttribute('style') || '')
    if (lhMatch) lineHeight = parseFloat(lhMatch[1])
    return {
      text,
      fontSizePt: fontSizePt > 0 ? fontSizePt : DEFAULT_FONT_SIZE_PT,
      lineHeight: lineHeight > 0 ? lineHeight : DEFAULT_LINE_HEIGHT,
    }
  })
}

// Ước lượng chiều cao (pt) cần cho các đoạn chữ trong một khung rộng widthPt.
// Chiều rộng mỗi ký tự ước theo cỡ chữ: chữ CJK/fullwidth ~1.0em, chữ Latin
// ~0.52em, khoảng trắng ~0.28em (đủ gần cho việc khôi phục khung bị sập về 0;
// khung có `h` thật thì không dùng hàm này). Cộng lề trong trên/dưới nếu có.
export const estimateTextHeightPt = (
  paragraphs: ImportTextParagraph[],
  widthPt: number,
  inset?: { l?: number; r?: number; t?: number; b?: number },
  fallbackLineHeight = DEFAULT_LINE_HEIGHT,
): number => {
  if (!paragraphs.length || !(widthPt > 0)) return 0
  const insetL = inset?.l || 0
  const insetR = inset?.r || 0
  const insetT = inset?.t || 0
  const insetB = inset?.b || 0
  const availWidth = Math.max(widthPt - insetL - insetR, 24)
  let total = insetT + insetB
  for (const para of paragraphs) {
    const fs = para.fontSizePt > 0 ? para.fontSizePt : DEFAULT_FONT_SIZE_PT
    const lh = para.lineHeight > 0 ? para.lineHeight : fallbackLineHeight
    let textWidth = 0
    for (const ch of para.text) {
      const code = ch.codePointAt(0) || 0
      if (ch === ' ') textWidth += fs * 0.28
      else if (code >= 0x2e80 || (code >= 0x3040 && code <= 0x30ff) || (code >= 0xff00 && code <= 0xffef)) textWidth += fs * 1.0
      else textWidth += fs * 0.52
    }
    const lines = Math.max(1, Math.ceil(textWidth / availWidth))
    total += lines * fs * lh
  }
  return total
}

// Viền từng ô/cạnh của bảng: cạnh nào ô có thì giữ riêng (kể cả width 0 =
// không viền), cạnh nào ô không có thì undefined để lúc vẽ rơi về viền
// chung của bảng (outline). Kiểu viền parser trả: { borderColor,
// borderWidth (pt), borderType }.
export interface ParserCellBorder {
  borderColor?: string
  borderWidth?: number
  borderType?: string
}

export interface CellBorderSides {
  top?: { width: number; style: 'solid' | 'dashed' | 'dotted'; color: string }
  bottom?: { width: number; style: 'solid' | 'dashed' | 'dotted'; color: string }
  left?: { width: number; style: 'solid' | 'dashed' | 'dotted'; color: string }
  right?: { width: number; style: 'solid' | 'dashed' | 'dotted'; color: string }
}

export const mapTableCellBorders = (
  borders: Record<string, ParserCellBorder> | undefined,
  ratio: number,
): CellBorderSides | undefined => {
  if (!borders) return undefined
  const side = (b?: ParserCellBorder) => {
    if (!b) return undefined
    if (!b.borderWidth) return { width: 0, style: 'solid' as const, color: '#000000' }
    return {
      width: +(b.borderWidth * ratio).toFixed(2),
      style: (b.borderType || 'solid') as 'solid' | 'dashed' | 'dotted',
      color: b.borderColor || '#000000',
    }
  }
  const mapped: CellBorderSides = {
    top: side(borders.top),
    bottom: side(borders.bottom),
    left: side(borders.left),
    right: side(borders.right),
  }
  return mapped.top || mapped.bottom || mapped.left || mapped.right ? mapped : undefined
}

// Thu thập tên font xuất hiện trong nội dung HTML của mọi phần tử (kể cả
// phần tử layout, group con, ô bảng). pptxtojson chỉ trả usedFonts từ theme
// nên thường là [] dù file dùng font lạ (Meiryo UI, Arial Black...); quét
// trực tiếp font-family trong HTML mới bắt được chúng để load chủ động.
export const collectUsedFonts = (slides: unknown[]): string[] => {
  const fonts = new Set<string>()
  const scanHtml = (html: unknown) => {
    if (typeof html !== 'string') return
    // Giải mã entity trước khi quét: font-family: &quot;Meiryo UI&quot;
    // chứa dấu ; của entity nên regex [^;]+ sẽ cắt cụt thành "&quot".
    const decoded = html.replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, '\'').replace(/&amp;/g, '&')
    const re = /font-family\s*:\s*([^;]+)/gi
    let m: RegExpExecArray | null
    while ((m = re.exec(decoded))) {
      for (const part of m[1].split(',')) {
        const name = part.replace(/^['"]|['"]$/g, '').trim()
        if (name) fonts.add(name)
      }
    }
  }
  const walk = (el: unknown) => {
    if (!el || typeof el !== 'object') return
    const e = el as Record<string, unknown>
    scanHtml(e.content)
    if (Array.isArray(e.data)) {
      for (const row of e.data as unknown[]) {
        if (!Array.isArray(row)) continue
        for (const cell of row as unknown[]) {
          if (cell && typeof cell === 'object') scanHtml((cell as Record<string, unknown>).text)
        }
      }
    }
    if (Array.isArray(e.elements)) (e.elements as unknown[]).forEach(walk)
  }
  for (const slide of slides) {
    if (!slide || typeof slide !== 'object') continue
    const s = slide as Record<string, unknown>
    if (Array.isArray(s.elements)) (s.elements as unknown[]).forEach(walk)
    if (Array.isArray(s.layoutElements)) (s.layoutElements as unknown[]).forEach(walk)
  }
  return [...fonts]
}

// ---------------------------------------------------------------------------
// Cắt tỉa ô chữ ẩn/trống khi nhập PPTX (gọi trong useImport.ts, trên danh
// sách đã gộp own + layout + ảnh SVG khôi phục của từng slide, SAU parse()
// và recoverSvgOnlyImages, TRƯỚC khi parseElements dựng element của store).
//
// Bối cảnh (file nhap01-real.pptx, Google Slides export, 12 slide, mỗi
// slide 1 ảnh PNG full-bleed 960×540pt): tiêu đề thật đã nướng sẵn trong
// ảnh, còn lại trong JSON chỉ là chữ nhắc của mẫu ([Title], [summary]) nằm
// TRÊN ảnh (order cao hơn ảnh) và 1 ô trống — nhập nguyên xi thì chữ nhắc
// hiện đè lên ảnh bìa. Slide 2+ trong JSON không còn textbox nào (tiêu đề
// chỉ còn trong ghi chú slide + trong ảnh), nên luật (b) ở đây không bắt
// được gì thêm trên file này — nó phòng file export khác, nơi chữ thật nằm
// DƯỚI ảnh nướng sẵn.
//
// LUẬT BỎ (chỉ bỏ CHỮ — ảnh và shape có fill/viền không bao giờ bị bỏ):
//  (a) bracket: textbox/shape-chữ có nội dung (sau khi gỡ tag HTML) chỉ là
//      chữ nhắc trong ngoặc vuông khớp /^\[.*\]$/ (vd [Title], [summary],
//      [Nội dung]) — bỏ không điều kiện, dù nằm trên hay dưới ảnh.
//  (b) empty: textbox/shape-chữ rỗng hoặc chỉ khoảng trắng — chỉ bỏ khi
//      rect của nó nằm kín trong 1 ảnh raster full-bleed (đúng bằng
//      viewport, sai số 1pt), tức là rác xuất file của slide đã nướng sẵn.
//      Ô trống ở deck soạn tay được giữ (vd TextBox 7 slide 2 file Genki:
//      158,9×170,2pt, nằm trong ảnh thường 438×367pt không full-bleed).
//  (c) covered: textbox/shape-chữ CÓ chữ thật, rect bị chứa kín hoàn toàn
//      (sai số 1pt) trong rect của 1 ảnh raster full-bleed nằm TRÊN nó
//      (ảnh có order cao hơn trong danh sách đã gộp) — chữ đã nướng sẵn
//      trong ảnh. Ảnh che phải full-bleed: ảnh thường che chữ là bố cục
//      chồng lớp bình thường, không phải bằng chứng chữ đã nướng trong ảnh
//      (vd chữ "LOVE" slide 1 Genki suýt bị chứa trong ảnh 516×362pt nhưng
//      lòi ra ~19pt ngang / ~9pt dọc nên được giữ; thu hẹp full-bleed này
//      là điều kiện để file Genki sạch 0 ô bị bỏ).
//
// Shape chỉ bị cắt khi nó không có fill/viền nhìn thấy (tức thực chất là
// textbox); shape có fill/viền là hình khối thật (vd thanh nền Genki) thì
// giữ nguyên cả shape dù chữ trong nó trống/nhắc. Group/diagram con không
// nằm trong danh sách đã gộp nên không bị cắt ở tầng này.
// ---------------------------------------------------------------------------

const HIDDEN_TEXT_TOLERANCE_PT = 1
const BRACKET_PROMPT_WORDS = new Set(['title', 'subtitle', 'summary', 'content', 'text', 'description', 'heading', 'caption', 'footer', 'date', 'name', 'lorem ipsum', 'tiêu đề', 'phụ đề', 'nội dung', 'tóm tắt', 'mô tả', 'chú thích', 'ghi chú', 'tên', 'ngày'])
const BRACKET_PROMPT_START_RE = /^(click to add|add |type |enter |insert |your |nhập |điền |thêm |ghi |viết |nhấn )/i

// Chỉ coi chữ trong ngoặc vuông là chữ nhắc mẫu khi nội dung là từ nhắc
// quen thuộc (title/summary/...) hoặc bắt đầu bằng động từ nhắc nhập;
// chữ thật như [1], [2026], [Nhóm 1], [Lưu ý] được giữ nguyên.
const isBracketPrompt = (text: string): boolean => {
  const match = /^\[(.*)\]$/.exec(text)
  if (!match) return false
  const inner = match[1].trim().replace(/…+$/, '').trim()
  if (!inner) return false
  if (/\d/.test(inner)) return false
  if (BRACKET_PROMPT_WORDS.has(inner.toLowerCase())) return true
  return BRACKET_PROMPT_START_RE.test(inner)
}

export type HiddenTextDropReason = 'bracket' | 'empty' | 'covered'

export interface HiddenTextDrop {
  element: Element
  reason: HiddenTextDropReason
  /** Nội dung chữ đã gỡ tag (để harness/log đối chiếu). */
  text: string
}

export interface PruneHiddenTextResult {
  kept: Element[]
  dropped: HiddenTextDrop[]
  droppedTextCount: number
}

// Gỡ tag HTML của pptxtojson (content là HTML: <p><span ...>...</span></p>)
// về chữ thuần, không dùng DOMParser để chạy được cả trong node harness.
const plainTextOfHtml = (html: string): string => html
  .replace(/<[^>]*>/g, '')
  .replace(/&nbsp;/gi, ' ')
  .replace(/&#x([0-9a-fA-F]+);/g, (_, code: string) => String.fromCodePoint(parseInt(code, 16)))
  .replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(parseInt(code, 10)))
  .replace(/&lt;/g, '<')
  .replace(/&gt;/g, '>')
  .replace(/&quot;/g, '"')
  .replace(/&#39;|&apos;/g, '\'')
  .replace(/&amp;/g, '&')
  .replace(/\s+/g, ' ')
  .trim()

const hasVisibleFill = (fill: unknown): boolean => {
  if (!fill || typeof fill !== 'object') return false
  const { type, value } = fill as { type?: string; value?: unknown }
  if (type === 'color') {
    return typeof value === 'string' && value.trim() !== '' && value.trim().toLowerCase() !== 'transparent'
  }
  return type === 'image' || type === 'gradient' || type === 'pattern'
}

const isFullBleedImage = (
  el: Extract<Element, { type: 'image' }>,
  viewport: { width: number; height: number },
): boolean => {
  const tol = HIDDEN_TEXT_TOLERANCE_PT
  return (
    Math.abs(el.left) <= tol &&
    Math.abs(el.top) <= tol &&
    Math.abs(el.left + el.width - viewport.width) <= tol &&
    Math.abs(el.top + el.height - viewport.height) <= tol
  )
}

const isFullyInside = (
  inner: { left: number; top: number; width: number; height: number },
  outer: { left: number; top: number; width: number; height: number },
): boolean => {
  const tol = HIDDEN_TEXT_TOLERANCE_PT
  return (
    inner.left >= outer.left - tol &&
    inner.top >= outer.top - tol &&
    inner.left + inner.width <= outer.left + outer.width + tol &&
    inner.top + inner.height <= outer.top + outer.height + tol
  )
}

export const pruneHiddenTextElements = (
  elements: Element[],
  viewport: { width: number; height: number },
): PruneHiddenTextResult => {
  const fullBleedImages = elements.filter(
    (el): el is Extract<Element, { type: 'image' }> =>
      el.type === 'image' && isFullBleedImage(el, viewport),
  )
  const kept: Element[] = []
  const dropped: HiddenTextDrop[] = []

  for (const el of elements) {
    if (el.type !== 'text' && el.type !== 'shape') {
      kept.push(el)
      continue
    }
    const content = (el as { content?: unknown }).content
    if (typeof content !== 'string') {
      kept.push(el)
      continue
    }
    // Shape có fill/viền nhìn thấy là hình khối thật — giữ nguyên cả shape,
    // không cắt chỉ vì chữ trong nó trống/nhắc (vd thanh nền file Genki).
    if (el.type === 'shape') {
      const fill = (el as { fill?: unknown }).fill
      const borderWidth = (el as { borderWidth?: unknown }).borderWidth
      if (hasVisibleFill(fill) || (typeof borderWidth === 'number' && borderWidth > 0)) {
        kept.push(el)
        continue
      }
    }
    const text = plainTextOfHtml(content)
    if (isBracketPrompt(text)) {
      dropped.push({ element: el, reason: 'bracket', text })
      continue
    }
    if (!text) {
      if (fullBleedImages.some(image => isFullyInside(el, image))) {
        dropped.push({ element: el, reason: 'empty', text })
        continue
      }
      kept.push(el)
      continue
    }
    if (fullBleedImages.some(image => image.order > el.order && isFullyInside(el, image))) {
      dropped.push({ element: el, reason: 'covered', text })
      continue
    }
    kept.push(el)
  }

  return { kept, dropped, droppedTextCount: dropped.length }
}
