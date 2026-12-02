// Kiểm tra lỗi thiết kế tự động (QA) — tính năng #5
//
// Quét CẢ deck và trả về danh sách cảnh báo. CHỈ CẢNH BÁO: không chặn xuất
// file, không tự sửa gì — người dùng tự quyết định có sửa hay không.
//
// Các loại lỗi được kiểm tra:
// - overflow:     chữ tràn khỏi khung (hộp chữ cố định chiều cao)
// - contrast:     chữ khó đọc trên nền (tương phản thấp)
// - noTitle:      slide thiếu tiêu đề (heuristic, xem dưới)
// - lowResImage:  ảnh độ phân giải thấp so với kích thước hiển thị
// - smallText:    chữ quá nhỏ
//
// Giới hạn đã biết (ghi rõ để không hiểu lầm là kiểm tra toàn diện):
// - Không kiểm tra chữ trên nền ẢNH hoặc nền GRADIENT: không đo được màu
//   nền hiệu dụng dưới từng chữ nên loại contrast được bỏ qua ở các slide
//   đó (chỉ kiểm nền solid).
// - Không kiểm tra chữ trong BẢNG, BIỂU ĐỒ, công thức LATEX và chữ trong
//   HÌNH (shape text): chỉ kiểm phần tử text thường.
// - Chữ DỌC (vertical) được bỏ qua ở kiểm tra tràn khung vì cách đo
//   scrollHeight không áp dụng cho writing-mode dọc.
// - Ảnh SVG được bỏ qua ở kiểm tra độ phân giải (ảnh vector không bị mờ
//   khi phóng to).
// - Ảnh tải lỗi / quá thời gian chờ (8s) được bỏ qua âm thầm, không báo
//   lỗi — vì không đo được chứ không phải vì ảnh đạt.

import tinycolor from 'tinycolor2'
import type { Slide, PPTTextElement, PPTImageElement } from '@/types/slides'
import { getMaxFontSize } from '@/utils/textAutofit'

export type QAIssueType = 'overflow' | 'contrast' | 'noTitle' | 'lowResImage' | 'smallText'

export interface QAIssue {
  slideIndex: number
  slideNo: number // số thứ tự hiển thị (1-based)
  type: QAIssueType
  message: string
  elementId?: string
}

// Nhãn tiếng Việt cho từng loại lỗi (dialog dùng để hiển thị)
export const QA_ISSUE_LABELS: Record<QAIssueType, string> = {
  overflow: 'Chữ tràn khung',
  contrast: 'Tương phản thấp',
  noTitle: 'Thiếu tiêu đề',
  lowResImage: 'Ảnh mờ',
  smallText: 'Chữ quá nhỏ',
}

// --- Ngưỡng (đã chọn, ghi rõ để dễ chỉnh sau này) --------------------------

// Dung sai khi so chiều cao đo được với chiều cao khung (px)
const OVERFLOW_TOLERANCE_PX = 1
// Tương phản chữ/nền tối thiểu (WCAG AA cho chữ lớn là 3:1; chữ nhỏ cần
// 4.5:1 nhưng QA này chỉ cảnh báo trường hợp rõ ràng khó đọc nên lấy 3:1)
const CONTRAST_MIN = 3
// Heuristic "thiếu tiêu đề": slide được coi là CÓ tiêu đề nếu có hộp chữ
// loại title, HOẶC có chữ cỡ >= 28px nằm ở nửa trên slide. Ngược lại thì
// báo thiếu. Slide đầu tiên (bìa) vẫn kiểm như thường.
const TITLE_MIN_FONT_SIZE = 28
// Chiều cao slide trong hệ tọa độ của PPTist (viewportSize 1000, tỉ lệ
// 16:9 => cao 562.5). Dùng để xác định "nửa trên slide".
const SLIDE_HEIGHT = 562.5
// Ảnh bị coi là độ phân giải thấp khi chiều rộng (hoặc cao) thật nhỏ hơn
// 75% kích thước hiển thị trên slide.
const LOW_RES_RATIO = 0.75
// Cỡ chữ lớn nhất trong hộp < 12px thì coi là quá nhỏ.
const MIN_FONT_SIZE = 12
// Thời gian chờ tối đa khi tải một ảnh để đo kích thước thật (ms)
const IMAGE_LOAD_TIMEOUT_MS = 8000

export interface RunDesignQAOptions {
  // Màu nền mặc định của theme, dùng khi slide không khai báo nền riêng
  themeBackgroundColor?: string
}

// --- Tiện ích ----------------------------------------------------------------

const stripHtml = (html: string): string => {
  const doc = new DOMParser().parseFromString(`<div>${html}</div>`, 'text/html')
  return doc.body.textContent || ''
}

