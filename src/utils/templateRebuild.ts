// Ảnh → Mẫu sạch kiểu Genki: dựng lại slide từ NỘI DUNG (JSON Gemini chỉ
// hỏi chữ, không hỏi tọa độ) theo đúng thiết kế slide Genki gốc — nền
// trắng, tiêu đề trên cùng (chừa chỗ logo góc trái trên), heading mục màu
// xanh dương, chip nhãn, khối body, workflow thành thẻ bước xếp ngang,
// thành viên thành thẻ xếp ngang, footer bar navy + chữ © + số trang.
//
// KHÁC với Ảnh → Layout (Magic Layers, tách layer theo tọa độ Gemini —
// vỡ 3 lần vì Gemini mỗi lần đoán tọa độ khác nhau): mọi vị trí, kích
// thước, màu sắc đều CỐ ĐỊNH trong code này; chỉ nội dung chữ lấy từ
// Gemini. Vì vậy bố cục không thể lệch, chữ chỉ việc co vừa khung cố định
// (fitTextClamped — chỉ thu nhỏ, không bao giờ nới hộp).
//
// Màu + bố cục đo thật trên ảnh gốc Genki 1 (1672×941):
// - heading/chip xanh #0B46C0 / #0B55A9; chữ header navy đậm #14325E;
// vạch ngang gradient xanh sáng #0085EC → navy #0029D4; thẻ nền
// #F8FBFE, viền #D3E2F2; pill vai trò #D9E8FA.
// - header y 0.016–0.078, vạch y 0.091, tiêu đề y 0.118–0.19, mục trái
// x 0.018–0.565, media phải x 0.585–0.985 (bước y 0.125–0.28, minh họa
// y 0.295–0.66), tiêu đề thành viên y 0.642, thẻ thành viên y 0.70–0.92,
// footer y 0.944–0.984.
// - Logo, minh họa robot/laptop: CẮT từ ảnh gốc ở VÙNG CỐ ĐỊNH trong code
// (không hỏi Gemini tọa độ) — cắt vừa khung, lệch ít vẫn đúng vì vùng
// này giống nhau trên mọi slide Genki.
// - Avatar thành viên: ảnh chữ nhật đứng sát mép trái thẻ, cao bằng thẻ
// (như slide gốc) — cắt từ photoHint của Gemini theo đúng tỉ lệ khung
// hiển thị, tâm đặt tại mặt (mặt nằm khoảng 30% rộng / 35% cao của
// hint; hint còn bao cả icon vai trò bên phải nên không cắt cả hint);
// không có hint hoặc cắt lỗi thì fallback vòng tròn initials navy.

import { nanoid} from 'nanoid'
import { ShapePathFormulasKeys} from '@/types/slides'
import { SHAPE_PATH_FORMULAS} from '@/configs/shapes'
import type { PPTElement, PPTImageElement, PPTShapeElement, PPTTextElement, Slide} from '@/types/slides'
import {
escapeHtml,
fontForText,
measureTextWidthCanvas,
measureTextWidthHeuristic,
type RelBox,
type SlideRect,
type TextMeasure,
} from '@/utils/imageToLayout'

// --- Kiểu dữ liệu nội dung (xem prompt trong services/index.ts) ---------

export interface TemplateMember {
name: string
role?: string
photoHint?: RelBox
}

export interface TemplateSection {
heading?: string
label?: string
body: string
}

export interface TemplateStep {
title: string
}

export interface TemplateSlideContent {
header?: string
title: string
subtitle?: string
sections: TemplateSection[]
stepsTitle?: string
steps: TemplateStep[]
membersTitle?: string
members: TemplateMember[]
footer?: string
pageNumber?: string
illustration?: string
}

// --- Bảng màu + font kiểu Genki (đo thật trên ảnh gốc) -------------------

const WHITE = '#ffffff'
const INK = '#1a1a1a'
const HEADER_NAVY = '#14325e'
const HEADING_BLUE = '#0b46c0'
const CHIP_BLUE = '#0b55a9'
const RULE_BLUE = '#0085ec'
const RULE_NAVY = '#0029d4'
const TEAL = '#29b6d8'
const CARD_FILL = '#f8fbfe'
const CARD_BORDER = '#d3e2f2'
const PILL_FILL = '#d9e8fa'
const STEP_NUM_BG = '#dce9fa'
const ARROW = '#7a9cc0'
const MUTED = '#5a6b80'
const FOOTER_TEXT = '#555555'
const MEMBER_RULE = '#bfd9f2'

