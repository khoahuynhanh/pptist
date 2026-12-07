// Ảnh → Layout kiểu Canva Magic Layers: phân tích ảnh slide bằng Gemini
// vision rồi tách thành các layer SỬA ĐƯỢC (ô chữ, hình khối, ảnh cắt từ
// gốc) — tuyệt đối KHÔNG dán nguyên hình làm nền.
//
// Luồng mới (xem hooks/useImageToLayout): hình được CHÈN TRƯỚC vào slide
// (nằm vừa khung, đúng vị trí), sau đó Gemini phân tích và app THAY THẾ
// hình đó ngay tại chỗ bằng các layer. Mọi tọa độ 0-1000 của Gemini được
// map theo rect THẬT của phần tử hình trên slide (left/top/width/height
// theo tọa độ slide thật) — không dùng viewportSize hay giả định kích
// thước slide nữa, nên không thể lệch tỉ lệ 1.5x như bản đầu.
//
// Chất lượng hình — tối thiểu 72dpi (xem trên PC):
// - Hình chèn và crop đều lấy từ FILE GỐC đủ độ phân giải, KHÔNG nén/thu
//   nhỏ. Bản thu nhỏ tối đa 1280px chỉ gửi Gemini để phân tích, không dùng
//   để hiển thị hay cắt.
// - effectiveDpi(px hiển thị) = bề rộng px × 96 / bề rộng hiển thị (px
//   thiết kế); dưới 72dpi thì caller báo mờ cho user, không tự upscale.
//
// File này chứa logic thuần (map JSON → element, hình học, font theo ngôn
// ngữ, kiểm tra dpi) + helper ảnh trên canvas (thu nhỏ / cắt vùng).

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

export interface SharpnessWarning {
  label: string
  dpi: number
  pixelWidth: number
  displayWidth: number
}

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
  if (w < 5 || h < 5) return null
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

const RECT_PATH = 'M 0 0 L 200 0 L 200 200 L 0 200 Z'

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
    elements,
  }
}

export interface BuildSlideOptions {
  // Rect thật của phần tử hình đã chèn trên slide (tọa độ thiết kế).
  picRect: SlideRect
  slideSize: { width: number; height: number }
  // Kích thước ảnh GỐC (px) — dùng kiểm tra dpi của từng crop.
  imgSize: { width: number; height: number }
  // Bề rộng ảnh gửi Gemini (px) — mốc quy đổi fontSize dạng số.
  smallWidth: number
  // Cắt 1 vùng (hộp tuyệt đối 0-1000 theo toàn ảnh) từ ảnh GỐC.
  cropImage: (box: RelBox) => Promise<string>
}

export interface BuiltSlide {
  elements: PPTElement[]
  background?: Slide['background']
  // Các crop dưới 72dpi khi hiển thị (hình gốc nhỏ) — caller báo mờ cho user.
  lowDpiCrops: SharpnessWarning[]
}

// Dựng các layer từ kết quả phân tích, thay thế hình đã chèn ngay tại chỗ.
// cropImage nhận hộp tuyệt đối của vùng photo và trả về dataURL ảnh đã cắt
// từ ảnh gốc (giữ đúng tỉ lệ, không méo).
// Thứ tự lớp: shape → photo → text (khối nền nằm dưới chữ như slide thật).
// Ô chữ đặt fixedHeight để chữ thừa bị kẹp trong khung thay vì tràn ra
// chồng lên phần tử khác (bản đầu không đặt nên chữ to là vỡ cả slide).
export const buildSlideFromAnalysis = async (
  analysis: LayoutAnalysis,
  opts: BuildSlideOptions,
): Promise<BuiltSlide> => {
  const region = analysis.slideRegion ?? FULL_FRAME
  const elements: PPTElement[] = []
  const lowDpiCrops: SharpnessWarning[] = []
  const sorted = [...(analysis.elements || [])].sort((a, b) => {
    const order = { shape: 0, photo: 1, text: 2 } as const
    return order[a.type] - order[b.type]
  })

  for (const el of sorted) {
    const rect = mapRelBoxToPictureRect(el, region, opts.picRect)
    if (rect.width < 2 || rect.height < 2) continue

    if (el.type === 'text') {
      const font = fontForText(el.text)
      const size = fontSizePx(el.fontSize, opts.slideSize.width, opts.smallWidth)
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
        fixedHeight: true,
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
      const absBox = toAbsoluteBox(el, region)
      let src = ''
      try {
        src = await opts.cropImage(absBox)
      }
      catch {
        continue
      }
      if (!src) continue
      // Độ nét crop khi hiển thị: px gốc của vùng cắt / inch hiển thị.
      const cropPxW = (absBox.w / 1000) * opts.imgSize.width
      const cropPxH = (absBox.h / 1000) * opts.imgSize.height
      const dpi = Math.min(effectiveDpi(cropPxW, rect.width), effectiveDpi(cropPxH, rect.height))
      if (dpi < MIN_DPI) {
        lowDpiCrops.push({
          label: el.label || 'ảnh cắt',
          dpi,
          pixelWidth: Math.round(cropPxW),
          displayWidth: Math.round(rect.width),
        })
      }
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

  const built: BuiltSlide = { elements, lowDpiCrops }
  if (analysis.background && analysis.background.toLowerCase() !== '#ffffff') {
    built.background = { type: 'solid', color: analysis.background }
  }
  return built
}

// Chọn các ảnh trong danh sách phần tử đang chọn để tách tại chỗ (kiểu
// Canva Magic Layers: bấm menu là tách luôn ảnh đang chọn, không hỏi
// file). Chế độ sửa master: phần tử đang chọn nằm trong master, không
// tách tại slide — trả [] để luồng chọn file mở ra như cũ. Lẫn phần tử
// khác (chữ/shape) thì chỉ lấy ảnh, bỏ qua phần còn lại.
export const pickImagesToSplit = (elements: PPTElement[] | undefined | null, isEditingMaster: boolean): PPTImageElement[] => {
  if (isEditingMaster || !elements) return []
  return elements.filter((el): el is PPTImageElement => el.type === 'image')
}

// Thay 1 phần tử trong danh sách bằng các layer mới ngay tại vị trí cũ
// (giữ nguyên thứ tự lớp). Trả null nếu không tìm thấy phần tử cần thay.
export const replaceElementWithLayers = (elements: PPTElement[], targetId: string, layers: PPTElement[]): PPTElement[] | null => {
  const idx = elements.findIndex(el => el.id === targetId)
  if (idx < 0) return null
  const next = [...elements]
  next.splice(idx, 1, ...layers)
  return next
}

// --- Helper ảnh trên canvas ---

export interface LoadedImage {
  // Ảnh GỐC (dataURL, đủ độ phân giải) — dùng chèn vào slide và cắt vùng
  // photo. KHÔNG thu nhỏ file upload: chèn hay cắt đều giữ nguyên gốc để
  // không tụt dưới 72dpi.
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

// Cắt đúng 1 vùng (tọa độ tuyệt đối 0-1000 theo toàn ảnh) từ ẢNH GỐC đủ độ
// phân giải, trả về dataURL JPEG. KHÔNG dùng bản thu nhỏ gửi Gemini để
// cắt — cắt từ bản nhỏ là tự làm mờ ảnh đầu ra.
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
