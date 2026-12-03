import { nanoid } from 'nanoid'
import type { PPTElement, PPTImageElement, PPTShapeElement, PPTTextElement, Slide, SlideTheme, TextAlignVertical, TextType } from '@/types/slides'

// Mẫu mặc định cho AIPPT — thiết kế thật sự, không còn tối giản nền trắng.
// Mỗi loại slide đều có bố cục riêng (panel màu nhấn, thẻ nền nhạt, chip số,
// khung hình) và dùng màu nhấn + màu chữ của theme hiện tại của bài.
// - cover: panel màu nhấn trái + tiêu đề trắng lớn + khung hình phải.
// - contents: thẻ hàng nền nhạt + chip số màu nhấn.
// - transition: nền phủ kín màu nhấn, số chương + tiêu đề trắng lớn.
// - content: tiêu đề + các item dạng thẻ (vạch accent, chip số, tiêu đề mục
//   đậm + nội dung); 4 mục xếp lưới 2x2 cho thoáng.
// - content 1 mục: chữ trái + khung hình phải.
// - end: nền màu nhấn, chữ cảm ơn ở giữa.
// Ô chữ đều rộng rãi, tiêu đề cho phép xuống 2-3 dòng để không cắt chữ
// (tiêu đề chương dài tiếng Việt hay bị cắt khi ép 1 dòng).
// Khung hình là element image kèm imageType để useAIPPT() điền ảnh từ pool;
// khi pool rỗng, useAIPPT() thay bằng shape trang trí (không để ảnh trống).

const SLIDE_WIDTH = 1000
const SLIDE_HEIGHT = 562.5

const RECT_PATH = 'M 0 0 L 200 0 L 200 200 L 0 200 Z'

const WHITE_BG = { type: 'solid', color: '#fff' } as const

interface Palette {
  accent: string
  accentDark: string
  accentMid: string
  accentSoft: string
  ink: string
  body: string
  muted: string
  white: string
}

function isHex(color: string | undefined): color is string {
  return !!color && /^#[0-9a-fA-F]{6}$/.test(color)
}

function hexToRgb(hex: string): [number, number, number] {
  return [
    parseInt(hex.slice(1, 3), 16),
    parseInt(hex.slice(3, 5), 16),
    parseInt(hex.slice(5, 7), 16),
  ]
}

function mixHex(a: string, b: string, t: number): string {
  const ca = hexToRgb(a)
  const cb = hexToRgb(b)
  const toHex = (v: number) => Math.round(v).toString(16).padStart(2, '0')
  return '#' + ca.map((v, i) => toHex(v + (cb[i] - v) * t)).join('')
}

function buildPalette(theme: SlideTheme): Palette {
  const accent = isHex(theme.themeColors?.[0]) ? theme.themeColors[0] : '#5b9bd5'
  const ink = isHex(theme.fontColor) ? theme.fontColor : '#333333'
  return {
    accent,
    accentDark: mixHex(accent, '#000000', 0.3),
    accentMid: mixHex(accent, '#ffffff', 0.6),
    accentSoft: mixHex(accent, '#ffffff', 0.86),
    ink,
    body: mixHex(ink, '#ffffff', 0.22),
    muted: mixHex(ink, '#ffffff', 0.5),
    white: '#ffffff',
  }
}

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
    fill?: string
    fixedHeight?: boolean
    vAlign?: TextAlignVertical
    wordSpace?: number
    groupId?: string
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
    ...(opts.fill ? { fill: opts.fill } : {}),
    ...(opts.fixedHeight ? { fixedHeight: true } : {}),
    ...(opts.vAlign ? { vAlign: opts.vAlign } : {}),
    ...(opts.wordSpace ? { wordSpace: opts.wordSpace } : {}),
    ...(opts.groupId ? { groupId: opts.groupId } : {}),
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