const TITLE_FONT = 'Montserrat'
const BODY_FONT = 'Roboto'

// Font tiêu đề: có kana/kanji thì Meiryo (không có glyph Nhật trong
// Montserrat), còn lại Montserrat Bold như mẫu AIPPT đã duyệt.
const titleFontFor = (text: string): string => fontForText(text) === 'Meiryo'? 'Meiryo': TITLE_FONT
const bodyFontFor = (text: string): string => fontForText(text)

// --- Vùng cố định trên ảnh gốc (tọa độ 0-1000 theo toàn ảnh) ------------
// Logo Sorimachi góc trái trên; minh họa robot/laptop cột phải (phần dưới
// hàng icon bước). Slide Genki nào cũng đặt các vùng này cùng chỗ.
const LOGO_BOX: RelBox = { x: 16, y: 6, w: 128, h: 80}
const MEDIA_BOX_STEPS: RelBox = { x: 585, y: 295, w: 400, h: 365}
const MEDIA_BOX_NO_STEPS: RelBox = { x: 585, y: 125, w: 400, h: 535}

// --- Kiểm tra JSON nội dung ----------------------------------------------

const asText = (v: unknown): string => typeof v === 'string'? v.trim(): ''
const stripBrackets = (s: string): string => s.replace(/[【】\[\]]/g, '').trim()
const isRelBox = (v: unknown): v is RelBox => {
if (!v || typeof v!== 'object') return false
const b = v as RelBox
return [b.x, b.y, b.w, b.h].every(n => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 1000)
&& b.w > 20 && b.h > 20
}

// JSON Gemini trả về có đúng hình dạng không. Title bắt buộc; các mục khác
// thiếu thì về rỗng (không bịa). Trả null nếu không có tiêu đề.
export const sanitizeTemplateContent = (raw: unknown): TemplateSlideContent | null => {
if (!raw || typeof raw!== 'object') return null
const o = raw as Record<string, unknown>
const title = asText(o.title)
if (!title) return null
const sections: TemplateSection[] = []
if (Array.isArray(o.sections)) {
for (const s of o.sections.slice(0, 6)) {
if (!s || typeof s!== 'object') continue
const sec = s as Record<string, unknown>
const body = asText(sec.body)
if (!body) continue
sections.push({
...(asText(sec.heading)? { heading: asText(sec.heading)}: {}),
...(asText(sec.label)? { label: stripBrackets(asText(sec.label))}: {}),
body,
})
}
}
const steps: TemplateStep[] = []
if (Array.isArray(o.steps)) {
for (const s of o.steps.slice(0, 8)) {
if (!s || typeof s!== 'object') continue
const t = asText((s as Record<string, unknown>).title)
if (t) steps.push({ title: t})
}
}
const members: TemplateMember[] = []
if (Array.isArray(o.members)) {
for (const m of o.members.slice(0, 6)) {
if (!m || typeof m!== 'object') continue
const mem = m as Record<string, unknown>
const name = asText(mem.name)
if (!name) continue
members.push({
name,
...(asText(mem.role)? { role: asText(mem.role)}: {}),
...(isRelBox(mem.photoHint)? { photoHint: mem.photoHint}: {}),
})
}
}
return {
...(asText(o.header)? { header: asText(o.header)}: {}),
title,
...(asText(o.subtitle)? { subtitle: asText(o.subtitle)}: {}),
sections,
...(asText(o.stepsTitle)? { stepsTitle: asText(o.stepsTitle)}: {}),
steps,
...(asText(o.membersTitle)? { membersTitle: asText(o.membersTitle)}: {}),
members,
...(asText(o.footer)? { footer: asText(o.footer)}: {}),
...(o.pageNumber!== undefined && o.pageNumber!== null && String(o.pageNumber).trim()? { pageNumber: String(o.pageNumber).trim()}: {}),
...(asText(o.illustration)? { illustration: asText(o.illustration)}: {}),
}
}

// --- Đo chữ vừa khung CỐ ĐỊNH (chỉ thu nhỏ, không nới hộp) ---------------
// Khác fitTextToBox (nới hộp khi không vừa — phá bố cục cố định): hàm này
// tìm cỡ chữ lớn nhất (xuống tới 10px) mà số dòng ngắt theo chiều rộng hộp
// vừa chiều cao hộp. Không vừa ở 10px thì vẫn trả 10px để test hồi quy
// bắt được, không âm thầm tràn.

