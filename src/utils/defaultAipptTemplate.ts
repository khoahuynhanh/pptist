import { nanoid } from 'nanoid'
import type { PPTElement, PPTShapeElement, PPTTextElement, Slide, SlideTheme, TextType } from '@/types/slides'

// Mẫu mặc định tối giản cho AIPPT, tạo bằng code (không còn file JSON mẫu).
// Dùng khi tạo PPT bằng AI mà người dùng không chọn mẫu có sẵn:
// đủ 5 loại slide mà useAIPPT() cần (cover / contents / transition / content / end),
// mỗi loại có nhiều biến thể theo số mục để getUseableTemplates() chọn đúng cỡ,
// tránh crash ở transitionTemplate / getUseableTemplates khi mảng mẫu rỗng.
// Nền trắng; màu nhấn + màu chữ lấy từ theme hiện tại của bài (truyền vào),
// không tự bịa theme mới.

const SLIDE_WIDTH = 1000
const SLIDE_HEIGHT = 562.5

const RECT_PATH = 'M 0 0 L 200 0 L 200 200 L 0 200 Z'

const WHITE_BG = { type: 'solid', color: '#fff' } as const

function textElement(
  opts: {
    left: number
    top: number
    width: number
    height: number
    html: string
    textType?: TextType
    lineHeight?: number
    fontColor: string
    fontName: string
  },
): PPTTextElement {
  return {
    type: 'text',
    id: nanoid(10),
    left: opts.left,
    top: opts.top,
    width: opts.width,
    height: opts.height,
    content: opts.html,
    rotate: 0,
    defaultFontName: opts.fontName,
    defaultColor: opts.fontColor,
    vertical: false,
    lineHeight: opts.lineHeight ?? 1.2,
    inset: [10, 10, 10, 10],
    ...(opts.textType ? { textType: opts.textType } : {}),
  }
}

function pHtml(text: string, fontSize: number, opts: { bold?: boolean; center?: boolean; color?: string } = {}): string {
  const inner = opts.color
    ? `<span style="font-size: ${fontSize}px;"><span style="color: ${opts.color};">${text}</span></span>`
    : `<span style="font-size: ${fontSize}px;">${text}</span>`
  const wrapped = opts.bold ? `<strong>${inner}</strong>` : inner
  const align = opts.center ? 'text-align: center;' : ''
  return `<p style="${align}">${wrapped}</p>`
}

function accentBar(left: number, top: number, width: number, height: number, accent: string, id?: string): PPTShapeElement {
  return {
    type: 'shape',
    id: id || nanoid(10),
    left,
    top,
    width,
    height,
    viewBox: [200, 200],
    path: RECT_PATH,
    fill: accent,
    fixedRatio: false,
    rotate: 0,
    lock: true,
  }
}

// Ô số thứ tự (hình vuông màu nhấn, chữ trắng) — dùng chung groupId với ô text
// 'item' cùng hàng để useAIPPT() lọc bỏ cả cặp khi mục lục thừa hàng.
function numberShape(
  left: number,
  top: number,
  size: number,
  num: string,
  fontSize: number,
  accent: string,
  fontName: string,
  groupId: string,
): PPTShapeElement {
  return {
    type: 'shape',
    id: nanoid(10),
    left,
    top,
    width: size,
    height: size,
    viewBox: [200, 200],
    path: RECT_PATH,
    fill: accent,
    fixedRatio: true,
    rotate: 0,
    groupId,
    text: {
      content: `<p style="text-align: center;"><strong><span style="font-size: ${fontSize}px;"><span style="color: #ffffff;">${num}</span></span></strong></p>`,
      defaultFontName: fontName,
      defaultColor: '#000',
      align: 'middle',
      type: 'itemNumber',
    },
  }
}

