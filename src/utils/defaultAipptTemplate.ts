import { nanoid } from 'nanoid'
import { SHAPE_PATH_FORMULAS } from '@/configs/shapes'
import type { Gradient, PPTElement, PPTImageElement, PPTShapeElement, PPTTextElement, Slide, SlideTheme, TextAlignVertical, TextType } from '@/types/slides'
import { ShapePathFormulasKeys } from '@/types/slides'

// Mẫu mặc định cho AIPPT — PHONG CÁCH HIỆN ĐẠI.
// Chữ lớn, khoảng trắng thoáng, nền tối/gradient, thẻ trắng bo góc có bóng
// đổ, ảnh bo góc. Màu lấy từ theme hiện tại của bài (accent + fontColor),
// không tự bịa theme mới.
// - cover: nền tối ink + vòng gradient + tiêu đề trắng cực lớn + ảnh bo góc.
// - contents: nền giấy sáng, hàng editorial — số khổng lồ màu accent +
//   tên chương đậm + đường kẻ mảnh (không thẻ nền/chip vuông).
// - transition: nền gradient accent → đậm, số chương trắng khổng lồ mờ,
//   tiêu đề trắng lớn, ảnh phải bo góc.
// - content: nền giấy sáng, tiêu đề lớn, các mục là THẺ TRẮNG bo góc +
//   bóng đổ mềm + vạch accent trái + số accent; 4 mục xếp lưới 2x2.
// - content 1 mục: chữ trái + khung hình phải bo góc.
// - end: nền tối ink, chữ cảm ơn trắng cực lớn ở giữa + vạch gradient.
// Ô chữ đều rộng rãi, tiêu đề cho phép xuống 2-3 dòng để không cắt chữ.
// Khung hình là element image kèm imageType để useAIPPT() điền ảnh từ pool;
// khi pool rỗng, useAIPPT() thay bằng shape trang trí (không để ảnh trống).

const SLIDE_WIDTH = 1000
const SLIDE_HEIGHT = 562.5

const RECT_PATH = 'M 0 0 L 200 0 L 200 200 L 0 200 Z'
const CIRCLE_PATH = 'M 100 0 A 100 100 0 1 1 100 200 A 100 100 0 1 1 100 0 Z'

const CARD_SHADOW = { h: 0, v: 8, blur: 20, color: 'rgba(15,23,42,0.10)' } as const

interface Palette {
  accent: string
  accentDark: string
  accentDeep: string
  accentMid: string
  accentSoft: string
  ink: string
  body: string
  muted: string
  white: string
  dark: string
  darkSoft: string
  paper: string
  hairline: string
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
  const dark = mixHex(ink, '#0f172a', 0.6)
  return {
    accent,
    accentDark: mixHex(accent, '#000000', 0.35),
    accentDeep: mixHex(accent, '#000000', 0.55),
    accentMid: mixHex(accent, '#ffffff', 0.55),
    accentSoft: mixHex(accent, '#ffffff', 0.88),
    ink,
    body: mixHex(ink, '#ffffff', 0.22),
    muted: mixHex(ink, '#ffffff', 0.5),
    white: '#ffffff',
    dark,
    darkSoft: mixHex(dark, '#ffffff', 0.68),
    paper: '#fafaf9',
    hairline: mixHex(ink, '#ffffff', 0.86),
  }
}

