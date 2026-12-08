// Ảnh → Layout (cách 1): ảnh gốc giữ nguyên làm nền slide, chỉ thêm các
// ô chữ chỉnh được ĐÈ LÊN TRÊN ảnh — mỗi vùng text Gemini trả về một
// textbox. Không dựng thêm shape, photo, chip, icon hay avatar nào: ảnh
// gốc đã hiển thị tất cả, chỉ chữ mới cần sửa được. Vì ảnh còn nguyên nên
// slide không thể vỡ layout như kiểu tách lớp cũ (Gemini đoán tọa độ khác
// nhau mỗi lần chạy nên các lớp vẽ lại lệch nhau).
//
// Luồng (xem hooks/useImageToLayout): hình được CHÈN TRƯỚC vào slide
// (nằm vừa khung, đúng vị trí), Gemini phân tích rồi app thêm các textbox
// overlay ngay trên hình đó, tọa độ map theo rect THẬT của phần tử hình
// (left/top/width/height theo tọa độ slide thật) — không dùng viewportSize
// hay giả định kích thước slide nữa, nên không thể lệch tỉ lệ 1.5x như bản đầu.
//
// Chất lượng hình — tối thiểu 72dpi (xem trên PC):
// - Hình chèn lấy từ FILE GỐC đủ độ phân giải, KHÔNG nén/thu nhỏ.
//   Bản thu nhỏ tối đa 1280px chỉ gửi Gemini để phân tích, không dùng
//   để hiển thị.
// - effectiveDpi(px hiển thị) = bề rộng px × 96 / bề rộng hiển thị (px
//   thiết kế); dưới 72dpi thì caller báo mờ cho user, không tự upscale.
//
// Nền textbox overlay: chữ nằm trên shape màu đặc thì lấy màu fill của
// shape đó làm nền (che chữ gốc sạch); chữ trên ảnh/nền trần thì để trong
// suốt. Hộp có nền không bao giờ tràn ra ngoài shape bên dưới nó.
//
// File này chứa logic thuần (map JSON → textbox, hình học, font theo ngôn
// ngữ, kiểm tra dpi) + helper ảnh trên canvas (thu nhỏ để gửi Gemini).

import { nanoid } from 'nanoid'
import type { PPTElement, PPTImageElement, PPTTextElement } from '@/types/slides'

// --- Kiểu dữ liệu Gemini trả về (xem prompt trong useImageToLayout) ---

export interface LayoutTextElement {
  type: 'text'
  x: number
  y: number
  w: number
  h: number
  text: string
  fontSize?: 'S' | 'M' | 'L' | number
  bold?: boolean
  color?: string
  align?: 'left' | 'center' | 'right'
}

export interface LayoutShapeElement {
  type: 'shape'
  x: number
  y: number
  w: number
  h: number
  fill?: string
  rounded?: boolean
}

export interface LayoutPhotoElement {
  type: 'photo'
  x: number
  y: number
  w: number
  h: number
  label?: string
}

export type LayoutElement = LayoutTextElement | LayoutShapeElement | LayoutPhotoElement

export interface LayoutAnalysis {
  background?: string
  // Vùng slide thật trong ảnh (0-1000 theo toàn ảnh); tọa độ mọi phần tử
  // tính theo vùng này. Ảnh chỉ có slide thì là toàn khung.
  slideRegion?: RelBox
  elements?: LayoutElement[]
}

// Tọa độ tương đối Gemini dùng: 0-1000, gốc trên-trái.
export interface RelBox { x: number; y: number; w: number; h: number }

// Hộp trên slide theo tọa độ thiết kế thật (px thiết kế).
export interface SlideRect { left: number; top: number; width: number; height: number }

const MAX_ELEMENTS_PER_SLIDE = 60
const FULL_FRAME: RelBox = { x: 0, y: 0, w: 1000, h: 1000 }

// --- Độ phân giải tối thiểu (xem trên PC) ---
// Tọa độ thiết kế của PPTist là 96dpi (slide 1280px = 13.333 inch).
export const MIN_DPI = 72
export const DESIGN_PX_PER_INCH = 96

// Độ phân giải hiệu dụng của 1 ảnh/crop khi hiển thị: px / inch hiển thị.
export const effectiveDpi = (pixelWidth: number, displayDesignPx: number): number =>
  displayDesignPx > 0 ? (pixelWidth * DESIGN_PX_PER_INCH) / displayDesignPx : 0

// Kiểm tra độ nét của hình đã chèn vừa khung slide (dùng file gốc).
export const checkPictureSharpness = (imgW: number, imgH: number, picRect: SlideRect): { dpi: number; ok: boolean } => {
  const dpi = Math.min(effectiveDpi(imgW, picRect.width), effectiveDpi(imgH, picRect.height))
  return { dpi, ok: dpi >= MIN_DPI }
}

// Font theo ngôn ngữ đích — đúng quy tắc đã chốt cho tính năng dịch:
// chữ có kana/kanji dùng Meiryo, còn lại (tiếng Việt/latin) dùng Roboto.
const JAPANESE_RE = /[\u3040-\u30ff\u4e00-\u9faf]/
export const fontForText = (text: string): string => JAPANESE_RE.test(text) ? 'Meiryo' : 'Roboto'

const isValidHex = (value: unknown): value is string =>
  typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value.trim())