// --- 1. Chữ tràn khung -------------------------------------------------------
// Chỉ đo hộp chữ thường có fixedHeight: hộp không cố định chiều cao sẽ tự
// cao lên theo nội dung nên không bao giờ tràn. Đo bằng một div ẩn ngoài
// màn hình, cùng width/height, cùng padding (inset), font và line-height
// với phần tử thật, rồi so scrollHeight với clientHeight.

const measureTextOverflow = (el: PPTTextElement): number => {
  if (!el.content.trim() || el.vertical) return 0
  const inset = el.inset ?? [10, 10, 10, 10]

  const div = document.createElement('div')
  div.innerHTML = el.content
  div.style.position = 'fixed'
  div.style.left = '-10000px'
  div.style.top = '0'
  div.style.visibility = 'hidden'
  div.style.pointerEvents = 'none'
  div.style.boxSizing = 'border-box'
  div.style.overflow = 'hidden'
  div.style.width = `${el.width}px`
  div.style.height = `${el.height}px`
  div.style.padding = `${inset[0]}px ${inset[1]}px ${inset[2]}px ${inset[3]}px`
  div.style.fontFamily = el.defaultFontName || 'inherit'
  div.style.lineHeight = `${el.lineHeight ?? 1.5}`
  div.style.wordSpacing = `${el.wordSpace ?? 0}px`
  div.style.color = el.defaultColor

  document.body.appendChild(div)
  try {
    const overflow = div.scrollHeight - div.clientHeight
    return overflow > OVERFLOW_TOLERANCE_PX ? overflow : 0
  }
  finally {
    div.remove()
  }
}

// --- 2. Chữ khó đọc trên nền -------------------------------------------------
// Chỉ kiểm slide nền solid. Màu chữ hiệu dụng: mọi màu inline trong
// content (kể cả chữ có nhiều màu khác nhau) + defaultColor cho phần chữ
// không mang màu inline. Lấy tỉ lệ tương phản THẤP NHẤT để báo. Nếu phần
// tử có fill riêng thì nền so sánh là fill đó, không phải nền slide.

