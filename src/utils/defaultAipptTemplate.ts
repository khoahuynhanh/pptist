import { nanoid } from 'nanoid'
import type { PPTElement, PPTImageElement, PPTShapeElement, PPTTextElement, Slide, SlideTheme, TextAlignVertical, TextType } from '@/types/slides'

// Mẫu mặc định cho AIPPT — theo đúng file mẫu người dùng gửi
// ("White Blue and Yellow Geometric Modern Minimalist Presentation"):
// nền xám nhạt #F2F2F2, xanh navy #001E6C, vàng #FAD02C; cung tròn đồng tâm
// ở 2 góc đối diện, lưới chấm bi, motif ô vuông + chấm bi ở giữa dưới;
// tiêu đề Montserrat Bold VIẾT HOA, nội dung Inter, chữ navy.
// - cover: tiêu đề trắng... không — tiêu đề navy cực lớn ở giữa + cung tròn
//   2 góc + chấm bi + motif, không ảnh (đúng file mẫu).
// - contents: "MỤC LỤC" + mỗi chương 1 hàng: vòng tròn vàng + số navy +
//   tên chương đậm.
// - transition: vòng tròn vàng lớn + số chương navy + tiêu đề viết hoa.
// - content: tiêu đề viết hoa ở giữa; 2-3 mục xếp cột như slide "COST
//   PROJECTIONS" trong file mẫu (vòng tròn vàng + tiêu đề mục + nội dung);
//   4 mục xếp lưới 2x2; 1 mục: chữ trái + ảnh phải (như các slide có hình
//   trong file mẫu).
// - end: "CẢM ƠN BẠN ĐÃ LẮNG NGHE" ở giữa.
// Ô chữ đều rộng rãi, tiêu đề cho phép xuống 2-3 dòng để không cắt chữ.
// Khung hình là element image kèm imageType để useAIPPT() điền ảnh từ pool;
// khi pool rỗng, useAIPPT() thay bằng shape trang trí (không để ảnh trống).

const SLIDE_WIDTH = 1000
const SLIDE_HEIGHT = 562.5

const RECT_PATH = 'M 0 0 L 200 0 L 200 200 L 0 200 Z'
const CIRCLE_PATH = 'M 100 0 A 50 50 0 1 1 100 200 A 50 50 0 1 1 100 0 Z'

// Bảng màu CỐ ĐỊNH theo file mẫu (không lấy theo theme của bài).
const NAVY = '#001E6C'
const YELLOW = '#FAD02C'
const PAPER = '#F2F2F2'
const WHITE = '#ffffff'

// Font theo file mẫu: tiêu đề Poppins Bold ~ Montserrat Bold (có sẵn trong
// app), nội dung HK Grotesk ~ Inter (có sẵn trong app).
const TITLE_FONT = 'Montserrat'
const BODY_FONT = 'Inter'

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

// Hình tròn (đường kính = size), dùng cho cung tròn ở góc và vòng tròn vàng.
function circleShape(left: number, top: number, size: number, fill: string): PPTShapeElement {
  return {
    type: 'shape',
    id: nanoid(10),
    left,
    top,
    width: size,
    height: size,
    viewBox: [200, 200],
    path: CIRCLE_PATH,
    fill,
    fixedRatio: true,
    rotate: 0,
    lock: true,
  }
}

// Lưới chấm bi trong 1 shape duy nhất (đường path gồm nhiều hình tròn nhỏ).
function dotsShape(left: number, top: number, cols: number, rows: number, gap: number, r: number, color: string): PPTShapeElement {
  let d = ''
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const cx = x * gap + r
      const cy = y * gap + r
      d += `M ${cx - r} ${cy} a ${r} ${r} 0 1 0 ${r * 2} 0 a ${r} ${r} 0 1 0 ${-r * 2} 0 Z `
    }
  }
  const w = cols * gap
  const h = rows * gap
  return {
    type: 'shape',
    id: nanoid(10),
    left,
    top,
    width: w,
    height: h,
    viewBox: [w, h],
    path: d.trim(),
    fill: color,
    fixedRatio: false,
    rotate: 0,
    lock: true,
  }
}

// Cung tròn đồng tâm ở 2 góc đối diện (đúng file mẫu):
// góc phải-trên: vàng ngoài + navy trong; góc trái-dưới: navy ngoài + vàng trong.
function cornerArcs(): PPTElement[] {
  return [
    circleShape(1000 - 230, -230, 460, YELLOW),
    circleShape(1000 - 150, -150, 300, NAVY),
    circleShape(-230, 562.5 - 230, 460, NAVY),
    circleShape(-150, 562.5 - 150, 300, YELLOW),
  ]
}