function coverSlide(accent: string, fontColor: string, fontName: string): Slide {
  return {
    id: nanoid(10),
    type: 'cover',
    background: { ...WHITE_BG },
    elements: [
      accentBar(0, 0, SLIDE_WIDTH, 8, accent),
      textElement({
        left: 90, top: 180, width: 820, height: 100,
        html: pHtml('Tiêu đề trang bìa', 44, { bold: true, center: true }),
        textType: 'title', lineHeight: 1.2, fontColor, fontName,
      }),
      accentBar(450, 292, 100, 4, accent),
      textElement({
        left: 90, top: 312, width: 820, height: 70,
        html: pHtml('Nội dung trang bìa', 18, { center: true }),
        textType: 'content', lineHeight: 1.5, fontColor, fontName,
      }),
    ],
  }
}

function contentsSlide(itemCount: number, accent: string, fontColor: string, fontName: string): Slide {
  const elements: PPTElement[] = [
    textElement({
      left: 60, top: 36, width: 400, height: 64,
      html: pHtml('Mục lục', 34, { bold: true }),
      lineHeight: 1, fontColor, fontName,
    }),
    accentBar(60, 116, 120, 6, accent),
  ]

  // Bố cục 1 cột; số hàng càng nhiều thì hàng càng thấp để vừa 562.5px.
  const rowHeight = itemCount <= 4 ? 78 : itemCount <= 6 ? 62 : 42
  const numSize = itemCount <= 4 ? 48 : itemCount <= 6 ? 42 : 36
  const itemFont = itemCount <= 4 ? 22 : itemCount <= 6 ? 20 : 18
  const top0 = itemCount <= 6 ? 150 : 146
  for (let i = 0; i < itemCount; i++) {
    const top = top0 + i * rowHeight
    const groupId = nanoid(10)
    const num = String(i + 1).padStart(2, '0')
    elements.push(numberShape(60, top, numSize, num, itemCount <= 4 ? 20 : 16, accent, fontName, groupId))
    elements.push({
      ...textElement({
        left: 60 + numSize + 16, top: top - 2, width: 880 - numSize, height: rowHeight - 8,
        html: pHtml(`Mục ${i + 1}`, itemFont),
        textType: 'item', lineHeight: 1.2, fontColor, fontName,
      }),
      groupId,
    })
  }

  return {
    id: nanoid(10),
    type: 'contents',
    background: { ...WHITE_BG },
    elements,
  }
}

function transitionSlide(accent: string, fontColor: string, fontName: string): Slide {
  return {
    id: nanoid(10),
    type: 'transition',
    background: { ...WHITE_BG },
    elements: [
      accentBar(0, 0, SLIDE_WIDTH, 8, accent),
      textElement({
        left: 60, top: 70, width: 200, height: 70,
        html: pHtml('01', 44, { bold: true, color: accent }),
        textType: 'partNumber', lineHeight: 1, fontColor, fontName,
      }),
      textElement({
        left: 60, top: 160, width: 880, height: 90,
        html: pHtml('Tiêu đề phần', 40, { bold: true }),
        textType: 'title', lineHeight: 1.2, fontColor, fontName,
      }),
      accentBar(60, 262, 120, 6, accent),
      textElement({
        left: 60, top: 292, width: 880, height: 80,
        html: pHtml('Nội dung phần', 18),
        textType: 'content', lineHeight: 1.5, fontColor, fontName,
      }),
    ],
  }
}

function contentTitle(accent: string, fontColor: string, fontName: string): PPTElement[] {
  return [
    textElement({
      left: 60, top: 36, width: 880, height: 64,
      html: pHtml('Tiêu đề nội dung', 32, { bold: true }),
      textType: 'title', lineHeight: 1.2, fontColor, fontName,
    }),
    accentBar(60, 112, 120, 6, accent),
  ]
}

// Slide nội dung 1 mục duy nhất: chỉ có title + content (không có 'item').
// useAIPPT() dùng đúng mẫu này cho slide 1 mục (nhánh getUseableTemplates n=1:
// 0 item, đúng 1 title, đúng 1 content).
function contentSingleSlide(accent: string, fontColor: string, fontName: string): Slide {
  return {
    id: nanoid(10),
    type: 'content',
    background: { ...WHITE_BG },
    elements: [
      ...contentTitle(accent, fontColor, fontName),
      textElement({
        left: 60, top: 150, width: 880, height: 360,
        html: pHtml('Nội dung', 20),
        textType: 'content', lineHeight: 1.5, fontColor, fontName,
      }),
    ],
  }
}