// Cỡ chữ (px thiết kế trên slide):
// - Số: px đo trên ảnh gửi Gemini (bản thu nhỏ) — quy đổi theo bề rộng
//   slide (số × slideWidth / smallWidth). Bản đầu dùng thẳng số này làm
//   px slide nên chữ to gấp ~1.35x (ảnh gốc 1728px -> slide 1280px).
// - S/M/L: cỡ gốc theo slide 1280px (giữ nguyên như bản đầu). Lưu ý cỡ
//   này chỉ là ước lượng — ô chữ còn được co vừa khung bằng autofit ở hook.
export const fontSizePx = (size: LayoutTextElement['fontSize'], slideWidth: number, imgWidthForScale: number): number => {
  if (typeof size === 'number' && Number.isFinite(size)) {
    const ref = imgWidthForScale > 0 ? imgWidthForScale : 1000
    return Math.max(10, Math.min(120, Math.round(size * slideWidth / ref)))
  }
  const base = ({ S: 18, M: 28, L: 44 } as const)[size || 'M'] ?? 28
  return Math.max(10, Math.round(base * slideWidth / 1280))
}

export const escapeHtml = (text: string): string =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

// HTML nội dung cho ô chữ: mỗi dòng 1 thẻ <p>, giữ align + cỡ/màu/font/in đậm.
const buildTextContent = (text: string, fontSize: number, color: string, font: string, bold: boolean, align: string): string => {
  const style = `font-size: ${fontSize}px; color: ${color}; font-family: ${font};${bold ? ' font-weight: 700;' : ''}`
  return text
    .split('\n')
    .map(line => `<p style="text-align: ${align}"><span style="${style}">${escapeHtml(line) || '&nbsp;'}</span></p>`)
    .join('')
}

// --- Đo chữ vừa khung (khắc phục chữ to tràn hộp) -----------------------
// Nguyên nhân vỡ layout: Gemini trả ô chữ là hộp ôm sát nét chữ (cao chỉ
// bằng chiều cao glyph, ~0.7 × cỡ chữ), còn app cần hộp dòng (cao = cỡ
// chữ × line-height 1.4 + padding). Cỡ chữ S/M/L lại thô (S=18/M=28/L=44)
// nên chữ luôn to hơn hộp của nó: chữ tràn khỏi hộp, bị kẹp (overflow
// hidden) hoặc chồng lên phần tử dưới. Vì vậy mỗi ô chữ phải được ĐO và
// CHỈNH cho vừa hộp trước khi dựng: chữ 1 dòng thì co cho vừa chiều rộng
// rồi nới cao hộp theo line-height; chữ nhiều dòng thì co chữ cho vừa
// chiều cao hộp. Đo bằng canvas 2d trong trình duyệt (đo thật bằng font
// sẽ render); khi không có document (test Node) thì dùng ước lượng theo
// độ rộng ký tự trung bình.

export type TextMeasure = (text: string, fontSize: number, fontFamily: string, bold: boolean) => number

const CJK_CHAR_RE = /[\u3040-\u30ff\u4e00-\u9faf]/