// Motif cuối slide trong file mẫu: ô vuông navy có lõi trắng + lưới chấm
// vàng bên phải, đặt giữa dưới.
function motif(top: number): PPTElement[] {
  const square = 30
  const gap = 10
  const dotsW = 4 * 12
  const totalW = square + gap + dotsW
  const left = (SLIDE_WIDTH - totalW) / 2
  return [
    rectShape(left, top, square, square, NAVY, { lock: true }),
    rectShape(left + 9, top + 9, 12, 12, WHITE, { lock: true }),
    dotsShape(left + square + gap, top + 3, 4, 3, 12, 2.5, YELLOW),
  ]
}

// Khung hình chờ điền ảnh (imageType để useAIPPT nhận diện và điền từ pool;
// khi pool rỗng sẽ thay bằng shape trang trí cùng vị trí/kích thước).
// Ảnh trong file mẫu là hình chữ nhật không bo góc.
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
    radius: 0,
    imageType: 'pageFigure',
  }
}

// COVER — nền giấy + cung tròn 2 góc + chấm bi + tiêu đề navy viết hoa cực
// lớn ở giữa + phụ đề + motif. Không ảnh (đúng file mẫu).
function coverSlide(): Slide {
  return {
    id: nanoid(10),
    type: 'cover',
    background: { type: 'solid', color: PAPER },
    elements: [
      ...cornerArcs(),
      dotsShape(14, 14, 5, 4, 13, 3.5, NAVY),
      dotsShape(922, 498, 5, 4, 13, 3.5, YELLOW),
      textElement({
        left: 100, top: 168, width: 800, height: 200,
        html: pHtml('Tiêu đề trang bìa'.toUpperCase(), 56, { bold: true, center: true }),
        textType: 'title', lineHeight: 1.15, fontColor: NAVY, fontName: TITLE_FONT,
      }),
      textElement({
        left: 150, top: 384, width: 700, height: 60,
        html: pHtml('Nội dung trang bìa', 20, { center: true }),
        textType: 'content', lineHeight: 1.5, fontColor: NAVY, fontName: BODY_FONT,
      }),
      ...motif(478),
    ],
  }
}

// MỤC LỤC — nền giấy + cung tròn + chấm bi + motif; mỗi chương 1 hàng:
// vòng tròn vàng + số navy + tên chương đậm. Mỗi hàng chung 1 groupId để
// useAIPPT() lọc bỏ cả hàng khi chương đó không có nội dung thật.
function contentsSlide(itemCount: number): Slide {
  const elements: PPTElement[] = [
    ...cornerArcs(),
    dotsShape(14, 14, 5, 4, 13, 3.5, NAVY),
    dotsShape(922, 498, 5, 4, 13, 3.5, YELLOW),
    textElement({
      left: 100, top: 66, width: 800, height: 50,
      html: pHtml('MỤC LỤC', 34, { bold: true, center: true }),
      lineHeight: 1.2, fontColor: NAVY, fontName: TITLE_FONT,
    }),
    ...motif(508),
  ]

  const cfg = itemCount <= 4
    ? { top0: 168, rowHeight: 76, circle: 56, numFont: 22, itemFont: 22 }
    : itemCount <= 6
      ? { top0: 158, rowHeight: 56, circle: 44, numFont: 19, itemFont: 20 }
      : { top0: 148, rowHeight: 36, circle: 30, numFont: 14, itemFont: 17 }
  for (let i = 0; i < itemCount; i++) {
    const top = cfg.top0 + i * cfg.rowHeight
    const groupId = nanoid(10)
    const num = String(i + 1).padStart(2, '0')
    const circleTop = top + (cfg.rowHeight - cfg.circle) / 2
    elements.push(circleShape(200, circleTop, cfg.circle, YELLOW))
    elements.push(textElement({
      left: 200, top: circleTop, width: cfg.circle, height: cfg.circle,
      html: pHtml(num, cfg.numFont, { bold: true, center: true }),
      textType: 'itemNumber', lineHeight: 1, fontColor: NAVY, fontName: TITLE_FONT,
      fixedHeight: true, vAlign: 'middle', groupId,
    }))
    elements.push(textElement({
      left: 200 + cfg.circle + 18, top, width: 600, height: cfg.rowHeight,
      html: pHtml(`Mục ${i + 1}`, cfg.itemFont, { bold: true }),
      textType: 'item', lineHeight: 1.2, fontColor: NAVY, fontName: BODY_FONT,
      fixedHeight: true, vAlign: 'middle', groupId,
    }))
  }

  return {
    id: nanoid(10),
    type: 'contents',
    background: { type: 'solid', color: PAPER },
    elements,
  }
}