const collectTextColors = (el: PPTTextElement): string[] => {
  const colors = new Set<string>()
  let hasUncoloredText = false

  const doc = new DOMParser().parseFromString(`<div>${el.content}</div>`, 'text/html')
  const root = doc.body.firstElementChild
  if (!root) return el.defaultColor ? [el.defaultColor] : []

  const walk = (node: Node, inheritedColor: string | null) => {
    if (node.nodeType === Node.TEXT_NODE) {
      if (node.textContent && node.textContent.trim()) {
        if (inheritedColor) colors.add(inheritedColor)
        else hasUncoloredText = true
      }
      return
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return
    const ownColor = (node as HTMLElement).style?.color || null
    node.childNodes.forEach(child => walk(child, ownColor ?? inheritedColor))
  }
  walk(root, null)

  if (hasUncoloredText && el.defaultColor) colors.add(el.defaultColor)
  return [...colors]
}

const getSlideBackgroundColor = (slide: Slide, themeBackgroundColor?: string): string | null => {
  const bg = slide.background
  if (!bg) return themeBackgroundColor ?? null
  if (bg.type === 'solid') return bg.color ?? themeBackgroundColor ?? null
  // Nền ảnh / gradient: không đo được màu nền hiệu dụng -> bỏ qua
  return null
}

// --- 3. Slide thiếu tiêu đề (heuristic) --------------------------------------
// Xem hằng TITLE_MIN_FONT_SIZE / SLIDE_HEIGHT ở đầu file.

const slideHasTitle = (slide: Slide): boolean => {
  for (const el of slide.elements) {
    if (el.type !== 'text') continue
    if (!stripHtml(el.content).trim()) continue
    if (el.textType === 'title') return true
    if (getMaxFontSize(el.content) >= TITLE_MIN_FONT_SIZE && el.top < SLIDE_HEIGHT / 2) return true
  }
  return false
}

// --- 4. Ảnh độ phân giải thấp -------------------------------------------------
// Chỉ đo kích thước thật (naturalWidth/Height), không đọc pixel nên không
// vướng CORS. Ảnh có clip thì so kích thước của PHẦN ĐƯỢC CẮT RA với kích
// thước hiển thị (vì phần cắt mới là phần bị kéo giãn lên khung).

interface NaturalSize { width: number; height: number }

const loadImageSize = (src: string): Promise<NaturalSize | null> => {
  return new Promise(resolve => {
    const img = new Image()
    const timer = window.setTimeout(() => {
      img.src = ''
      resolve(null)
    }, IMAGE_LOAD_TIMEOUT_MS)
    img.onload = () => {
      window.clearTimeout(timer)
      resolve({ width: img.naturalWidth, height: img.naturalHeight })
    }
    img.onerror = () => {
      window.clearTimeout(timer)
      resolve(null)
    }
    img.src = src
  })
}

const checkLowResImage = async (
  el: PPTImageElement, slideIndex: number, slideNo: number, issues: QAIssue[],
) => {
  if (!el.src || /\.svg($|[?#])/i.test(el.src)) return
  const size = await loadImageSize(el.src)
  if (!size || size.width <= 0 || size.height <= 0) return

  let realWidth = size.width
  let realHeight = size.height
  if (el.clip) {
    const [[x1, y1], [x2, y2]] = el.clip.range
    realWidth = size.width * Math.max(0, x2 - x1) / 100
    realHeight = size.height * Math.max(0, y2 - y1) / 100
  }

  if (realWidth < el.width * LOW_RES_RATIO || realHeight < el.height * LOW_RES_RATIO) {
    issues.push({
      slideIndex,
      slideNo,
      type: 'lowResImage',
      message: `Ảnh gốc ${size.width}×${size.height}px, hiển thị ${Math.round(el.width)}×${Math.round(el.height)}px — phóng to có thể bị mờ`,
      elementId: el.id,
    })
  }
}

// --- Hàm quét chính -----------------------------------------------------------

export const runDesignQA = async (
  slides: Slide[],
  options: RunDesignQAOptions = {},
): Promise<QAIssue[]> => {
  const issues: QAIssue[] = []
  const imageChecks: Promise<void>[] = []

  slides.forEach((slide, slideIndex) => {
    const slideNo = slideIndex + 1
    const bgColor = getSlideBackgroundColor(slide, options.themeBackgroundColor)

    // Slide thiếu tiêu đề
    if (!slideHasTitle(slide)) {
      issues.push({
        slideIndex,
        slideNo,
        type: 'noTitle',
        message: 'Không có hộp chữ loại tiêu đề, cũng không có chữ ≥ 28px ở nửa trên slide',
      })
    }

    for (const el of slide.elements) {
      if (el.type === 'text') {
        const textEl = el as PPTTextElement
        if (!stripHtml(textEl.content).trim()) continue

        // Chữ tràn khung (chỉ hộp cố định chiều cao)
        if (textEl.fixedHeight) {
          const overflowPx = measureTextOverflow(textEl)
          if (overflowPx > 0) {
            issues.push({
              slideIndex,
              slideNo,
              type: 'overflow',
              message: `Chữ tràn khỏi khung khoảng ${Math.round(overflowPx)}px`,
              elementId: textEl.id,
            })
          }
        }

        // Chữ quá nhỏ — bỏ qua header/footer/số trang/chú thích (phần
        // chrome của slide thường in nhỏ là bình thường)
        if (!['header', 'footer', 'partNumber', 'itemNumber', 'notes'].includes(textEl.textType || '')) {
          const maxFontSize = getMaxFontSize(textEl.content)
          if (maxFontSize < MIN_FONT_SIZE) {
            issues.push({
              slideIndex,
              slideNo,
              type: 'smallText',
              message: `Cỡ chữ lớn nhất chỉ ${maxFontSize}px (nên ≥ ${MIN_FONT_SIZE}px)`,
              elementId: textEl.id,
            })
          }
        }

        // Chữ khó đọc trên nền (chỉ nền solid; nền ảnh/gradient bỏ qua)
        const bg = textEl.fill || bgColor
        if (bg) {
          const colors = collectTextColors(textEl)
          let minRatio = Infinity
          for (const color of colors) {
            const ratio = tinycolor.readability(color, bg)
            if (Number.isFinite(ratio) && ratio < minRatio) minRatio = ratio
          }
          if (minRatio < CONTRAST_MIN) {
            issues.push({
              slideIndex,
              slideNo,
              type: 'contrast',
              message: `Tương phản chữ/nền chỉ ${minRatio.toFixed(1)}:1 (nên ≥ ${CONTRAST_MIN}:1)`,
              elementId: textEl.id,
            })
          }
        }
      }
      else if (el.type === 'image') {
        imageChecks.push(checkLowResImage(el as PPTImageElement, slideIndex, slideNo, issues))
      }
      // Các loại khác (bảng, biểu đồ, LaTeX, hình, đường, video, audio):
      // không kiểm tra trong đợt này.
    }
  })

  await Promise.all(imageChecks)

  // Sắp xếp lại theo slide để dialog nhóm hiển thị đúng thứ tự
  issues.sort((a, b) => a.slideIndex - b.slideIndex)
  return issues
}
