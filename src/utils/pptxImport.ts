// Thuần túy (không phụ thuộc Vue/DOM ngoại trừ extractTextParagraphs dùng
// DOMParser có sẵn trong trình duyệt): dùng chung cho luồng nhập PPTX để
// ước lượng chiều cao chữ khi parser trả về height = 0 (vd: file PptxGenJS
// không ghi `h` cho textbox) và thu thập font dùng trong file.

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
