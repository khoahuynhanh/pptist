// Ảnh → Layout: phân tích ảnh slide bằng Gemini vision rồi dựng lại thành
// slide với các phần tử SỬA ĐƯỢC (ô chữ, hình khối, ảnh cắt từ gốc) —
// tuyệt đối KHÔNG dán nguyên hình làm nền.
//
// File này chứa logic thuần (map JSON → element, hình học, font theo ngôn
// ngữ) + helper ảnh trên canvas (thu nhỏ / cắt vùng). Luồng chạy nằm ở
// hooks/useImageToLayout.ts.

import { nanoid } from 'nanoid'
import { ShapePathFormulasKeys } from '@/types/slides'
import { SHAPE_PATH_FORMULAS } from '@/configs/shapes'
import type { PPTElement, PPTImageElement, PPTShapeElement, PPTTextElement, Slide } from '@/types/slides'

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
  elements?: LayoutElement[]
}

// Tọa độ tương đối Gemini dùng: 0-1000, gốc trên-trái.
export interface RelBox { x: number; y: number; w: number; h: number }

const MAX_ELEMENTS_PER_SLIDE = 60

// Font theo ngôn ngữ đích — đúng quy tắc đã chốt cho tính năng dịch:
// chữ có kana/kanji dùng Meiryo, còn lại (tiếng Việt/latin) dùng Roboto.
const JAPANESE_RE = /[\u3040-\u30ff\u4e00-\u9faf]/
export const fontForText = (text: string): string => JAPANESE_RE.test(text) ? 'Meiryo' : 'Roboto'

const isValidHex = (value: unknown): value is string =>
  typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value.trim())

// Cỡ chữ theo slide rộng 1280px (tỉ lệ theo chiều rộng slide thực tế).
const fontSizePx = (size: LayoutTextElement['fontSize'], slideWidth: number): number => {
  if (typeof size === 'number' && Number.isFinite(size)) return Math.max(10, Math.min(120, Math.round(size)))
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

// Map hộp tương đối (0-1000) sang hộp trên slide: vừa ảnh vào slide giữ
// nguyên tỉ lệ (letterbox, căn giữa) rồi mới map — ảnh 4:3 trên slide 16:9
// không bị méo, vùng photo cắt ra cũng khớp đúng tỉ lệ.
export const mapRelBoxToSlide = (box: RelBox, imgW: number, imgH: number, slideW: number, slideH: number) => {
  const scale = Math.min(slideW / imgW, slideH / imgH)
  const offsetX = (slideW - imgW * scale) / 2
  const offsetY = (slideH - imgH * scale) / 2
  return {
    left: offsetX + (box.x / 1000) * imgW * scale,
    top: offsetY + (box.y / 1000) * imgH * scale,
    width: (box.w / 1000) * imgW * scale,
    height: (box.h / 1000) * imgH * scale,
  }
}

const clampBox = (box: RelBox): RelBox | null => {
  const x = Math.max(0, Math.min(1000, box.x || 0))
  const y = Math.max(0, Math.min(1000, box.y || 0))
  const w = Math.max(0, Math.min(1000 - x, box.w || 0))
  const h = Math.max(0, Math.min(1000 - y, box.h || 0))
  if (w < 5 || h < 5) return null
  return { x, y, w, h }
}

const RECT_PATH = 'M 0 0 L 200 0 L 200 200 L 0 200 Z'

// Chuẩn hóa + kiểm tra JSON Gemini trả về: bỏ phần tử lỗi/thiếu, kẹp tọa
// độ trong khung, giới hạn số phần tử để 1 JSON lỗi không phá cả slide.
export const sanitizeAnalysis = (raw: unknown): LayoutAnalysis | null => {
  if (!raw || typeof raw !== 'object') return null
  const input = raw as { background?: unknown; elements?: unknown }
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
    elements,
  }
}