function linearGradient(c1: string, c2: string, rotate = 0): Gradient {
  return {
    type: 'linear',
    colors: [{ pos: 0, color: c1 }, { pos: 100, color: c2 }],
    rotate,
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

// Thẻ bo góc thật theo px (viewBox = đúng kích thước element nên bán kính
// không bị méo khi thẻ dài/ngắn). gradient ưu tiên hơn fill khi truyền vào.
function roundRectShape(
  left: number,
  top: number,
  width: number,
  height: number,
  radius: number,
  fill: string,
  opts: { lock?: boolean; opacity?: number; groupId?: string; shadow?: { h: number; v: number; blur: number; color: string }; gradient?: Gradient } = {},
): PPTShapeElement {
  const value = Math.min(0.5, radius / Math.min(width, height))
  return {
    type: 'shape',
    id: nanoid(10),
    left,
    top,
    width,
    height,
    viewBox: [width, height],
    path: SHAPE_PATH_FORMULAS[ShapePathFormulasKeys.ROUND_RECT].formula(width, height, [value]),
    fill,
    fixedRatio: false,
    rotate: 0,
    ...(opts.gradient ? { gradient: opts.gradient } : {}),
    ...(opts.lock ? { lock: true } : {}),
    ...(opts.opacity !== undefined ? { opacity: opts.opacity } : {}),
    ...(opts.shadow ? { shadow: opts.shadow } : {}),
    ...(opts.groupId ? { groupId: opts.groupId } : {}),
  }
}

// Vạch ngang gradient (trái accent → phải accent nhạt).
function gradientBar(left: number, top: number, width: number, height: number, c1: string, c2: string): PPTShapeElement {
  return {
    type: 'shape',
    id: nanoid(10),
    left,
    top,
    width,
    height,
    viewBox: [200, 200],
    path: RECT_PATH,
    fill: c1,
    gradient: linearGradient(c1, c2, 0),
    fixedRatio: false,
    rotate: 0,
    lock: true,
  }
}

// Vòng tròn trang trí (gradient, thường đặt tràn viền slide, mờ nhẹ).
function circleShape(
  left: number,
  top: number,
  size: number,
  gradient: Gradient,
  opacity: number,
): PPTShapeElement {
  return {
    type: 'shape',
    id: nanoid(10),
    left,
    top,
    width: size,
    height: size,
    viewBox: [200, 200],
    path: CIRCLE_PATH,
    fill: gradient.colors[0].color,
    gradient,
    fixedRatio: true,
    rotate: 0,
    lock: true,
    opacity,
  }
}

// Khung hình chờ điền ảnh (imageType để useAIPPT nhận diện và điền từ pool;
// khi pool rỗng sẽ thay bằng shape trang trí cùng vị trí/kích thước).
// radius bo góc ảnh (px).
function imageFrame(
  left: number,
  top: number,
  width: number,
  height: number,
  radius = 18,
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
    radius,
    imageType: 'pageFigure',
  }
}

// COVER — nền tối ink + vòng gradient góc phải + tiêu đề trắng cực lớn,
// ảnh phải bo góc lớn, có khung gradient lệch góc làm lớp nền.
function coverSlide(p: Palette, fontName: string): Slide {
  return {
    id: nanoid(10),
    type: 'cover',
    background: { type: 'solid', color: p.dark },
    elements: [
      circleShape(600, -170, 480, linearGradient(p.accent, p.accentDeep, 135), 0.5),
      roundRectShape(664, 92, 300, 410, 20, p.accent, { lock: true, gradient: linearGradient(p.accent, p.accentDeep, 90) }),
      imageFrame(648, 76, 300, 410, 20),
      textElement({
        left: 64, top: 84, width: 540, height: 26,
        html: pHtml('BÀI THUYẾT TRÌNH', 13, { bold: true, color: p.accentMid }),
        lineHeight: 1.2, fontColor: p.white, fontName, wordSpace: 4,
      }),
      textElement({
        left: 64, top: 122, width: 560, height: 210,
        html: pHtml('Tiêu đề trang bìa', 50, { bold: true, color: '#ffffff' }),
        textType: 'title', lineHeight: 1.15, fontColor: p.white, fontName,
      }),
      gradientBar(64, 350, 96, 6, p.accent, p.accentMid),
      textElement({
        left: 64, top: 374, width: 560, height: 100,
        html: pHtml('Nội dung trang bìa', 18, { color: p.darkSoft }),
        textType: 'content', lineHeight: 1.55, fontColor: p.white, fontName,
      }),
    ],
  }
}

// MỤC LỤC — nền giấy sáng, hàng editorial: số khổng lồ màu accent + tên
// chương đậm + đường kẻ mảnh. Mỗi hàng chung 1 groupId để useAIPPT() lọc
// bỏ cả hàng khi chương đó không có nội dung thật.
function contentsSlide(itemCount: number, p: Palette, fontName: string): Slide {
  const elements: PPTElement[] = [
    textElement({
      left: 64, top: 38, width: 400, height: 24,
      html: pHtml('MỤC LỤC', 13, { bold: true, color: p.accent }),
      lineHeight: 1.2, fontColor: p.ink, fontName, wordSpace: 4,
    }),
    textElement({
      left: 64, top: 62, width: 500, height: 56,
      html: pHtml('Mục lục', 38, { bold: true }),
      lineHeight: 1, fontColor: p.ink, fontName,
    }),
    gradientBar(64, 130, 96, 5, p.accent, p.accentMid),
  ]

  const cfg = itemCount <= 4
    ? { top0: 164, rowHeight: 86, numFont: 40, itemFont: 22 }
    : itemCount <= 6
      ? { top0: 158, rowHeight: 63, numFont: 30, itemFont: 20 }
      : { top0: 156, rowHeight: 38, numFont: 22, itemFont: 17 }
  for (let i = 0; i < itemCount; i++) {
    const top = cfg.top0 + i * cfg.rowHeight
    const groupId = nanoid(10)
    const num = String(i + 1).padStart(2, '0')
    elements.push(textElement({
      left: 64, top, width: 96, height: cfg.rowHeight,
      html: pHtml(num, cfg.numFont, { bold: true, color: p.accent }),
      textType: 'itemNumber', lineHeight: 1, fontColor: p.ink, fontName,
      fixedHeight: true, vAlign: 'middle', groupId,
    }))
    elements.push(textElement({
      left: 176, top, width: 760, height: cfg.rowHeight,
      html: pHtml(`Mục ${i + 1}`, cfg.itemFont, { bold: true }),
      textType: 'item', lineHeight: 1.2, fontColor: p.ink, fontName,
      fixedHeight: true, vAlign: 'middle', groupId,
    }))
    elements.push(rectShape(64, top + cfg.rowHeight - 1, 872, 1, p.hairline, { lock: true, groupId }))
  }

  return {
    id: nanoid(10),
    type: 'contents',
    background: { type: 'solid', color: p.paper },
    elements,
  }
}

// TRANSITION — nền gradient accent → đậm phủ kín, số chương trắng khổng lồ
// mờ làm nền, tiêu đề trắng lớn, ảnh phải bo góc.
function transitionSlide(p: Palette, fontName: string): Slide {
  return {
    id: nanoid(10),
    type: 'transition',
    background: { type: 'gradient', gradient: linearGradient(p.accent, p.accentDeep, 45) },
    elements: [
      textElement({
        left: 56, top: 40, width: 340, height: 150,
        html: pHtml('01', 120, { bold: true, color: 'rgba(255,255,255,0.25)' }),
        textType: 'partNumber', lineHeight: 1, fontColor: p.white, fontName,
      }),
      textElement({
        left: 64, top: 208, width: 600, height: 120,
        html: pHtml('Tiêu đề phần', 38, { bold: true, color: '#ffffff' }),
        textType: 'title', lineHeight: 1.25, fontColor: p.white, fontName,
      }),
      rectShape(64, 340, 96, 6, '#ffffff', { lock: true }),
      textElement({
        left: 64, top: 364, width: 600, height: 100,
        html: pHtml('Nội dung phần', 18, { color: 'rgba(255,255,255,0.85)' }),
        textType: 'content', lineHeight: 1.55, fontColor: p.white, fontName,
      }),
      imageFrame(700, 80, 240, 400, 20),
    ],
  }
}

function contentTitle(p: Palette, fontName: string): PPTElement[] {
  return [
    textElement({
      left: 60, top: 30, width: 880, height: 72,
      html: pHtml('Tiêu đề nội dung', 34, { bold: true }),
      textType: 'title', lineHeight: 1.2, fontColor: p.ink, fontName,
    }),
    gradientBar(60, 114, 120, 6, p.accent, p.accentMid),
  ]
}

// Slide nội dung 1 mục duy nhất: title + content (không có 'item').
// useAIPPT() dùng đúng mẫu này cho slide 1 mục (nhánh getUseableTemplates n=1:
// 0 item, đúng 1 title, đúng 1 content). Chữ nằm trái, khung hình nằm phải.
function contentSingleSlide(p: Palette, fontName: string): Slide {
  return {
    id: nanoid(10),
    type: 'content',
    background: { type: 'solid', color: p.paper },
    elements: [
      ...contentTitle(p, fontName),
      textElement({
        left: 60, top: 150, width: 540, height: 360,
        html: pHtml('Nội dung', 19),
        textType: 'content', lineHeight: 1.65, fontColor: p.body, fontName,
      }),
      roundRectShape(676, 166, 280, 360, 18, p.accent, { lock: true, gradient: linearGradient(p.accent, p.accentDeep, 90) }),
      imageFrame(660, 150, 280, 360, 18),
    ],
  }
}

// Slide nội dung nhiều mục (2-3 mục): mỗi mục là 1 THẺ TRẮNG bo góc + bóng
// đổ mềm + vạch accent trái + số accent + tiêu đề mục đậm + nội dung xám.
// Cả hàng dùng chung 1 groupId để lọc bỏ cả hàng khi mục đó không có nội
// dung thật.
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
    elements.push(roundRectShape(60, top, 880, cardH, 16, '#ffffff', { lock: true, shadow: CARD_SHADOW, groupId }))
    elements.push(roundRectShape(60, top + 18, 6, cardH - 36, 3, p.accent, { lock: true, groupId }))
    elements.push(textElement({
      left: 86, top: top + 18, width: 56, height: 30,
      html: pHtml(num, 20, { bold: true, color: p.accent }),
      textType: 'itemNumber', lineHeight: 1.2, fontColor: p.ink, fontName, groupId,
    }))
    elements.push(textElement({
      left: 150, top: top + 16, width: 772, height: 40,
      html: pHtml(`Tiêu đề mục ${i + 1}`, titleFont, { bold: true }),
      textType: 'itemTitle', lineHeight: 1.2, fontColor: p.ink, fontName, groupId,
    }))
    elements.push(textElement({
      left: 86, top: top + 60, width: 836, height: cardH - 72,
      html: pHtml(`Nội dung mục ${i + 1}`, itemFont),
      textType: 'item', lineHeight: 1.5, fontColor: p.body, fontName, groupId,
    }))
  }
  return {
    id: nanoid(10),
    type: 'content',
    background: { type: 'solid', color: p.paper },
    elements,
  }
}