const CJK_RE = /[\u3040-\u30ff\u4e00-\u9faf]/

const countWrapLines = (
text: string,
maxW: number,
size: number,
font: string,
bold: boolean,
measure: TextMeasure,
): number => {
let lines = 0
for (const para of text.split('\n')) {
if (!para) {
lines += 1
continue
}
const tokens = para.match(/[\u3040-\u30ff\u4e00-\u9faf]|[^\s\u3040-\u30ff\u4e00-\u9faf]+| +/g) || []
let lineW = 0
let has = false
for (const tok of tokens) {
const w = measure(tok, size, font, bold)
if (has && lineW + w > maxW) {
lines += 1
lineW = tok.trim() === ''? 0: w
has = tok.trim()!== ''
}
else {
lineW += w
if (tok.trim()!== '') has = true
}
}
lines += 1
}
return Math.max(1, lines)
}

export const fitTextClamped = (
text: string,
font: string,
boxW: number,
boxH: number,
startSize: number,
bold: boolean,
measure: TextMeasure,
opts?: { lineHeight?: number; insetY?: number},
): { fontSize: number; lines: number} => {
const lh = opts?.lineHeight?? 1.4
const insetY = opts?.insetY?? 10
const availW = Math.max(10, boxW - 20)
const availH = Math.max(10, boxH - insetY * 2)
const linesAt = (size: number) => countWrapLines(text, availW, size, font, bold, measure)
const fits = (size: number) => linesAt(size) * size * lh <= availH + 0.5
if (fits(startSize)) return { fontSize: startSize, lines: linesAt(startSize)}
let lo = 10
let hi = startSize
while (hi - lo > 0.5) {
const mid = (lo + hi) / 2
if (fits(mid)) lo = mid
else hi = mid
}
const size = Math.max(10, Math.floor(lo))
return { fontSize: size, lines: linesAt(size)}
}

// --- Element builders (theo mẫu defaultAipptTemplate) --------------------

const RECT_PATH = 'M 0 0 L 200 0 L 200 200 L 0 200 Z'
const CIRCLE_PATH = 'M 100 0 A 50 50 0 1 1 100 200 A 50 50 0 1 1 100 0 Z'

const textHtml = (
text: string,
fontSize: number,
color: string,
font: string,
bold: boolean,
align: 'left' | 'center' | 'right',
): string => text
.split('\n')
.map(line => `<p style="text-align: ${align}"><span style="font-size: ${fontSize}px; color: ${color}; font-family: ${font};${bold? ' font-weight: 700;': ''}">${escapeHtml(line) || '&nbsp;'}</span></p>`)
.join('')

const makeText = (
left: number,
top: number,
width: number,
height: number,
text: string,
fontSize: number,
opts: {
font: string
color: string
bold?: boolean
align?: 'left' | 'center' | 'right'
lineHeight?: number
vAlign?: 'middle'
inset?: [number, number, number, number]
},
): PPTTextElement => ({
type: 'text',
id: nanoid(10),
left,
top,
width,
height,
rotate: 0,
content: textHtml(text, fontSize, opts.color, opts.font, opts.bold === true, opts.align || 'left'),
defaultFontName: opts.font,
defaultColor: opts.color,
lineHeight: opts.lineHeight?? 1.4,
fixedHeight: true,
inset: opts.inset?? [10, 10, 10, 10],
...(opts.vAlign? { vAlign: opts.vAlign}: {}),
})

const makeRect = (
left: number,
top: number,
width: number,
height: number,
fill: string,
opts?: { rounded?: boolean; radiusFrac?: number; outline?: string},
): PPTShapeElement => {
const base = {
type: 'shape' as const,
id: nanoid(10),
left,
top,
width,
height,
rotate: 0,
fill,
fixedRatio: false,
...(opts?.outline? { outline: { width: 1, color: opts.outline}}: {}),
}
if (!opts?.rounded) {
return {...base, viewBox: [200, 200] as [number, number], path: RECT_PATH}
}
const r = opts.radiusFrac?? 0.12
return {
...base,
viewBox: [width, height] as [number, number],
path: SHAPE_PATH_FORMULAS[ShapePathFormulasKeys.ROUND_RECT].formula(width, height, [r]),
pathFormula: ShapePathFormulasKeys.ROUND_RECT,
keypoints: [r],
}
}