// Dựng 1 slide từ kết quả phân tích. cropImage nhận hộp tương đối của vùng
// photo và trả về dataURL ảnh đã cắt từ ảnh gốc (giữ đúng tỉ lệ, không méo).
// Thứ tự lớp: shape → photo → text (khối nền nằm dưới chữ như slide thật).
export const buildSlideFromAnalysis = async (
  analysis: LayoutAnalysis,
  imgSize: { width: number; height: number },
  slideSize: { width: number; height: number },
  cropImage: (box: RelBox) => Promise<string>,
): Promise<Slide> => {
  const elements: PPTElement[] = []
  const sorted = [...(analysis.elements || [])].sort((a, b) => {
    const order = { shape: 0, photo: 1, text: 2 } as const
    return order[a.type] - order[b.type]
  })

  for (const el of sorted) {
    const rect = mapRelBoxToSlide(el, imgSize.width, imgSize.height, slideSize.width, slideSize.height)
    if (rect.width < 2 || rect.height < 2) continue

    if (el.type === 'text') {
      const font = fontForText(el.text)
      const size = fontSizePx(el.fontSize, slideSize.width)
      const textEl: PPTTextElement = {
        type: 'text',
        id: nanoid(10),
        left: rect.left,
        top: rect.top,
        width: rect.width,
        height: rect.height,
        rotate: 0,
        content: buildTextContent(el.text, size, el.color || '#333333', font, el.bold === true, el.align || 'left'),
        defaultFontName: font,
        defaultColor: el.color || '#333333',
        lineHeight: 1.4,
      }
      elements.push(textEl)
    }
    else if (el.type === 'shape') {
      const shapeEl: PPTShapeElement = el.rounded
        ? {
            type: 'shape',
            id: nanoid(10),
            left: rect.left,
            top: rect.top,
            width: rect.width,
            height: rect.height,
            rotate: 0,
            viewBox: [rect.width, rect.height],
            path: SHAPE_PATH_FORMULAS[ShapePathFormulasKeys.ROUND_RECT].formula(rect.width, rect.height, [0.125]),
            pathFormula: ShapePathFormulasKeys.ROUND_RECT,
            keypoints: [0.125],
            fill: el.fill || '#dddddd',
            fixedRatio: false,
          }
        : {
            type: 'shape',
            id: nanoid(10),
            left: rect.left,
            top: rect.top,
            width: rect.width,
            height: rect.height,
            rotate: 0,
            viewBox: [200, 200],
            path: RECT_PATH,
            fill: el.fill || '#dddddd',
            fixedRatio: false,
          }
      elements.push(shapeEl)
    }
    else {
      let src = ''
      try {
        src = await cropImage(el)
      }
      catch {
        continue
      }
      if (!src) continue
      const imgEl: PPTImageElement = {
        type: 'image',
        id: nanoid(10),
        left: rect.left,
        top: rect.top,
        width: rect.width,
        height: rect.height,
        rotate: 0,
        src,
        fixedRatio: true,
      }
      elements.push(imgEl)
    }
  }

  const slide: Slide = {
    id: nanoid(10),
    elements,
  }
  if (analysis.background && analysis.background.toLowerCase() !== '#ffffff') {
    slide.background = { type: 'solid', color: analysis.background }
  }
  return slide
}

// --- Helper ảnh trên canvas ---

export interface LoadedImage {
  // Ảnh gốc (dataURL) để cắt vùng photo.
  dataUrl: string
  width: number
  height: number
  // Ảnh thu nhỏ gửi Gemini (base64 JPEG, tối đa 1280px).
  smallBase64: string
  smallMimeType: string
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

// Đọc file ảnh: giữ bản gốc để cắt + bản thu nhỏ (tối đa 1280px, JPEG 0.85)
// để gửi Gemini cho nhẹ và nhanh.
export const prepareImageFile = async (file: File, maxDim = 1280): Promise<LoadedImage> => {
  const dataUrl = await readFileAsDataURL(file)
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
  }
}

// Cắt đúng 1 vùng (tọa độ tương đối 0-1000) từ ảnh gốc, trả về dataURL JPEG.
// Vùng cắt giữ nguyên tỉ lệ gốc nên ảnh đặt lên slide không bị méo.
export const cropImageRegion = async (loaded: LoadedImage, box: RelBox): Promise<string> => {
  const img = await loadImageElement(loaded.dataUrl)
  const sx = (box.x / 1000) * loaded.width
  const sy = (box.y / 1000) * loaded.height
  const sw = Math.max(1, (box.w / 1000) * loaded.width)
  const sh = Math.max(1, (box.h / 1000) * loaded.height)
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(sw)
  canvas.height = Math.round(sh)
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Không tạo được canvas để cắt ảnh')
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/jpeg', 0.9)
}