// Slide nội dung 4 mục: lưới 2x2, mỗi ô là 1 thẻ trắng bo góc + bóng đổ.
// Tọa độ ô được chọn sao cho thứ tự sắp xếp theo hàng của useAIPPT()
// (sắp theo top rồi left) ra đúng thứ tự mục 1-2-3-4.
function contentGridSlide(p: Palette, fontName: string): Slide {
  const elements: PPTElement[] = [...contentTitle(p, fontName)]
  const cols = [60, 508]
  const rows = [
    { top: 146, height: 188 },
    { top: 350, height: 178 },
  ]
  const cellW = 432
  let index = 0
  for (const row of rows) {
    for (const left of cols) {
      const groupId = nanoid(10)
      const num = String(index + 1).padStart(2, '0')
      elements.push(roundRectShape(left, row.top, cellW, row.height, 16, '#ffffff', { lock: true, shadow: CARD_SHADOW, groupId }))
      elements.push(roundRectShape(left, row.top + 18, 6, row.height - 36, 3, p.accent, { lock: true, groupId }))
      elements.push(textElement({
        left: left + 26, top: row.top + 16, width: 48, height: 28,
        html: pHtml(num, 18, { bold: true, color: p.accent }),
        textType: 'itemNumber', lineHeight: 1.2, fontColor: p.ink, fontName, groupId,
      }))
      elements.push(textElement({
        left: left + 82, top: row.top + 14, width: cellW - 82 - 16, height: 40,
        html: pHtml(`Tiêu đề mục ${index + 1}`, 19, { bold: true }),
        textType: 'itemTitle', lineHeight: 1.2, fontColor: p.ink, fontName, groupId,
      }))
      elements.push(textElement({
        left: left + 26, top: row.top + 62, width: cellW - 52, height: row.height - 74,
        html: pHtml(`Nội dung mục ${index + 1}`, 15),
        textType: 'item', lineHeight: 1.5, fontColor: p.body, fontName, groupId,
      }))
      index++
    }
  }
  return {
    id: nanoid(10),
    type: 'content',
    background: { type: 'solid', color: p.paper },
    elements,
  }
}