const makeCircle = (left: number, top: number, size: number, fill: string): PPTShapeElement => ({
type: 'shape',
id: nanoid(10),
left,
top,
width: size,
height: size,
rotate: 0,
viewBox: [200, 200],
path: CIRCLE_PATH,
fill,
fixedRatio: true,
})

// Vừa khung chữ nhật giữ nguyên tỉ lệ (letterbox, căn giữa) — dùng đặt
// ảnh crop vùng cố định (logo, minh họa) vào đúng ô của mẫu.
const fitContain = (
box: SlideRect,
imgAspect: number,
): SlideRect => {
const boxAspect = box.width / box.height
if (imgAspect >= boxAspect) {
const h = box.width / imgAspect
return { left: box.left, top: box.top + (box.height - h) / 2, width: box.width, height: h}
}
const w = box.height * imgAspect
return { left: box.left + (box.width - w) / 2, top: box.top, width: w, height: box.height}
}

// Hộp crop chân dung thành viên từ photoHint của Gemini: hint bao cả
// chân dung + icon vai trò bên phải (xem fixture Genki 1) nên KHÔNG cắt
// cả hint. Mặt nằm ở khoảng 30% chiều rộng / 42% chiều cao của hint
// (42% để mép trên hộp nằm dưới viền trên của thẻ gốc — viền ở y=710
// trên ảnh Genki 1, tức hint.y+42; mép trên cao hơn sẽ dính vạch kẻ
// này thành vệt xanh ngang đầu chân dung); hộp crop cao 50% hint,
//
// Chú ý: tọa độ 0-1000 x và y KHÔNG cùng tỉ lệ (x theo chiều rộng ảnh,
// y theo chiều cao ảnh) nên tỉ lệ hộp phải chia cho tỉ lệ ảnh
// (imgAspect = imgW/imgH): hộp 102×162 trên ảnh 1672×941 thật ra là
// ảnh ngang 170×152px, không phải ảnh đứng — đã từng làm chân dung bị
// thu nhỏ, lọt thỏm giữa thẻ.
export const portraitCropBox = (hint: RelBox, aspect: number, imgAspect: number): RelBox => {
const cx = hint.x + 0.30 * hint.w
const cy = hint.y + 0.42 * hint.h
const ratio = aspect / imgAspect
let h = hint.h * 0.50
let w = h * ratio
if (w > hint.w * 0.85) {
w = hint.w * 0.85
h = w / ratio
}
const x = Math.max(0, Math.min(1000 - w, Math.round(cx - w / 2)))
const y = Math.max(0, Math.min(1000 - h, Math.round(cy - h / 2)))
return { x, y, w: Math.round(w), h: Math.round(h) }
}

// Chữ initials từ tên: 2 từ đầu lấy 1 chữ cái mỗi từ ("Anh Khoa" → "AK"),
// 1 từ lấy 2 chữ đầu, tên CJK lấy 1 chữ.
export const initialsOf = (name: string): string => {
const words = name.trim().split(/\s+/).filter(Boolean)
if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase()
const w = words[0] || ''
if (CJK_RE.test(w)) return w[0] || '?'
return w.slice(0, 2).toUpperCase() || '?'
}

// --- Renderer -------------------------------------------------------------

export interface BuildTemplateOptions {
slideSize: { width: number; height: number}
// Kích thước ảnh GỐC (px) — tính tỉ lệ khung hình khi đặt crop cố định.
imgSize: { width: number; height: number}
// Cắt 1 vùng (hộp tuyệt đối 0-1000 theo toàn ảnh) từ ảnh GỐC.
cropImage?: (box: RelBox) => Promise<string>
// Hàm đo độ rộng chữ (mặc định đo thật bằng canvas; test truyền hàm ước
// lượng vì Node không có document).
measureText?: TextMeasure
}

export interface BuiltTemplateSlide {
elements: PPTElement[]
background: Slide['background']
}