// TRANSITION — nền giấy + cung tròn + chấm bi + motif; vòng tròn vàng lớn
// với số chương navy ở giữa, tiêu đề chương viết hoa, mô tả chương.
function transitionSlide(): Slide {
  return {
    id: nanoid(10),
    type: 'transition',
    background: { type: 'solid', color: PAPER },
    elements: [
      ...cornerArcs(),
      dotsShape(14, 14, 5, 4, 13, 3.5, NAVY),
      dotsShape(922, 498, 5, 4, 13, 3.5, YELLOW),
      circleShape(415, 92, 170, YELLOW),
      textElement({
        left: 415, top: 92, width: 170, height: 170,
        html: pHtml('01', 62, { bold: true, center: true }),
        textType: 'partNumber', lineHeight: 1, fontColor: NAVY, fontName: TITLE_FONT,
        fixedHeight: true, vAlign: 'middle',
      }),
      textElement({
        left: 100, top: 292, width: 800, height: 70,
        html: pHtml('Tiêu đề phần'.toUpperCase(), 38, { bold: true, center: true }),
        textType: 'title', lineHeight: 1.25, fontColor: NAVY, fontName: TITLE_FONT,
      }),
      textElement({
        left: 150, top: 372, width: 700, height: 60,
        html: pHtml('Nội dung phần', 19, { center: true }),
        textType: 'content', lineHeight: 1.5, fontColor: NAVY, fontName: BODY_FONT,
      }),
      ...motif(478),
    ],
  }
}

// Tiêu đề slide nội dung: viết hoa, ở giữa (đúng file mẫu).
function contentTitle(): PPTElement[] {
  return [
    textElement({
      left: 60, top: 40, width: 880, height: 64,
      html: pHtml('Tiêu đề nội dung'.toUpperCase(), 36, { bold: true, center: true }),
      textType: 'title', lineHeight: 1.2, fontColor: NAVY, fontName: TITLE_FONT,
    }),
  ]
}

// Slide nội dung 1 mục duy nhất: title + content (không có 'item').
// useAIPPT() dùng đúng mẫu này cho slide 1 mục (nhánh getUseableTemplates n=1:
// 0 item, đúng 1 title, đúng 1 content). Chữ nằm trái, khung hình nằm phải
// (như các slide có hình trong file mẫu).
function contentSingleSlide(): Slide {
  return {
    id: nanoid(10),
    type: 'content',
    background: { type: 'solid', color: PAPER },
    elements: [
      ...cornerArcs(),
      dotsShape(14, 14, 5, 4, 13, 3.5, NAVY),
      dotsShape(922, 498, 5, 4, 13, 3.5, YELLOW),
      ...contentTitle(),
      textElement({
        left: 80, top: 150, width: 420, height: 330,
        html: pHtml('Nội dung', 19),
        textType: 'content', lineHeight: 1.65, fontColor: NAVY, fontName: BODY_FONT,
      }),
      imageFrame(560, 150, 360, 330),
      ...motif(508),
    ],
  }
}

// Slide nội dung nhiều mục (2-3 mục): xếp cột như slide "COST PROJECTIONS"
// trong file mẫu — vòng tròn vàng + số navy ở trên, tiêu đề mục đậm + nội
// dung bên dưới. Cả cột dùng chung 1 groupId để lọc bỏ cả cột khi mục đó
// không có nội dung thật.
function contentMultiSlide(pairCount: number): Slide {
  const elements: PPTElement[] = [
    ...cornerArcs(),
    dotsShape(14, 14, 5, 4, 13, 3.5, YELLOW),
    dotsShape(922, 498, 5, 4, 13, 3.5, NAVY),
    ...contentTitle(),
    ...motif(508),
  ]
  const colW = 270
  const centers = pairCount === 2 ? [330, 670] : [200, 500, 800]
  for (let i = 0; i < pairCount; i++) {
    const groupId = nanoid(10)
    const num = String(i + 1).padStart(2, '0')
    const left = centers[i] - colW / 2
    elements.push(circleShape(centers[i] - 38, 140, 76, YELLOW))
    elements.push(textElement({
      left: centers[i] - 38, top: 140, width: 76, height: 76,
      html: pHtml(num, 22, { bold: true, center: true }),
      textType: 'itemNumber', lineHeight: 1, fontColor: NAVY, fontName: TITLE_FONT,
      fixedHeight: true, vAlign: 'middle', groupId,
    }))
    elements.push(textElement({
      left, top: 234, width: colW, height: 40,
      html: pHtml(`Tiêu đề mục ${i + 1}`, 19, { bold: true }),
      textType: 'itemTitle', lineHeight: 1.25, fontColor: NAVY, fontName: BODY_FONT, groupId,
    }))
    elements.push(textElement({
      left, top: 278, width: colW, height: 210,
      html: pHtml(`Nội dung mục ${i + 1}`, 16),
      textType: 'item', lineHeight: 1.55, fontColor: NAVY, fontName: BODY_FONT, groupId,
    }))
  }
  return {
    id: nanoid(10),
    type: 'content',
    background: { type: 'solid', color: PAPER },
    elements,
  }
}