// END — nền tối ink + vòng gradient mờ 2 góc, chữ cảm ơn trắng cực lớn
// ở giữa + vạch gradient.
function endSlide(p: Palette, fontName: string): Slide {
  return {
    id: nanoid(10),
    type: 'end',
    background: { type: 'solid', color: p.dark },
    elements: [
      circleShape(-140, -140, 320, linearGradient(p.accent, p.accentDeep, 135), 0.4),
      circleShape(820, 380, 320, linearGradient(p.accent, p.accentDeep, 135), 0.3),
      textElement({
        left: 90, top: 196, width: 820, height: 92,
        html: pHtml('Cảm ơn bạn đã lắng nghe', 44, { bold: true, center: true, color: '#ffffff' }),
        lineHeight: 1.2, fontColor: p.white, fontName,
      }),
      gradientBar(450, 308, 100, 6, p.accent, p.accentMid),
      textElement({
        left: 90, top: 330, width: 820, height: 50,
        html: pHtml('Hẹn gặp lại!', 18, { center: true, color: p.darkSoft }),
        lineHeight: 1.5, fontColor: p.white, fontName,
      }),
    ],
  }
}

/**
 * Mẫu AIPPT mặc định (phong cách hiện đại: nền tối/gradient, thẻ trắng bo
 * góc có bóng đổ, ảnh bo góc, số editorial khổng lồ) + theme hiện tại của bài.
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