function rectShape(
  left: number,
  top: number,
  width: number,
  height: number,
  fill: string,
  opts: { lock?: boolean; opacity?: number; groupId?: string } = {},
): PPTShapeElement {
  return {
    type: 'shape',
    id: nanoid(10),
    left,
    top,
    width,
    height,
    viewBox: [200, 200],
    path: RECT_PATH,
    fill,
    fixedRatio: false,
    rotate: 0,
    ...(opts.lock ? { lock: true } : {}),
    ...(opts.opacity !== undefined ? { opacity: opts.opacity } : {}),
    ...(opts.groupId ? { groupId: opts.groupId } : {}),
  }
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

// Ô số thứ tự (hình vuông màu nhấn, chữ trắng) — dùng chung groupId với các
// element cùng hàng để useAIPPT() lọc bỏ cả hàng khi mục đó không có nội dung.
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

// Khung hình chờ điền ảnh (imageType để useAIPPT nhận diện và điền từ pool;
// khi pool rỗng sẽ thay bằng shape trang trí cùng vị trí/kích thước).
function imageFrame(
  left: number,
  top: number,
  width: number,
  height: number,
): PPTImageElement {
  return {
    type: 'image',
    id: nanoid(10),
    left,
    top,
    width,
    height,
    rotate: 0,
    fixedRatio: false,
    src: '',
    imageType: 'pageFigure',
  }
}

function coverSlide(p: Palette, fontName: string): Slide {
  return {
    id: nanoid(10),
    type: 'cover',
    background: { ...WHITE_BG },
    elements: [
      rectShape(0, 0, 600, SLIDE_HEIGHT, p.accent, { lock: true }),
      rectShape(600, 0, 6, SLIDE_HEIGHT, p.accentMid, { lock: true }),
      textElement({
        left: 56, top: 92, width: 488, height: 28,
        html: pHtml('BÀI THUYẾT TRÌNH', 14, { bold: true, color: mixHex(p.accent, '#ffffff', 0.85) }),
        lineHeight: 1.2, fontColor: p.white, fontName, wordSpace: 3,
      }),
      textElement({
        left: 56, top: 128, width: 488, height: 180,
        html: pHtml('Tiêu đề trang bìa', 42, { bold: true, color: '#ffffff' }),
        textType: 'title', lineHeight: 1.25, fontColor: p.white, fontName,
      }),
      rectShape(56, 326, 90, 5, '#ffffff', { lock: true }),
      textElement({
        left: 56, top: 348, width: 488, height: 96,
        html: pHtml('Nội dung trang bìa', 17, { color: mixHex(p.accent, '#ffffff', 0.85) }),
        textType: 'content', lineHeight: 1.55, fontColor: p.white, fontName,
      }),
      rectShape(656, 112, 320, 370, p.accentSoft, { lock: true }),
      imageFrame(640, 96, 320, 370),
    ],
  }
}

function contentsSlide(itemCount: number, p: Palette, fontName: string): Slide {
  const elements: PPTElement[] = [
    textElement({
      left: 60, top: 34, width: 420, height: 60,
      html: pHtml('Mục lục', 34, { bold: true }),
      lineHeight: 1, fontColor: p.ink, fontName,
    }),
    accentBar(60, 106, 120, 6, p.accent),
  ]

  // Bố cục 1 cột, mỗi hàng là 1 thẻ nền nhạt + chip số + tiêu đề chương.
  // Số hàng càng nhiều thì hàng càng thấp để vừa 562.5px.
  const rowHeight = itemCount <= 4 ? 84 : itemCount <= 6 ? 66 : 46
  const chipSize = itemCount <= 4 ? 48 : itemCount <= 6 ? 42 : 34
  const itemFont = itemCount <= 4 ? 22 : itemCount <= 6 ? 20 : 18
  const top0 = 140
  for (let i = 0; i < itemCount; i++) {
    const top = top0 + i * rowHeight
    const groupId = nanoid(10)
    const num = String(i + 1).padStart(2, '0')
    const cardH = rowHeight - 10
    elements.push(rectShape(60, top, 880, cardH, p.accentSoft, { lock: true, groupId }))
    elements.push(numberShape(74, top + (cardH - chipSize) / 2, chipSize, num, itemCount <= 4 ? 20 : 16, p.accent, fontName, groupId))
    const textX = 74 + chipSize + 16
    elements.push(textElement({
      left: textX, top, width: 926 - textX, height: cardH,
      html: pHtml(`Mục ${i + 1}`, itemFont),
      textType: 'item', lineHeight: 1.2, fontColor: p.ink, fontName,
      fixedHeight: true, vAlign: 'middle', groupId,
    }))
  }

  return {
    id: nanoid(10),
    type: 'contents',
    background: { ...WHITE_BG },
    elements,
  }
}

function transitionSlide(p: Palette, fontName: string): Slide {
  const softWhite = mixHex(p.accent, '#ffffff', 0.85)
  return {
    id: nanoid(10),
    type: 'transition',
    background: { type: 'solid', color: p.accent },
    elements: [
      rectShape(660, 0, 340, SLIDE_HEIGHT, '#ffffff', { lock: true, opacity: 0.12 }),
      rectShape(648, 0, 6, SLIDE_HEIGHT, '#ffffff', { lock: true, opacity: 0.3 }),
      textElement({
        left: 64, top: 78, width: 240, height: 84,
        html: pHtml('01', 56, { bold: true, color: '#ffffff' }),
        textType: 'partNumber', lineHeight: 1, fontColor: p.white, fontName,
      }),
      textElement({
        left: 64, top: 176, width: 600, height: 116,
        html: pHtml('Tiêu đề phần', 38, { bold: true, color: '#ffffff' }),
        textType: 'title', lineHeight: 1.25, fontColor: p.white, fontName,
      }),
      rectShape(64, 306, 110, 6, '#ffffff', { lock: true }),
      textElement({
        left: 64, top: 330, width: 600, height: 96,
        html: pHtml('Nội dung phần', 18, { color: softWhite }),
        textType: 'content', lineHeight: 1.55, fontColor: p.white, fontName,
      }),
      // Khung hình bên phải (trên dải trắng mờ): có ảnh trong pool thì
      // điền ảnh, không có thì useAIPPT thay bằng panel trắng.
      imageFrame(700, 80, 240, 400),
    ],
  }
}

function contentTitle(p: Palette, fontName: string): PPTElement[] {
  return [
    textElement({
      left: 60, top: 28, width: 880, height: 76,
      html: pHtml('Tiêu đề nội dung', 30, { bold: true }),
      textType: 'title', lineHeight: 1.2, fontColor: p.ink, fontName,
    }),
    accentBar(60, 116, 120, 6, p.accent),
  ]
}

// Slide nội dung 1 mục duy nhất: title + content (không có 'item').
// useAIPPT() dùng đúng mẫu này cho slide 1 mục (nhánh getUseableTemplates n=1:
// 0 item, đúng 1 title, đúng 1 content). Chữ nằm trái, khung hình nằm phải.
function contentSingleSlide(p: Palette, fontName: string): Slide {
  return {
    id: nanoid(10),
    type: 'content',
    background: { ...WHITE_BG },
    elements: [
      ...contentTitle(p, fontName),
      textElement({
        left: 60, top: 148, width: 560, height: 360,
        html: pHtml('Nội dung', 19),
        textType: 'content', lineHeight: 1.6, fontColor: p.body, fontName,
      }),
      rectShape(676, 164, 280, 360, p.accentSoft, { lock: true }),
      imageFrame(660, 148, 280, 360),
    ],
  }
}

// Slide nội dung nhiều mục (2-3 mục): mỗi hàng là 1 thẻ nền nhạt gồm chip số
// + tiêu đề mục đậm + nội dung. Cả hàng dùng chung 1 groupId để lọc bỏ cả
// hàng khi mục đó không có nội dung thật.
function contentMultiSlide(pairCount: number, p: Palette, fontName: string): Slide {
  const elements: PPTElement[] = [...contentTitle(p, fontName)]
  const rowHeight = pairCount === 2 ? 192 : 130
  const titleFont = pairCount === 2 ? 23 : 21
  const itemFont = pairCount === 2 ? 17 : 16
  const top0 = 146
  for (let i = 0; i < pairCount; i++) {
    const top = top0 + i * rowHeight
    const groupId = nanoid(10)
    const num = String(i + 1).padStart(2, '0')
    const cardH = rowHeight - 12
    elements.push(rectShape(60, top, 880, cardH, p.accentSoft, { lock: true, groupId }))
    elements.push(numberShape(76, top + 16, 44, num, 18, p.accent, fontName, groupId))
    elements.push(textElement({
      left: 136, top: top + 12, width: 784, height: 40,
      html: pHtml(`Tiêu đề mục ${i + 1}`, titleFont, { bold: true }),
      textType: 'itemTitle', lineHeight: 1.2, fontColor: p.ink, fontName, groupId,
    }))
    elements.push(textElement({
      left: 136, top: top + 56, width: 784, height: cardH - 56 - 12,
      html: pHtml(`Nội dung mục ${i + 1}`, itemFont),
      textType: 'item', lineHeight: 1.5, fontColor: p.body, fontName, groupId,
    }))
  }
  return {
    id: nanoid(10),
    type: 'content',
    background: { ...WHITE_BG },
    elements,
  }
}

// Slide nội dung 4 mục: lưới 2x2 cho thoáng (mỗi ô là 1 thẻ nền nhạt).
// Tọa độ ô được chọn sao cho thứ tự sắp xếp theo hàng của useAIPPT()
// (sắp theo top rồi left) ra đúng thứ tự mục 1-2-3-4.
function contentGridSlide(p: Palette, fontName: string): Slide {
  const elements: PPTElement[] = [...contentTitle(p, fontName)]
  const cols = [60, 508]
  const rows = [
    { top: 146, height: 190 },
    { top: 372, height: 176 },
  ]
  const cellW = 432
  let index = 0
  for (const row of rows) {
    for (const left of cols) {
      const groupId = nanoid(10)
      const num = String(index + 1).padStart(2, '0')
      elements.push(rectShape(left, row.top, cellW, row.height, p.accentSoft, { lock: true, groupId }))
      elements.push(numberShape(left + 16, row.top + 16, 40, num, 17, p.accent, fontName, groupId))
      elements.push(textElement({
        left: left + 70, top: row.top + 14, width: cellW - 70 - 16, height: 44,
        html: pHtml(`Tiêu đề mục ${index + 1}`, 20, { bold: true }),
        textType: 'itemTitle', lineHeight: 1.2, fontColor: p.ink, fontName, groupId,
      }))
      elements.push(textElement({
        left: left + 16, top: row.top + 66, width: cellW - 32, height: row.height - 66 - 14,
        html: pHtml(`Nội dung mục ${index + 1}`, 15),
        textType: 'item', lineHeight: 1.5, fontColor: p.body, fontName, groupId,
      }))
      index++
    }
  }
  return {
    id: nanoid(10),
    type: 'content',
    background: { ...WHITE_BG },
    elements,
  }
}

function endSlide(p: Palette, fontName: string): Slide {
  return {
    id: nanoid(10),
    type: 'end',
    background: { type: 'solid', color: p.accent },
    elements: [
      rectShape(660, 0, 340, SLIDE_HEIGHT, '#ffffff', { lock: true, opacity: 0.12 }),
      rectShape(648, 0, 6, SLIDE_HEIGHT, '#ffffff', { lock: true, opacity: 0.3 }),
      textElement({
        left: 90, top: 200, width: 820, height: 96,
        html: pHtml('Cảm ơn bạn đã lắng nghe', 40, { bold: true, center: true, color: '#ffffff' }),
        lineHeight: 1.2, fontColor: p.white, fontName,
      }),
      rectShape(450, 312, 100, 5, '#ffffff', { lock: true }),
      textElement({
        left: 90, top: 332, width: 820, height: 50,
        html: pHtml('Hẹn gặp lại!', 18, { center: true, color: mixHex(p.accent, '#ffffff', 0.85) }),
        lineHeight: 1.5, fontColor: p.white, fontName,
      }),
    ],
  }
}

/**
 * Mẫu AIPPT mặc định (thiết kế có panel màu, thẻ, chip số, khung hình)
 * + theme hiện tại của bài.
 * Trả về đúng hình dạng mà AIPPTDialog.createPPT() cần: { slides, theme }.
 */
export function createDefaultAIPPTTemplate(theme: SlideTheme): { slides: Slide[]; theme: SlideTheme } {
  const p = buildPalette(theme)
  const fontName = theme.fontName || ''

  const slides: Slide[] = [
    coverSlide(p, fontName),
    contentsSlide(4, p, fontName),
    contentsSlide(6, p, fontName),
    contentsSlide(10, p, fontName),
    transitionSlide(p, fontName),
    contentSingleSlide(p, fontName),
    contentMultiSlide(2, p, fontName),
    contentMultiSlide(3, p, fontName),
    contentGridSlide(p, fontName),
    endSlide(p, fontName),
  ]

  return { slides, theme }
}

export { SLIDE_WIDTH as DEFAULT_AIPPT_SLIDE_WIDTH, SLIDE_HEIGHT as DEFAULT_AIPPT_SLIDE_HEIGHT }