// Slide nội dung 4 mục: lưới 2x2, mỗi ô theo đúng mẫu cột (vòng tròn vàng
// + số, tiêu đề mục, nội dung). Tọa độ ô được chọn sao cho thứ tự sắp xếp
// theo hàng của useAIPPT() (sắp theo top rồi left) ra đúng thứ tự 1-2-3-4.
function contentGridSlide(): Slide {
  const elements: PPTElement[] = [
    ...cornerArcs(),
    dotsShape(14, 14, 5, 4, 13, 3.5, YELLOW),
    dotsShape(922, 498, 5, 4, 13, 3.5, NAVY),
    ...contentTitle(),
    ...motif(508),
  ]
  const cols = [90, 530]
  const rows = [140, 330]
  const cellW = 380
  let index = 0
  for (const top of rows) {
    for (const left of cols) {
      const groupId = nanoid(10)
      const num = String(index + 1).padStart(2, '0')
      elements.push(circleShape(left, top, 54, YELLOW))
      elements.push(textElement({
        left, top, width: 54, height: 54,
        html: pHtml(num, 18, { bold: true, center: true }),
        textType: 'itemNumber', lineHeight: 1, fontColor: NAVY, fontName: TITLE_FONT,
        fixedHeight: true, vAlign: 'middle', groupId,
      }))
      elements.push(textElement({
        left: left + 66, top: top + 6, width: cellW - 66, height: 44,
        html: pHtml(`Tiêu đề mục ${index + 1}`, 18, { bold: true }),
        textType: 'itemTitle', lineHeight: 1.25, fontColor: NAVY, fontName: BODY_FONT, groupId,
      }))
      elements.push(textElement({
        left, top: top + 64, width: cellW, height: 110,
        html: pHtml(`Nội dung mục ${index + 1}`, 15),
        textType: 'item', lineHeight: 1.5, fontColor: NAVY, fontName: BODY_FONT, groupId,
      }))
      index++
    }
  }
  return {
    id: nanoid(10),
    type: 'content',
    background: { type: 'solid', color: PAPER },
    elements,
  }
}

// END — nền giấy + cung tròn + chấm bi + motif; "CẢM ƠN BẠN ĐÃ LẮNG NGHE"
// viết hoa ở giữa + "Hẹn gặp lại!".
function endSlide(): Slide {
  return {
    id: nanoid(10),
    type: 'end',
    background: { type: 'solid', color: PAPER },
    elements: [
      ...cornerArcs(),
      dotsShape(14, 14, 5, 4, 13, 3.5, NAVY),
      dotsShape(922, 498, 5, 4, 13, 3.5, YELLOW),
      textElement({
        left: 100, top: 210, width: 800, height: 70,
        html: pHtml('CẢM ƠN BẠN ĐÃ LẮNG NGHE', 40, { bold: true, center: true }),
        lineHeight: 1.2, fontColor: NAVY, fontName: TITLE_FONT,
      }),
      textElement({
        left: 100, top: 292, width: 800, height: 50,
        html: pHtml('Hẹn gặp lại!', 20, { center: true }),
        lineHeight: 1.5, fontColor: NAVY, fontName: BODY_FONT,
      }),
      ...motif(478),
    ],
  }
}

/**
 * Mẫu AIPPT mặc định (theo file mẫu người dùng gửi: nền xám nhạt, navy +
 * vàng, cung tròn góc, lưới chấm bi, motif ô vuông; tiêu đề Montserrat Bold
 * viết hoa, nội dung Inter) + theme hiện tại của bài.
 * Trả về đúng hình dạng mà AIPPTDialog.createPPT() cần: { slides, theme }.
 */
export function createDefaultAIPPTTemplate(theme: SlideTheme): { slides: Slide[]; theme: SlideTheme } {
  const slides: Slide[] = [
    coverSlide(),
    contentsSlide(4),
    contentsSlide(6),
    contentsSlide(10),
    transitionSlide(),
    contentSingleSlide(),
    contentMultiSlide(2),
    contentMultiSlide(3),
    contentGridSlide(),
    endSlide(),
  ]

  return { slides, theme }
}

export { SLIDE_WIDTH as DEFAULT_AIPPT_SLIDE_WIDTH, SLIDE_HEIGHT as DEFAULT_AIPPT_SLIDE_HEIGHT }