// Slide nội dung nhiều mục: mỗi hàng = số thứ tự + tiêu đề mục (itemTitle) + nội dung (item).
// Có biến thể 2 / 3 / 4 hàng để getUseableTemplates() chọn đúng cỡ với số mục
// (các chunk sau khi tách slide của useAIPPT tối đa 4 mục).
function contentMultiSlide(pairCount: number, accent: string, fontColor: string, fontName: string): Slide {
  const elements: PPTElement[] = [...contentTitle(accent, fontColor, fontName)]
  const rowHeight = pairCount === 2 ? 190 : pairCount === 3 ? 130 : 105
  const titleFont = pairCount === 2 ? 24 : pairCount === 3 ? 22 : 20
  const itemFont = pairCount === 2 ? 18 : pairCount === 3 ? 17 : 16
  const top0 = 140
  for (let i = 0; i < pairCount; i++) {
    const top = top0 + i * rowHeight
    const num = String(i + 1).padStart(2, '0')
    elements.push(numberShape(60, top, 44, num, 18, accent, fontName, nanoid(10)))
    elements.push(textElement({
      left: 120, top: top - 2, width: 820, height: 44,
      html: pHtml(`Tiêu đề mục ${i + 1}`, titleFont, { bold: true }),
      textType: 'itemTitle', lineHeight: 1.2, fontColor, fontName,
    }))
    elements.push(textElement({
      left: 120, top: top + 46, width: 820, height: rowHeight - 56,
      html: pHtml(`Nội dung mục ${i + 1}`, itemFont),
      textType: 'item', lineHeight: 1.5, fontColor, fontName,
    }))
  }
  return {
    id: nanoid(10),
    type: 'content',
    background: { ...WHITE_BG },
    elements,
  }
}

function endSlide(accent: string, fontColor: string, fontName: string): Slide {
  return {
    id: nanoid(10),
    type: 'end',
    background: { ...WHITE_BG },
    elements: [
      accentBar(0, 0, SLIDE_WIDTH, 8, accent),
      textElement({
        left: 90, top: 200, width: 820, height: 90,
        html: pHtml('Cảm ơn đã lắng nghe', 44, { bold: true, center: true }),
        lineHeight: 1.2, fontColor, fontName,
      }),
      accentBar(450, 302, 100, 4, accent),
      textElement({
        left: 90, top: 322, width: 820, height: 60,
        html: pHtml('Cảm ơn', 18, { center: true }),
        lineHeight: 1.5, fontColor, fontName,
      }),
    ],
  }
}

/**
 * Mẫu AIPPT mặc định (tối giản, nền trắng) + theme hiện tại của bài.
 * Trả về đúng hình dạng mà AIPPTDialog.createPPT() cần: { slides, theme }.
 */
export function createDefaultAIPPTTemplate(theme: SlideTheme): { slides: Slide[]; theme: SlideTheme } {
  const accent = theme.themeColors?.[0] || '#5b9bd5'
  const fontColor = theme.fontColor || '#333'
  const fontName = theme.fontName || ''

  const slides: Slide[] = [
    coverSlide(accent, fontColor, fontName),
    contentsSlide(4, accent, fontColor, fontName),
    contentsSlide(6, accent, fontColor, fontName),
    contentsSlide(10, accent, fontColor, fontName),
    transitionSlide(accent, fontColor, fontName),
    contentSingleSlide(accent, fontColor, fontName),
    contentMultiSlide(2, accent, fontColor, fontName),
    contentMultiSlide(3, accent, fontColor, fontName),
    contentMultiSlide(4, accent, fontColor, fontName),
    endSlide(accent, fontColor, fontName),
  ]

  return { slides, theme }
}

export { SLIDE_WIDTH as DEFAULT_AIPPT_SLIDE_WIDTH, SLIDE_HEIGHT as DEFAULT_AIPPT_SLIDE_HEIGHT }