export const buildTemplateSlide = async (
content: TemplateSlideContent,
opts: BuildTemplateOptions,
): Promise<BuiltTemplateSlide> => {
const W = opts.slideSize.width
const H = opts.slideSize.height
const k = W / 1280 // tỉ lệ font so với slide chuẩn 1280×720
const measure = opts.measureText?? measureTextWidthCanvas
const X = (f: number) => f * W
const Y = (f: number) => f * H
const elements: PPTElement[] = []

const hasRight = content.steps.length > 0 ||!!content.illustration
const hasMembers = content.members.length > 0
const hasFooter =!!content.footer ||!!content.pageNumber

// Vạch ngang gradient (xanh sáng → navy): 2 hình chữ nhật kề nhau.
const rule = (top: number) => {
elements.push(makeRect(X(0.018), top, X(0.582), Y(0.009), RULE_BLUE))
elements.push(makeRect(X(0.6), top, X(0.382), Y(0.009), RULE_NAVY))
}

// --- Header: logo (crop vùng cố định) + dòng header ---
if (content.header) {
if (opts.cropImage) {
try {
const src = await opts.cropImage(LOGO_BOX)
const aspect = (LOGO_BOX.w * opts.imgSize.width) / (LOGO_BOX.h * opts.imgSize.height)
const rect = fitContain({ left: X(0.016), top: Y(0.006), width: X(0.134), height: Y(0.08)}, aspect)
elements.push({
type: 'image', id: nanoid(10), left: rect.left, top: rect.top,
width: rect.width, height: rect.height, rotate: 0, src, fixedRatio: true,
} as PPTImageElement)
}
catch {
// Không cắt được logo thì thôi — dòng header vẫn đủ nhận diện.
}
}
const font = titleFontFor(content.header)
const box = { left: X(0.165), top: Y(0.016), width: X(0.6), height: Y(0.062)}
const fitted = fitTextClamped(content.header, font, box.width, box.height, 30 * k, true, measure, { lineHeight: 1.2, insetY: 4})
elements.push(makeText(box.left, box.top, box.width, box.height, content.header, fitted.fontSize, {
font, color: HEADER_NAVY, bold: true, lineHeight: 1.2, inset: [4, 10, 4, 10],
}))
}
rule(Y(0.091))

// --- Tiêu đề chính + vạch teal ---
elements.push(makeRect(X(0.018), Y(0.122), Math.max(6, X(0.006)), Y(0.045), TEAL, { rounded: true, radiusFrac: 0.4}))
{
const font = titleFontFor(content.title)
const box = { left: X(0.032), top: Y(0.115), width: X(0.55), height: Y(0.072)}
const fitted = fitTextClamped(content.title, font, box.width, box.height, 32 * k, true, measure, { lineHeight: 1.2, insetY: 4})
elements.push(makeText(box.left, box.top, box.width, box.height, content.title, fitted.fontSize, {
font, color: HEADING_BLUE, bold: true, lineHeight: 1.2, inset: [4, 10, 4, 10],
}))
}
if (content.subtitle) {
const font = bodyFontFor(content.subtitle)
const box = { left: X(0.032), top: Y(0.192), width: X(0.55), height: Y(0.032)}
const fitted = fitTextClamped(content.subtitle, font, box.width, box.height, 16 * k, false, measure, { lineHeight: 1.3, insetY: 4})
elements.push(makeText(box.left, box.top, box.width, box.height, content.subtitle, fitted.fontSize, {
font, color: MUTED, lineHeight: 1.3, inset: [4, 10, 4, 10],
}))
}

// --- Các mục (cột trái, hoặc full width khi không có cột phải) ---
const colL = X(0.018)
const colR = hasRight? X(0.565): X(0.982)
const colW = colR - colL
const secTop = Y(content.subtitle? 0.232: 0.19)
const secBottom = Y(hasMembers? 0.625: 0.92)
const secAvail = Math.max(60, secBottom - secTop)
if (content.sections.length > 0) {
const chipH = Y(0.039)
const secGap = Y(0.016)
// Chiều cao mỗi mục theo số dòng body (font thử 14 → 13 → 12 → 11 → 10
// cho tới khi vừa vùng; chip + heading giữ nguyên cỡ).
let bodyFont = 14 * k
let need: number[] = []
for (let size = 14; size >= 10; size--) {
const f = size * k
need = content.sections.map(s => {
const font = bodyFontFor(s.body)
const lines = countWrapLines(s.body, colW - 48, f, font, false, measure)
const headingH = s.heading? 34 * k: 0
return chipH + 8 + headingH + lines * f * 1.5 + 40
})
const total = need.reduce((a, b) => a + b, 0) + secGap * (content.sections.length - 1)
if (total <= secAvail || size === 10) {
bodyFont = f
break
}
}
const gapsTotal = secGap * (content.sections.length - 1)
const needsTotal = need.reduce((a, b) => a + b, 0)
const totalNeed = needsTotal + gapsTotal
const slack = Math.max(0, secAvail - totalNeed)
// Nội dung không vừa dù đã co chữ xuống 10px: co hàng theo tỉ lệ để
// không tràn xuống vùng thành viên (chữ có thể tràn ô — hook báo lại).
const availForRows = Math.max(48, secAvail - gapsTotal)
const scale = needsTotal > availForRows ? availForRows / needsTotal : 1
let y = secTop
content.sections.forEach((s, i) => {
const rowH = Math.max(48, need[i] * scale) + (needsTotal > 0? slack * (need[i] / needsTotal): 0)
const font = bodyFontFor(s.body)
// Chip nhãn (thêm như slide gốc).
if (s.label) {
const chipText = s.label
const chipFont = bodyFontFor(chipText)
const chipW = Math.min(colW, Math.ceil(measure(chipText, 14 * k, chipFont, true)) + 34)
elements.push(makeRect(colL, y, chipW, chipH, CHIP_BLUE, { rounded: true, radiusFrac: 0.25}))
const fitted = fitTextClamped(chipText, chipFont, chipW, chipH, 14 * k, true, measure, { lineHeight: 1.2, insetY: 4})
elements.push(makeText(colL, y, chipW, chipH, chipText, fitted.fontSize, {
font: chipFont, color: WHITE, bold: true, align: 'center', lineHeight: 1.2, vAlign: 'middle', inset: [4, 6, 4, 6],
}))
}
// Khối body (nền nhạt + viền): heading (nếu có) + body.
const bodyTop = y + chipH + 8
const bodyH = rowH - chipH - 8
elements.push(makeRect(colL, bodyTop, colW, bodyH, CARD_FILL, { rounded: true, radiusFrac: 0.04, outline: CARD_BORDER}))
let textTop = bodyTop + 10
if (s.heading) {
const hFont = titleFontFor(s.heading)
const fitted = fitTextClamped(s.heading, hFont, colW - 28, 30 * k, 17 * k, true, measure, { lineHeight: 1.25, insetY: 4})
elements.push(makeText(colL + 14, textTop, colW - 28, 30 * k, s.heading, fitted.fontSize, {
font: hFont, color: HEADING_BLUE, bold: true, lineHeight: 1.25, inset: [4, 10, 4, 10],
}))
textTop += 34 * k
}
const bodyBoxH = bodyTop + bodyH - textTop - 10
if (bodyBoxH > 0) {
const fitted = fitTextClamped(s.body, font, colW - 28, bodyBoxH, bodyFont, false, measure, { lineHeight: 1.5, insetY: 10})
elements.push(makeText(colL + 14, textTop, colW - 28, bodyBoxH, s.body, fitted.fontSize, {
font, color: INK, lineHeight: 1.5,
}))
}
y += rowH + secGap
})
}

// --- Workflow: thẻ bước xếp ngang (cột phải nếu có mục, full width nếu không) ---
if (content.steps.length > 0) {
const stepsL = content.sections.length > 0? X(0.585): X(0.018)
const stepsR = X(0.985)
const stepsTop = content.sections.length > 0? Y(0.125): Y(0.20)
const stepsH = Y(0.155)
const titleH = content.stepsTitle ? Y(0.033) : 0
if (content.stepsTitle) {
const font = titleFontFor(content.stepsTitle)
const fitted = fitTextClamped(content.stepsTitle, font, stepsR - stepsL, titleH, 17 * k, true, measure, { lineHeight: 1.25, insetY: 4 })
elements.push(makeText(stepsL, stepsTop, stepsR - stepsL, titleH, content.stepsTitle, fitted.fontSize, {
font, color: HEADING_BLUE, bold: true, lineHeight: 1.25, inset: [4, 10, 4, 10],
}))
}
const n = content.steps.length
const perRow = Math.min(n, 4)
const rows = Math.ceil(n / perRow)
const rowH = (stepsH - titleH) / rows
const gap = X(0.012)
for (let r = 0; r < rows; r++) {
const rowSteps = content.steps.slice(r * perRow, (r + 1) * perRow)
const m = rowSteps.length
const cardW = (stepsR - stepsL - gap * (m - 1)) / m
const cardH = rowH - (rows > 1? Y(0.012): 0)
const top = stepsTop + titleH + r * rowH
rowSteps.forEach((st, j) => {
const left = stepsL + j * (cardW + gap)
elements.push(makeRect(left, top, cardW, cardH, WHITE, { rounded: true, radiusFrac: 0.08, outline: CARD_BORDER}))
const d = Math.min(30 * k, cardH * 0.3)
const cx = left + (cardW - d) / 2
elements.push(makeCircle(cx, top + 10 * k, d, STEP_NUM_BG))
elements.push(makeText(cx, top + 10 * k, d, d, String(r * perRow + j + 1), 14 * k, {
font: TITLE_FONT, color: HEADER_NAVY, bold: true, align: 'center', lineHeight: 1, vAlign: 'middle', inset: [0, 0, 0, 0],
}))
const tTop = top + 10 * k + d + 6
const tH = Math.max(20, top + cardH - tTop - 8)
const font = bodyFontFor(st.title)
const fitted = fitTextClamped(st.title, font, cardW - 16, tH, 13 * k, true, measure, { lineHeight: 1.3, insetY: 4})
elements.push(makeText(left + 8, tTop, cardW - 16, tH, st.title, fitted.fontSize, {
font, color: HEADER_NAVY, bold: true, align: 'center', lineHeight: 1.3, inset: [4, 6, 4, 6],
}))
if (j < m - 1) {
elements.push(makeText(left + cardW + 1, top + cardH / 2 - 10, gap - 2, 20, '→', 20 * k, {
font: BODY_FONT, color: ARROW, bold: true, align: 'center', lineHeight: 1, inset: [0, 0, 0, 0],
}))
}
})
}
}

// --- Minh họa (crop vùng cố định cột phải, chỉ khi Gemini nói có ảnh) ---
if (content.illustration && opts.cropImage) {
const mediaBox: SlideRect = {
left: X(0.585),
top: Y(content.steps.length > 0? 0.295: 0.125),
width: X(0.40),
height: Y(0.66 - (content.steps.length > 0? 0.295: 0.125)),
}
const cropBox = content.steps.length > 0? MEDIA_BOX_STEPS: MEDIA_BOX_NO_STEPS
try {
const src = await opts.cropImage(cropBox)
const aspect = (cropBox.w * opts.imgSize.width) / (cropBox.h * opts.imgSize.height)
const rect = fitContain(mediaBox, aspect)
elements.push({
type: 'image', id: nanoid(10), left: rect.left, top: rect.top,
width: rect.width, height: rect.height, rotate: 0, src, fixedRatio: true,
} as PPTImageElement)
}
catch {
// Không cắt được minh họa thì thôi — thẻ bước vẫn đủ nội dung.
}
}

// --- Thành viên: tiêu đề + thẻ xếp ngang ---
if (hasMembers) {
if (content.membersTitle) {
elements.push(makeRect(X(0.018), Y(0.648), Math.max(6, X(0.006)), Y(0.04), TEAL, { rounded: true, radiusFrac: 0.4}))
const font = titleFontFor(content.membersTitle)
const fitted = fitTextClamped(content.membersTitle, font, X(0.42), Y(0.058), 26 * k, true, measure, { lineHeight: 1.2, insetY: 4})
elements.push(makeText(X(0.032), Y(0.638), X(0.42), Y(0.058), content.membersTitle, fitted.fontSize, {
font, color: HEADING_BLUE, bold: true, lineHeight: 1.2, inset: [4, 10, 4, 10],
}))
elements.push(makeRect(X(0.46), Y(0.667), X(0.522), 2, MEMBER_RULE))
}
const n = content.members.length
const perRow = n <= 4? n: Math.ceil(n / 2)
const rows = Math.ceil(n / perRow)
const rowGap = Y(0.015)
const cardH = (Y(0.92) - Y(0.70) - rowGap * (rows - 1)) / rows
const gap = X(0.02)
for (let r = 0; r < rows; r++) {
const rowMembers = content.members.slice(r * perRow, (r + 1) * perRow)
const m = rowMembers.length
const cardW = (X(0.982) - X(0.018) - gap * (m - 1)) / m
const top = Y(0.70) + r * (cardH + rowGap)
for (let j = 0; j < m; j++) {
const mem = rowMembers[j]
const left = X(0.018) + j * (cardW + gap)
elements.push(makeRect(left, top, cardW, cardH, CARD_FILL, { rounded: true, radiusFrac: 0.05, outline: CARD_BORDER}))
const d = Math.min(76 * k, cardH - 32)
const avLeft = left + 16
const avTop = top + (cardH - d) / 2
// Chân dung: ảnh chữ nhật đứng sát mép trái thẻ, cao bằng thẻ (như
// slide gốc, chân dung gốc rộng ~120px trên slide 1280) — crop theo đúng
// tỉ lệ khung hiển thị, tâm tại mặt.
const portraitW = Math.round(cardH * 0.76)
let tx = left + 16 + d + 14
let portraitDone = false
if (mem.photoHint && opts.cropImage) {
try {
const src = await opts.cropImage(portraitCropBox(mem.photoHint, portraitW / cardH, opts.imgSize.width / opts.imgSize.height))
elements.push({
type: 'image', id: nanoid(10), left, top,
width: portraitW, height: cardH, rotate: 0, src, fixedRatio: true, radius: 6 * k,
} as PPTImageElement)
tx = left + portraitW + 14
portraitDone = true
}
catch {
// Không cắt được chân dung thì rơi xuống vòng tròn initials bên dưới.
}
}
if (!portraitDone) {
elements.push(makeCircle(avLeft, avTop, d, HEADER_NAVY))
elements.push(makeText(avLeft, avTop, d, d, initialsOf(mem.name), 26 * k, {
font: TITLE_FONT, color: WHITE, bold: true, align: 'center', lineHeight: 1, vAlign: 'middle', inset: [0, 0, 0, 0],
}))
}
const tw = Math.max(40, left + cardW - 14 - tx)
const nameFont = bodyFontFor(mem.name)
const nameFitted = fitTextClamped(mem.name, nameFont, tw, 32 * k, 20 * k, true, measure, { lineHeight: 1.2, insetY: 4})
const blockH = 32 * k + 10 + 28 * k
const blockTop = top + (cardH - blockH) / 2
elements.push(makeText(tx, blockTop, tw, 32 * k, mem.name, nameFitted.fontSize, {
font: nameFont, color: HEADER_NAVY, bold: true, lineHeight: 1.2, inset: [4, 6, 4, 6],
}))
if (mem.role) {
const roleFont = bodyFontFor(mem.role)
const pillW = Math.min(tw, Math.ceil(measure(mem.role, 13 * k, roleFont, false)) + 30)
elements.push(makeRect(tx, blockTop + 42 * k, pillW, 28 * k, PILL_FILL, { rounded: true, radiusFrac: 0.5}))
const fitted = fitTextClamped(mem.role, roleFont, pillW, 28 * k, 13 * k, false, measure, { lineHeight: 1.2, insetY: 4})
elements.push(makeText(tx, blockTop + 42 * k, pillW, 28 * k, mem.role, fitted.fontSize, {
font: roleFont, color: HEADER_NAVY, align: 'center', lineHeight: 1.2, vAlign: 'middle', inset: [4, 8, 4, 8],
}))
}
}
}
}

// --- Footer: vạch gradient + © + số trang ---
if (hasFooter) {
rule(Y(0.944))
if (content.footer) {
const font = bodyFontFor(content.footer)
const fitted = fitTextClamped(content.footer, font, X(0.7), Y(0.032), 12 * k, false, measure, { lineHeight: 1.2, insetY: 4})
elements.push(makeText(X(0.15), Y(0.954), X(0.7), Y(0.032), content.footer, fitted.fontSize, {
font, color: FOOTER_TEXT, align: 'center', lineHeight: 1.2, inset: [4, 10, 4, 10],
}))
}
if (content.pageNumber) {
const font = BODY_FONT
const fitted = fitTextClamped(content.pageNumber, font, X(0.05), Y(0.032), 12 * k, false, measure, { lineHeight: 1.2, insetY: 4})
elements.push(makeText(X(0.932), Y(0.954), X(0.05), Y(0.032), content.pageNumber, fitted.fontSize, {
font, color: FOOTER_TEXT, align: 'right', lineHeight: 1.2, inset: [4, 6, 4, 6],
}))
}
}

return { elements, background: { type: 'solid', color: WHITE}}
}