// Ước lượng độ rộng chữ khi không đo được bằng canvas (Node/test):
// Latin thường ~0.52em, hoa ~0.68em, CJK 1em, dấu câu hẹp ~0.32em.
export const measureTextWidthHeuristic = (text: string, fontSize: number, _fontFamily: string, bold: boolean): number => {
  let w = 0
  for (const ch of text) {
    if (ch === ' ') w += 0.28
    else if (CJK_CHAR_RE.test(ch)) w += 1.0
    else if (/[.,:;!?'’"()[\]{}|/\\]/.test(ch)) w += 0.32
    // Lớp chữ Latin: ký tự viết hoa thật (test case-aware) — KHÔNG dùng
    // range literal À-Ỹ (ký tự Ỹ trong source là U+1EF8 nên range đó nuốt
    // cả chữ thường có dấu â/ê/ô/ơ/ư, làm chữ Việt đo rộng hơn thật ~10%
    // và khiến hiệu chỉnh glyph-height bỏ sót: v2 "Gia Hân" emW 4.11 → 3.94).
    else if (ch === ch.toUpperCase() && ch !== ch.toLowerCase()) w += 0.68
    else w += 0.52
  }
  return w * fontSize * (bold ? 1.06 : 1)
}

let canvasCtx: CanvasRenderingContext2D | null | undefined
const getCanvasCtx = (): CanvasRenderingContext2D | null => {
  if (canvasCtx !== undefined) return canvasCtx
  if (typeof document === 'undefined') {
    canvasCtx = null
    return null
  }
  canvasCtx = document.createElement('canvas').getContext('2d')
  return canvasCtx
}

export const measureTextWidthCanvas = (text: string, fontSize: number, fontFamily: string, bold: boolean): number => {
  const ctx = getCanvasCtx()
  if (!ctx) return measureTextWidthHeuristic(text, fontSize, fontFamily, bold)
  ctx.font = `${bold ? '700 ' : ''}${fontSize}px ${fontFamily}, sans-serif`
  return ctx.measureText(text).width
}

// Ngắt dòng tham lam theo chiều rộng cho trước. Ngắt ở khoảng trắng gần
// nhất; từ dài hơn cả dòng (hoặc chữ Nhật không có khoảng trắng) thì ngắt
// giữa từ/ký tự. Xuống dòng '\n' trong text được giữ nguyên.
const wrapTextLines = (text: string, maxWidth: number, measure: (s: string) => number): string[] => {
  const lines: string[] = []
  for (const para of text.split('\n')) {
    if (!para) {
      lines.push('')
      continue
    }
    let line = ''
    let lastSpace = -1
    for (const ch of para) {
      const next = line + ch
      if (measure(next) <= maxWidth) {
        line = next
        if (ch === ' ') lastSpace = line.length - 1
        continue
      }
      if (lastSpace >= 0) {
        const head = line.slice(0, lastSpace)
        if (head) lines.push(head)
        line = line.slice(lastSpace + 1) + ch
        lastSpace = -1
      }
      else {
        // Ký tự đơn đã rộng hơn cả dòng (hộp siêu hẹp): đặt nó lên dòng
        // mới, không đẩy dòng rỗng vào kết quả.
        if (line) lines.push(line)
        line = ch
      }
    }
    if (line) lines.push(line)
  }
  return lines
}

const TEXT_LINE_HEIGHT = 1.4
const TEXT_INSET_PX = 10

export interface FittedText {
  fontSize: number
  // Chiều cao hộp sau khi chỉnh (chữ 1 dòng được nới cao theo line-height,
  // chữ nhiều dòng giữ nguyên chiều cao hộp gốc — trừ khi co tới sàn mà
  // vẫn không vừa thì nới cao hộp cho vừa).
  height: number
  // Chiều rộng hộp sau khi chỉnh (chữ 1 dòng hẹp hơn cả chữ + padding thì
  // nới rộng ra — vd số trang "1" Gemini chỉ cho hộp 13px; chữ nhiều dòng
  // giữ nguyên chiều rộng hộp gốc).
  width: number
  // Vị trí trên/trái sau khi chỉnh. Hộp Gemini trả về ôm sát nét chữ nên
  // tâm nét chữ ≈ tâm hộp cũ; khi nới cao hộp phải DỜI hộp sao cho tâm nét
  // chữ giữ nguyên — giữ nguyên top như trước làm chữ tụt xuống ~20px,
  // lệch khỏi chip/panel và tràn khỏi mép slide (vỡ layout vòng 2).
  top: number
  left: number
}

// Chỉnh cỡ chữ + hộp cho 1 ô chữ để chữ vừa khung, không tràn:
// - Chữ 1 dòng (hộp cao khoảng 1 dòng): giữ 1 dòng — co chữ cho vừa chiều
//   rộng hộp, rồi nới cao hộp = cỡ chữ × 1.4 + padding. Tâm nét chữ giữ
//   nguyên: hộp mới mọc đối xứng quanh tâm hộp cũ (đã trừ padding 10px và
//   nửa line-height), không mọc xuống dưới như trước. Nới rộng hộp nếu hộp
//   hẹp hơn cả chữ + padding (căn trái giữ nguyên left, căn giữa/right dời
//   left cho tâm/cạnh phải giữ nguyên).
// - Chữ nhiều dòng: giữ nguyên hộp, co chữ (tìm nhị phân) cho vừa chiều
//   cao hộp, chỉ co tới 70% cỡ gốc; nếu co tới đó mà vẫn không vừa thì
//   NỚI cao hộp cho vừa (mọc đối xứng quanh tâm hộp cũ) thay vì co chữ
//   tới mức không đọc được như trước.
// - Không bao giờ phóng to quá cỡ chữ Gemini đưa (startSize).
export const fitTextToBox = (
  text: string,
  font: string,
  boxW: number,
  boxH: number,
  startSize: number,
  bold: boolean,
  measure: TextMeasure,
  opts?: { top?: number; left?: number; align?: 'left' | 'center' | 'right'; slideHeight?: number; slideWidth?: number; trustSize?: boolean },
): FittedText => {
  const top = opts?.top ?? 0
  const left = opts?.left ?? 0
  const align = opts?.align ?? 'left'
  const slideHeight = opts?.slideHeight ?? Number.POSITIVE_INFINITY
  const slideWidth = opts?.slideWidth ?? Number.POSITIVE_INFINITY
  // trustSize: cỡ số Gemini đo thật (đã hiệu chỉnh glyph) thì tin được —
  // hộp ôm sát glyph nên nới hộp cho vừa chữ thay vì co chữ. Bucket S/M/L
  // là ước lượng thô (thường to hơn thật) nên KHÔNG tin: vẫn co chữ.
  const trustSize = opts?.trustSize ?? false
  const availW = Math.max(10, boxW - TEXT_INSET_PX * 2)
  const availH = Math.max(10, boxH - TEXT_INSET_PX * 2)
  const measureAt = (s: string, size: number) => measure(s, size, font, bold)
  const heightAt = (size: number): number =>
    wrapTextLines(text, availW, s => measureAt(s, size)).length * size * TEXT_LINE_HEIGHT
  // Tâm nét chữ trong hộp cũ ≈ tâm hộp (hộp Gemini ôm sát glyph, còn hộp
  // nhiều dòng thì tâm hộp là tâm khối chữ). Trong hộp mới, nét chữ bắt
  // đầu sau padding 10px và tâm nét trùng tâm hộp mới (hộp mới = khối dòng
  // + padding 2 đầu). Giữ tâm hộp không đổi khi nới hộp: mọc đối xứng
  // quanh tâm hộp cũ, không mọc xuống dưới như trước.
  const centeredTop = (newH: number): number => {
    const t = top + (boxH - newH) / 2
    return Math.max(0, Math.min(t, Math.max(0, slideHeight - newH)))
  }
  const singleLine = !text.includes('\n') && boxH <= startSize * 1.9
  if (singleLine) {
    let size = startSize
    const oneLineWidth = measureAt(text, size)
    if (oneLineWidth > availW) {
      // Cỡ tin được: nới rộng hộp (căn theo align, kẹp trong slide) cho
      // vừa chữ ở đúng cỡ thay vì co chữ (v2 "Gia Hân" 18→23px bị co về
      // 22px vì hộp ôm sát glyph + padding 20px). Không vừa slide mới co.
      const needW = Math.ceil(oneLineWidth + TEXT_INSET_PX * 2)
      const maxW = align === 'center'
        ? Math.min(left, slideWidth - left - boxW) * 2 + boxW
        : align === 'right'
          ? left + boxW
          : slideWidth - left
      if (trustSize && needW > boxW && needW <= maxW) {
        const width = needW
        const height = Math.max(boxH, Math.ceil(size * TEXT_LINE_HEIGHT + TEXT_INSET_PX * 2))
        const newTop = height > boxH ? centeredTop(height) : top
        const growW = width - boxW
        const newLeft = align === 'center' ? left - growW / 2 : align === 'right' ? left - growW : left
        return { fontSize: size, height, width, top: newTop, left: newLeft }
      }
      size = Math.max(10, Math.floor(size * availW / oneLineWidth))
    }
    while (size > 10 && measureAt(text, size) > availW) size--
    const height = Math.max(boxH, Math.ceil(size * TEXT_LINE_HEIGHT + TEXT_INSET_PX * 2))
    const width = Math.max(boxW, Math.ceil(measureAt(text, size) + TEXT_INSET_PX * 2))
    const newTop = height > boxH ? centeredTop(height) : top
    const growW = width - boxW
    const newLeft = growW > 0
      ? (align === 'center' ? left - growW / 2 : align === 'right' ? left - growW : left)
      : left
    return { fontSize: size, height, width, top: newTop, left: newLeft }
  }
  if (heightAt(startSize) <= availH) return { fontSize: startSize, height: boxH, width: boxW, top, left }
  // Cỡ tin được mà hộp ôm sát glyph quá ngắn: nới cao hộp ở đúng cỡ gốc
  // thay vì co chữ xuống sàn (v3 body 12px → 10px, JP 14px → 10px vì hộp
  // chỉ ôm glyph + padding 20px đã ăn hết hộp). Chỉ nới tới 2.5× hộp.
  if (trustSize) {
    const needH = Math.ceil(heightAt(startSize) + TEXT_INSET_PX * 2)
    if (needH > boxH && needH <= boxH * 2.5) {
      return { fontSize: startSize, height: needH, width: boxW, top: centeredTop(needH), left }
    }
  }
  // Chỉ co tới 70% cỡ gốc; co hơn nữa chữ sẽ quá nhỏ so với slide gốc.
  const floorSize = Math.max(10, Math.floor(startSize * 0.7))
  let lo = floorSize
  let hi = startSize
  while (hi - lo > 0.5) {
    const mid = (lo + hi) / 2
    if (heightAt(mid) <= availH) lo = mid
    else hi = mid
  }
  const size = Math.max(10, Math.floor(lo))
  if (heightAt(size) <= availH) return { fontSize: size, height: boxH, width: boxW, top, left }
  // Co tới sàn mà vẫn không vừa: nới cao hộp cho vừa (mọc đối xứng quanh
  // tâm hộp cũ) thay vì co chữ tiếp.
  const lines = wrapTextLines(text, availW, s => measureAt(s, size)).length
  const height = Math.ceil(lines * size * TEXT_LINE_HEIGHT + TEXT_INSET_PX * 2)
  return { fontSize: size, height, width: boxW, top: centeredTop(height), left }
}

// Vừa ảnh vào slide giữ nguyên tỉ lệ (letterbox, căn giữa) — đây là rect
// thật của phần tử hình sau khi chèn (Magic Layers: hình nằm đúng vị trí
// trước rồi mới tách lớp).
export const fitPictureRect = (imgW: number, imgH: number, slideW: number, slideH: number): SlideRect => {
  const scale = Math.min(slideW / imgW, slideH / imgH)
  const width = imgW * scale
  const height = imgH * scale
  return {
    left: (slideW - width) / 2,
    top: (slideH - height) / 2,
    width,
    height,
  }
}

// Hộp tuyệt đối (0-1000 theo toàn ảnh) của 1 phần tử (qua vùng slide).
export const toAbsoluteBox = (box: RelBox, region: RelBox): RelBox => ({
  x: region.x + (box.x / 1000) * region.w,
  y: region.y + (box.y / 1000) * region.h,
  w: (box.w / 1000) * region.w,
  h: (box.h / 1000) * region.h,
})

// Map hộp tương đối (0-1000, tính theo vùng slide trong ảnh) sang hộp trên
// slide, neo theo rect thật của hình đã chèn — không dùng viewportSize hay
// giả định kích thước slide.
export const mapRelBoxToPictureRect = (box: RelBox, region: RelBox, picRect: SlideRect): SlideRect => {
  const abs = toAbsoluteBox(box, region)
  return {
    left: picRect.left + (abs.x / 1000) * picRect.width,
    top: picRect.top + (abs.y / 1000) * picRect.height,
    width: (abs.w / 1000) * picRect.width,
    height: (abs.h / 1000) * picRect.height,
  }
}

// Giữ lại cho tương thích: map theo ảnh vừa khung slide (vùng slide = toàn ảnh).
export const mapRelBoxToSlide = (box: RelBox, imgW: number, imgH: number, slideW: number, slideH: number): SlideRect => {
  const picRect = fitPictureRect(imgW, imgH, slideW, slideH)
  return mapRelBoxToPictureRect(box, FULL_FRAME, picRect)
}

const clampBox = (box: RelBox): RelBox | null => {
  const x = Math.max(0, Math.min(1000, box.x || 0))
  const y = Math.max(0, Math.min(1000, box.y || 0))
  const w = Math.max(0, Math.min(1000 - x, box.w || 0))
  const h = Math.max(0, Math.min(1000 - y, box.h || 0))
  if (w < 2 || h < 2) return null
  return { x, y, w, h }
}

// Vùng slide trong ảnh: phải đủ lớn (≥10% khung hình) mới tin, còn lại
// coi như ảnh chỉ có slide (toàn khung).
const clampRegion = (value: unknown): RelBox | null => {
  if (!value || typeof value !== 'object') return null
  const r = value as { x?: unknown; y?: unknown; w?: unknown; h?: unknown }
  const box = clampBox({ x: Number(r.x), y: Number(r.y), w: Number(r.w), h: Number(r.h) })
  if (!box || box.w < 100 || box.h < 100) return null
  return box
}

// Chuẩn hóa + kiểm tra JSON Gemini trả về: bỏ phần tử lỗi/thiếu, kẹp tọa
// độ trong khung, giới hạn số phần tử để 1 JSON lỗi không phá cả slide.
export const sanitizeAnalysis = (raw: unknown): LayoutAnalysis | null => {
  if (!raw || typeof raw !== 'object') return null
  const input = raw as { background?: unknown; slideRegion?: unknown; elements?: unknown }
  const elements: LayoutElement[] = []
  if (Array.isArray(input.elements)) {
    for (const item of input.elements) {
      if (!item || typeof item !== 'object') continue
      const el = item as Partial<LayoutElement> & { x?: unknown; y?: unknown; w?: unknown; h?: unknown }
      const box = clampBox({ x: Number(el.x), y: Number(el.y), w: Number(el.w), h: Number(el.h) })
      if (!box) continue
      if (el.type === 'text') {
        const text = typeof (el as LayoutTextElement).text === 'string' ? (el as LayoutTextElement).text.trim() : ''
        if (!text) continue
        const t = el as LayoutTextElement
        elements.push({
          type: 'text', ...box, text,
          fontSize: (typeof t.fontSize === 'number' || t.fontSize === 'S' || t.fontSize === 'M' || t.fontSize === 'L') ? t.fontSize : 'M',
          bold: t.bold === true,
          color: isValidHex(t.color) ? t.color.trim() : '#333333',
          align: t.align === 'center' || t.align === 'right' ? t.align : 'left',
        })
      }
      else if (el.type === 'shape') {
        const s = el as LayoutShapeElement
        elements.push({
          type: 'shape', ...box,
          fill: isValidHex(s.fill) ? s.fill.trim() : '#dddddd',
          rounded: s.rounded === true,
        })
      }
      else if (el.type === 'photo') {
        elements.push({ type: 'photo', ...box, label: typeof (el as LayoutPhotoElement).label === 'string' ? (el as LayoutPhotoElement).label : '' })
      }
      if (elements.length >= MAX_ELEMENTS_PER_SLIDE) break
    }
  }
  return {
    background: isValidHex(input.background) ? input.background.trim() : undefined,
    slideRegion: clampRegion(input.slideRegion) ?? FULL_FRAME,
    elements: dropContainerPhotos(elements),
  }
}

// Ảnh chứa ≥2 phần tử khác là ảnh "nền thẻ" Gemini gom nhầm (vd cả thẻ
// thành viên thành 1 ảnh, trong khi avatar/icon/tên đã có phần tử riêng):
// giữ lại ảnh đó sẽ nhân đôi nội dung (chữ trong ảnh + ô chữ đè lên nhau,
// lệch nhau vài px thành chữ bóng ma). Chỉ bỏ ảnh chứa, giữ nguyên các
// phần tử con bên trong.
const containsBox = (outer: RelBox, inner: RelBox): boolean =>
  inner.x >= outer.x - 1 && inner.y >= outer.y - 1 &&
  inner.x + inner.w <= outer.x + outer.w + 1 &&
  inner.y + inner.h <= outer.y + outer.h + 1
const dropContainerPhotos = (list: LayoutElement[]): LayoutElement[] =>
  list.filter(el => {
    if (el.type !== 'photo') return true
    const innerCount = list.filter(o => o !== el && containsBox(el, o)).length
    return innerCount < 2
  })

// --- Hiệu chỉnh cỡ chữ số khi Gemini trả chiều cao glyph thay vì cỡ em --
// Thí nghiệm thật (JSON Gemini của slide Genki 1): tên thành viên Gemini
// trả fontSize 18 trong khi cỡ em thật đo bằng PIL là ~27 — đúng tỉ lệ
// chiều cao cap-height ≈ 0.7 × em (chữ Nhật: glyph ≈ 0.85 × em). Prompt đã
// dặn lấy cỡ em nhưng model vẫn trả glyph-height ở một số ô, không ổn
// định theo từng phần tử nên phải hiệu chỉnh bằng số liệu:
// - Chỉ áp cho chữ 1 dòng KHÔNG nằm trên panel nhỏ (chữ trên chip/tag có
//   hộp chứa padding của panel nên không đo bằng chiều rộng hộp được).
// - Chỉ khi hộp ôm sát glyph (cao < cỡ × 1.4, tức không phải hộp dòng) và
//   cỡ Gemini đưa nhỏ hơn hẳn cỡ lấp đầy hộp (cỡ < 0.8 × cỡ lấp đầy):
//   cỡ đúng = min(cỡ lấp đầy hộp, cỡ / 0.7 latin hoặc / 0.85 CJK).
// - Cỡ S/M/L không hiệu chỉnh (bucket vốn đã là ước lượng cỡ em).
export const correctGlyphHeightSize = (
  text: string,
  font: string,
  boxW: number,
  boxH: number,
  size: number,
  bold: boolean,
  measure: TextMeasure,
  onPanel: boolean,
  singleLine: boolean,
): number => {
  if (onPanel || !singleLine || !Number.isFinite(size) || size <= 0) return size
  const availW = Math.max(10, boxW - TEXT_INSET_PX * 2)
  const emW = measure(text, 1, font, bold)
  if (emW <= 0) return size
  const fillSize = availW / emW
  if (size >= 0.85 * fillSize) return size
  if (boxH >= size * TEXT_LINE_HEIGHT - 0.5) return size
  const factor = CJK_CHAR_RE.test(text) ? 0.85 : 0.7
  return Math.max(size, Math.round(Math.min(fillSize, size / factor)))
}

// Chữ có nằm trên panel nhỏ không (chip/tag): shape chứa trọn hộp chữ và
// shape chỉ lớn hơn hộp chữ một chút (panel ôm chữ). Chữ trên panel có hộp
// chứa padding của panel nên không dùng chiều rộng hộp để hiệu chỉnh cỡ.
const isOnSmallPanel = (rect: SlideRect, shapeRects: SlideRect[]): boolean =>
  shapeRects.some(s =>
    s.left <= rect.left + 1 && s.top <= rect.top + 1 &&
    s.left + s.width >= rect.left + rect.width - 1 &&
    s.top + s.height >= rect.top + rect.height - 1 &&
    s.height < 2.5 * rect.height && s.width < 3 * rect.width)

// --- Độ tương phản chữ trên nền (phát hiện màu nền shape bị đọc sai) ----
const hexToRgb = (hex: string): [number, number, number] | null => {
  const m = /^#([0-9a-fA-F]{6})$/.exec(hex.trim())
  if (!m) return null
  const n = parseInt(m[1], 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

const relativeLuminance = (hex: string): number => {
  const rgb = hexToRgb(hex)
  if (!rgb) return 1
  const [r, g, b] = rgb.map(v => {
    const c = v / 255
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

export const contrastRatio = (a: string, b: string): number => {
  const l1 = relativeLuminance(a)
  const l2 = relativeLuminance(b)
  const [hi, lo] = l1 >= l2 ? [l1, l2] : [l2, l1]
  return (hi + 0.05) / (lo + 0.05)
}

// Dựng các layer từ kết quả phân tích, thay thế hình đã chèn ngay tại chỗ.
// cropImage nhận hộp tuyệt đối của vùng photo và trả về dataURL ảnh đã cắt
// từ ảnh gốc (giữ đúng tỉ lệ, không méo).
// Thứ tự lớp: shape → photo → text (khối nền nằm dưới chữ như slide thật).
// Ô chữ đặt fixedHeight để chữ thừa bị kẹp trong khung thay vì tràn ra
// chồng lên phần tử khác (bản đầu không đặt nên chữ to là vỡ cả slide).
// --- Textbox overlay (cách 1) -------------------------------------------------
// Ảnh gốc giữ nguyên làm nền slide, chỉ thêm các ô chữ chỉnh được ĐÈ LÊN
// TRÊN ảnh — mỗi vùng text Gemini trả về một textbox, dùng đúng logic
// vị trí/cỡ font/fit của code tạo lớp text cũ. Không dựng thêm shape,
// photo, chip, icon hay avatar nào: ảnh gốc đã hiển thị tất cả, chỉ chữ
// mới cần sửa được. Vì ảnh còn nguyên nên slide không thể vỡ layout như
// kiểu tách lớp cũ (Gemini đoán tọa độ khác nhau mỗi lần chạy).

export interface BuildOverlaysOptions {
  // Rect thật của phần tử hình trên slide (tọa độ thiết kế).
  picRect: SlideRect
  slideSize: { width: number; height: number }
  // Bề rộng ảnh gửi Gemini (px) — mốc quy đổi fontSize dạng số.
  smallWidth: number
  // Hàm đo độ rộng chữ (mặc định đo thật bằng canvas; test truyền hàm ước
  // lượng vì Node không có document).
  measureText?: TextMeasure
}

export interface BuiltOverlays {
  elements: PPTTextElement[]
}

// Nền của ô chữ overlay:
// - Nằm trên shape màu đặc → lấy màu fill của shape làm nền (che chữ gốc
//   sạch để chữ mới không bị bóng ma). Hộp có nền KHÔNG được tràn ra ngoài
//   shape bên dưới: hộp bị kẹp vào đúng rect của shape.
// - Chữ trên ảnh/nền trần → để trong suốt (chữ overlay cùng nội dung + cỡ
//   đè lên chữ gốc). Khi phân vân thì chọn trong suốt.
// Ô có nền dùng inset dọc 0, ngang 8 (chip thấp ~23px mà cỡ 16px cần
// 16 × 1.4 = 22.4px nên inset 10px mặc định không vừa); chữ căn giữa dọc.
const OVERLAY_FILL_INSET: [number, number, number, number] = [0, 8, 0, 8]

interface ShapeUnderlay { rect: SlideRect; fill: string }

// Giao 2 hộp, trả null nếu giao nhau quá nhỏ (< 2px một chiều).
const intersectRect = (a: SlideRect, b: SlideRect): SlideRect | null => {
  const left = Math.max(a.left, b.left)
  const top = Math.max(a.top, b.top)
  const right = Math.min(a.left + a.width, b.left + b.width)
  const bottom = Math.min(a.top + a.height, b.top + b.height)
  if (right - left < 2 || bottom - top < 2) return null
  return { left, top, width: right - left, height: bottom - top }
}

// Shape màu đặc nằm ngay dưới vùng chữ: shape chứa tâm hộp chữ (chồng
// nhau thì lấy shape trên cùng, tức shape đứng sau trong JSON).
const shapeUnderText = (rect: SlideRect, shapes: ShapeUnderlay[]): ShapeUnderlay | null => {
  const cx = rect.left + rect.width / 2
  const cy = rect.top + rect.height / 2
  let found: ShapeUnderlay | null = null
  for (const s of shapes) {
    if (cx >= s.rect.left && cx <= s.rect.left + s.rect.width &&
      cy >= s.rect.top && cy <= s.rect.top + s.rect.height) found = s
  }
  return found
}

// Co cỡ chữ cho vừa đúng hộp cố định (không nới hộp): tìm cỡ lớn nhất
// ≤ startSize mà chữ vừa (từng dòng ≤ availW, cao = số dòng × cỡ × 1.4
// ≤ availH). Trả null nếu co tới 10px vẫn không vừa.
export const shrinkFontToFit = (
  text: string,
  font: string,
  boxW: number,
  boxH: number,
  startSize: number,
  bold: boolean,
  measure: TextMeasure,
  insetV: number,
  insetH: number,
): number | null => {
  const availW = Math.max(10, boxW - insetH * 2)
  const availH = Math.max(10, boxH - insetV * 2)
  const fits = (size: number): boolean => {
    const lines = wrapTextLines(text, availW, s => measure(s, size, font, bold))
    return lines.length * size * TEXT_LINE_HEIGHT <= availH &&
      lines.every(l => measure(l, size, font, bold) <= availW)
  }
  if (fits(startSize)) return startSize
  if (!fits(10)) return null
  let lo = 10
  let hi = startSize
  while (hi - lo > 0.5) {
    const mid = (lo + hi) / 2
    if (fits(mid)) lo = mid
    else hi = mid
  }
  return Math.max(10, Math.floor(lo))
}

// Dựng các textbox overlay từ kết quả phân tích: chỉ chữ, không shape,
// không photo. Ô chữ đặt fixedHeight để chữ thừa bị kẹp trong khung thay
// vì tràn ra chồng lên phần tử khác, cộng thêm autofit co chữ vừa khung
// ngay sau khi dựng (ở hook).
export const buildTextOverlaysFromAnalysis = (
  analysis: LayoutAnalysis,
  opts: BuildOverlaysOptions,
): BuiltOverlays => {
  const region = analysis.slideRegion ?? FULL_FRAME
  const elements: PPTTextElement[] = []
  // Rect các shape trên slide (để biết chữ nào nằm trên panel nhỏ + lấy
  // màu nền cho ô chữ đè lên panel đó).
  const shapeRects = (analysis.elements || [])
    .filter((el): el is LayoutShapeElement => el.type === 'shape')
    .map(el => ({ rect: mapRelBoxToPictureRect(el, region, opts.picRect), fill: el.fill || '#dddddd' }))
  const shapeOnlyRects = shapeRects.map(s => s.rect)

  for (const el of (analysis.elements || [])) {
    if (el.type !== 'text') continue
    const rect = mapRelBoxToPictureRect(el, region, opts.picRect)
    if (rect.width < 2 || rect.height < 2) continue

    const font = fontForText(el.text)
    const rawSize = fontSizePx(el.fontSize, opts.slideSize.width, opts.smallWidth)
    const measure = opts.measureText ?? measureTextWidthCanvas
    // Hiệu chỉnh cỡ số khi Gemini trả chiều cao glyph thay vì cỡ em
    // (chỉ chữ 1 dòng, không nằm trên panel nhỏ). CHỈ áp cho cỡ số:
    // bucket S/M/L (M=28...) đã là thang em — hiệu chỉnh sẽ thổi phồng.
    const singleLine = !el.text.includes('\n') && rect.height <= rawSize * 1.9
    const isNumeric = typeof el.fontSize === 'number'
    const size = isNumeric
      ? correctGlyphHeightSize(
        el.text, font, rect.width, rect.height, rawSize, el.bold === true, measure,
        isOnSmallPanel(rect, shapeOnlyRects), singleLine,
      )
      : rawSize
    // Đo và chỉnh chữ cho vừa hộp trước khi dựng: hộp Gemini trả về ôm
    // sát glyph nên chữ gốc luôn tràn — fitTextToBox co chữ (1 dòng: co
    // theo chiều rộng rồi nới cao hộp; nhiều dòng: co theo chiều cao),
    // giữ tâm nét chữ không đổi để không lệch khỏi panel/mép slide.
    const fitted = fitTextToBox(el.text, font, rect.width, rect.height, size, el.bold === true, measure, {
      top: rect.top,
      left: rect.left,
      align: el.align || 'left',
      slideHeight: opts.slideSize.height,
      slideWidth: opts.slideSize.width,
      trustSize: isNumeric,
    })
    const color = el.color || '#333333'

    // Nền: shape màu đặc nằm ngay dưới tâm chữ thì lấy fill của nó; chữ
    // tối trên nền tối (tương phản < 3.5) là màu nền bị Gemini đọc sai
    // (vd dải footer trắng bị đọc thành thanh xanh đặc) → để trong suốt
    // cho chữ đọc được trên nền thật của ảnh.
    const under = shapeUnderText(
      { left: fitted.left, top: fitted.top, width: fitted.width, height: fitted.height },
      shapeRects,
    )
    let fill: string | undefined
    let box: SlideRect = { left: fitted.left, top: fitted.top, width: fitted.width, height: fitted.height }
    let fontSize = fitted.fontSize
    if (under && !(contrastRatio(color, under.fill) < 3.5 &&
      relativeLuminance(under.fill) < 0.25 && relativeLuminance(color) < 0.4)) {
      // Hộp có nền không được tràn ra ngoài shape: kẹp hộp vào shape,
      // co chữ cho vừa hộp đã kẹp; không vừa thì để trong suốt.
      const clamped = intersectRect(box, under.rect)
      if (clamped) {
        const shrunk = shrinkFontToFit(el.text, font, clamped.width, clamped.height, fontSize, el.bold === true, measure, OVERLAY_FILL_INSET[0], OVERLAY_FILL_INSET[1])
        if (shrunk !== null) {
          fill = under.fill
          box = clamped
          fontSize = shrunk
        }
      }
    }

    const textEl: PPTTextElement = {
      type: 'text',
      id: nanoid(10),
      left: box.left,
      top: box.top,
      width: box.width,
      height: box.height,
      rotate: 0,
      content: buildTextContent(el.text, fontSize, color, font, el.bold === true, el.align || 'left'),
      defaultFontName: font,
      defaultColor: color,
      lineHeight: 1.4,
      fixedHeight: true,
    }
    if (fill) {
      textEl.fill = fill
      textEl.inset = OVERLAY_FILL_INSET
      textEl.vAlign = 'middle'
    }
    elements.push(textEl)
  }

  return { elements }
}

// Chọn các ảnh trong danh sách phần tử đang chọn để thêm textbox overlay
// ngay tại chỗ (bấm menu là chạy luôn ảnh đang chọn, không hỏi file).
// Chế độ sửa master: phần tử đang chọn nằm trong master, không xử lý tại
// slide — trả [] để luồng chọn file mở ra như cũ. Lẫn phần tử khác
// (chữ/shape) thì chỉ lấy ảnh, bỏ qua phần còn lại.
export const pickImagesToSplit = (elements: PPTElement[] | undefined | null, isEditingMaster: boolean): PPTImageElement[] => {
  if (isEditingMaster || !elements) return []
  return elements.filter((el): el is PPTImageElement => el.type === 'image')
}

// Chèn các textbox overlay ngay SAU phần tử ảnh (nằm trên ảnh, ảnh giữ
// nguyên id/vị trí/kích thước/thứ tự lớp, các phần tử khác không đổi).
// Trả null nếu không tìm thấy ảnh.
export const insertOverlaysAboveElement = (elements: PPTElement[], targetId: string, overlays: PPTElement[]): PPTElement[] | null => {
  const idx = elements.findIndex(el => el.id === targetId)
  if (idx < 0) return null
  const next = [...elements]
  next.splice(idx + 1, 0, ...overlays)
  return next
}

// --- Helper ảnh trên canvas ---

export interface LoadedImage {
  // Ảnh GỐC (dataURL, đủ độ phân giải) — dùng chèn vào slide làm nền.
  // KHÔNG thu nhỏ file upload: giữ nguyên gốc để không tụt dưới 72dpi.
  dataUrl: string
  width: number
  height: number
  // Ảnh thu nhỏ gửi Gemini (base64 JPEG, tối đa 1280px) — CHỈ để phân
  // tích, không dùng hiển thị hay cắt.
  smallBase64: string
  smallMimeType: string
  smallWidth: number
  smallHeight: number
}

const loadImageElement = (src: string): Promise<HTMLImageElement> => new Promise((resolve, reject) => {
  const img = new Image()
  img.onload = () => resolve(img)
  img.onerror = () => reject(new Error('Không đọc được file ảnh'))
  img.src = src
})

const readFileAsDataURL = (file: File): Promise<string> => new Promise((resolve, reject) => {
  const reader = new FileReader()
  reader.onload = () => resolve(reader.result as string)
  reader.onerror = () => reject(new Error('Không đọc được file ảnh'))
  reader.readAsDataURL(file)
})

// Đọc ảnh từ dataURL (ảnh đã có trên slide, hoặc file vừa up): giữ bản
// gốc để chèn + cắt, thêm bản thu nhỏ (tối đa 1280px, JPEG 0.85) CHỈ để
// gửi Gemini phân tích cho nhẹ và nhanh.
export const prepareImageDataUrl = async (dataUrl: string, maxDim = 1280): Promise<LoadedImage> => {
  const img = await loadImageElement(dataUrl)
  const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight))
  const w = Math.max(1, Math.round(img.naturalWidth * scale))
  const h = Math.max(1, Math.round(img.naturalHeight * scale))
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Không tạo được canvas để xử lý ảnh')
  ctx.drawImage(img, 0, 0, w, h)
  const smallDataUrl = canvas.toDataURL('image/jpeg', 0.85)
  const smallBase64 = smallDataUrl.split(',')[1] || ''
  if (!smallBase64) throw new Error('Không nén được ảnh để gửi Gemini')
  return {
    dataUrl,
    width: img.naturalWidth,
    height: img.naturalHeight,
    smallBase64,
    smallMimeType: 'image/jpeg',
    smallWidth: w,
    smallHeight: h,
  }
}

// Đọc file ảnh: giữ bản gốc để chèn + cắt, thêm bản thu nhỏ (tối đa
// 1280px, JPEG 0.85) CHỈ để gửi Gemini phân tích cho nhẹ và nhanh.
export const prepareImageFile = async (file: File, maxDim = 1280): Promise<LoadedImage> => {
  const dataUrl = await readFileAsDataURL(file)
  return prepareImageDataUrl(dataUrl, maxDim)
}
