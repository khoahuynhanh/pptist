// Kiểm tra hồi quy cho tính năng Ảnh → Mẫu sạch kiểu Genki
// (src/utils/templateRebuild.ts).
//
// Bối cảnh: Ảnh → Layout kiểu Magic Layers vỡ 3 lần vì Gemini mỗi lần
// đoán tọa độ khác nhau. Tính năng mới không hỏi tọa độ nữa — Gemini chỉ
// trích nội dung, bố cục tính sẵn trong code. Test này dựng slide từ JSON
// Gemini THẬT của slide Genki 1 (fixtures/) + các JSON biên (body rất
// dài, tên rất dài, thiếu mục, nhiều mục) và khẳng định: mọi ô chữ đều
// vừa khung (chiều cao số dòng vừa hộp, cỡ chữ >= 10), không có 2 ô chữ
// nào chồng nhau, mọi phần tử nằm trong slide, đủ nội dung.
//
// Chạy:
//./node_modules/.bin/esbuild scripts/template-rebuild-check.mts --bundle \
// --platform=node --format=esm --outfile=/tmp/template-rebuild-check.mjs \
// --alias:@=/home/hatch/workspace/pptist-src/src && node /tmp/template-rebuild-check.mjs
// (Đường dẫn alias là tuyệt đối theo repo local; sửa lại nếu clone ở chỗ khác.)
// Node không có document nên dùng measurer ước lượng theo độ rộng ký tự;
// kiểm chứng độ rộng thật bằng font hệ thống xem scripts/check-template-fit-pil.py
// (đọc /tmp/template_harness.json mà test này xuất ra).

import { readFileSync, writeFileSync} from 'node:fs'
import { join} from 'node:path'
import { buildTemplateSlide, fitTextClamped, initialsOf, portraitCropBox, sanitizeTemplateContent} from '../src/utils/templateRebuild'
import { measureTextWidthHeuristic} from '../src/utils/imageToLayout'
import type { TemplateSlideContent} from '../src/utils/templateRebuild'

const SLIDE = { width: 1280, height: 720}
const IMG_SIZE = { width: 1672, height: 941}

let pass = 0
let fail = 0
const check = (name: string, ok: boolean, detail = '') => {
if (ok) {
pass++
console.log(` PASS ${name}`)
}
else {
fail++
console.log(` FAIL ${name}${detail? ` — ${detail}`: ''}`)
}
}

// Đếm số dòng ngắt theo chiều rộng hộp (cùng thuật toán renderer dùng).
const CJK_RE = /[\u3040-\u30ff\u4e00-\u9faf]/
const countLines = (text: string, maxW: number, size: number, font: string, bold: boolean): number => {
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
const w = measureTextWidthHeuristic(tok, size, font, bold)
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

const FONT_RE = /font-size:\s*([\d.]+)px[^>]*font-family:\s*([^;"]+)/
const parseTextEl = (el: any) => {
const m = FONT_RE.exec(el.content || '')
const fontSize = m? parseFloat(m[1]): 0
const font = m? m[2].trim(): el.defaultFontName || 'Roboto'
const plain = (el.content || '')
.replace(/<[^>]*>/g, ' ')
.replace(/&nbsp;/g, ' ')
.replace(/&amp;/g, '&')
.replace(/&lt;/g, '<')
.replace(/&gt;/g, '>')
.replace(/&quot;/g, '"')
.replace(/\s+/g, ' ')
.trim()
return { fontSize, font, plain, bold: /font-weight:\s*700/.test(el.content || '')}
}

type Built = Awaited<ReturnType<typeof buildTemplateSlide>>

const checkBuilt = async (name: string, built: Built, expectTexts: string[]) => {
console.log(`\n== ${name} ==`)
const texts = built.elements.filter(e => e.type === 'text') as any[]
const allText = texts.map(t => parseTextEl(t).plain).join('\n')
for (const t of expectTexts) {
check(`có nội dung "${t.slice(0, 28)}"`, allText.includes(t))
}
for (const el of texts) {
const { fontSize, font, plain, bold} = parseTextEl(el)
const inset = el.inset || [10, 10, 10, 10]
const availW = Math.max(10, el.width - inset[1] - inset[3])
const availH = Math.max(10, el.height - inset[0] - inset[2])
const lh = el.lineHeight?? 1.4
const lines = countLines(plain, availW, fontSize, font, bold)
const needH = lines * fontSize * lh
check(
`vừa khung "${plain.slice(0, 24)}" (${fontSize}px, ${lines} dòng)`,
fontSize >= 10 && needH <= availH + 1,
`cần ${Math.round(needH)}px trong ${Math.round(availH)}px`,
)
}
// Không có 2 ô chữ nào chồng nhau.
for (let i = 0; i < texts.length; i++) {
for (let j = i + 1; j < texts.length; j++) {
const a = texts[i]
const b = texts[j]
const ox = Math.max(0, Math.min(a.left + a.width, b.left + b.width) - Math.max(a.left, b.left))
const oy = Math.max(0, Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top))
check(
`không chồng "${parseTextEl(a).plain.slice(0, 16)}" / "${parseTextEl(b).plain.slice(0, 16)}"`,
ox * oy <= 4,
`chồng ${Math.round(ox)}×${Math.round(oy)}px`,
)
}
}
// Mọi phần tử nằm trong slide.
for (const el of built.elements) {
check(
`trong slide (${el.type} @${Math.round(el.left)},${Math.round(el.top)})`,
el.left >= -1 && el.top >= -1 && el.left + el.width <= SLIDE.width + 1 && el.top + el.height <= SLIDE.height + 1,
`${Math.round(el.left + el.width)}×${Math.round(el.top + el.height)}`,
)
}
}

const build = (content: TemplateSlideContent) => buildTemplateSlide(content, {
slideSize: SLIDE,
imgSize: IMG_SIZE,
cropImage: async () => 'data:image/png;base64,PLACEHOLDER',
measureText: measureTextWidthHeuristic,
})

const loadFixture = (name: string): TemplateSlideContent => {
const raw = JSON.parse(readFileSync(join(process.cwd(), 'scripts', 'fixtures', name), 'utf8'))
const c = sanitizeTemplateContent(raw)
if (!c) throw new Error(`fixture ${name} không sanitize được`)
return c
}

const main = async () => {
// --- Unit: sanitize / avatarCropBox / initialsOf ---
console.log('\n== unit ==')
check('sanitize null khi thiếu title', sanitizeTemplateContent({}) === null)
check('sanitize null khi title rỗng', sanitizeTemplateContent({ title: ' '}) === null)
check('sanitize gỡ khỏi label', sanitizeTemplateContent({ title: 'T', sections: [{ label: '【Tổng quan】', body: 'x'}]})?.sections[0].label === 'Tổng quan')
check('sanitize bỏ mục body rỗng', sanitizeTemplateContent({ title: 'T', sections: [{ heading: 'A', body: ' '}, { heading: 'B', body: 'ok'}]})?.sections.length === 1)
check('sanitize bỏ photoHint sai', sanitizeTemplateContent({ title: 'T', members: [{ name: 'A', photoHint: { x: 0, y: 0, w: 5, h: 5}}]})?.members[0].photoHint === undefined)
const box = portraitCropBox({ x: 58, y: 668, w: 165, h: 262}, 120 / 158, 1672 / 941)
check('portraitCropBox đúng tỉ lệ, tâm tại mặt (30%/42%)', box.x === 80 && box.y === 713 && box.w === 56 && box.h === 131, JSON.stringify(box))
check('initialsOf "Anh Khoa" = AK', initialsOf('Anh Khoa') === 'AK')
check('initialsOf "Gia Hân" = GH', initialsOf('Gia Hân') === 'GH')
check('initialsOf 1 từ = 2 chữ đầu', initialsOf('Khoa') === 'KH')
const f = fitTextClamped('Chữ rất dài cần co lại cho vừa khung hẹp', 'Roboto', 200, 40, 20, false, measureTextWidthHeuristic, { lineHeight: 1.4, insetY: 10})
check('fitTextClamped co chữ vừa khung, không dưới 10px', f.fontSize >= 10 && f.fontSize < 20, `size=${f.fontSize}`)

// --- Fixture thật: slide Genki 1 ---
const genki = loadFixture('genki-slide1-template-v1.json')
const builtGenki = await build(genki)
await checkBuilt('genki-slide1-template-v1 (JSON Gemini thật)', builtGenki, [
'GENKI', 'Tổng quan dự án', 'Ứng dụng AI tự động hóa', 'Giảm công việc thủ công',
'Tổng hợp hình ảnh', 'Phân loại & chọn lọc', 'Biên soạn tiếng Nhật', 'Tạo PowerPoint',
'Thành viên nhóm', 'Anh Khoa', 'Gia Hân', 'Cảnh Nguyễn',
'Phụ trách hình ảnh', 'Phụ trách tiếng Nhật', 'Phụ trách kỹ thuật',
'© Sorimachi Tech Group', '1',
])
// Chip nhãn phải có chữ thật (không phải ô xanh rỗng).
const genkiTexts = (builtGenki.elements.filter(e => e.type === 'text') as any[]).map(el => parseTextEl(el).plain)
check('chip nhãn "Tổng quan" có chữ', genkiTexts.includes('Tổng quan'))
check('chip nhãn "Mục tiêu" có chữ', genkiTexts.includes('Mục tiêu'))
// Xuất harness cho PIL đo bằng font thật (giữ nguyên text đầy đủ).
const harness = {
slide: SLIDE,
elements: (builtGenki.elements.filter(e => e.type === 'text') as any[]).map(el => {
const { fontSize, font, plain, bold} = parseTextEl(el)
return { type: 'text', text: plain, fontSize, font, bold, width: el.width, height: el.height, lineHeight: el.lineHeight?? 1.4, inset: el.inset || [10, 10, 10, 10] }
}),
}
writeFileSync('/tmp/template_harness.json', JSON.stringify(harness, null, 1))
console.log(' (đã xuất /tmp/template_harness.json cho PIL)')
// Xuất spec đầy đủ (kể cả hình/khối) để render thử bằng PIL và đối
// chiếu với ảnh gốc. cropImage ghi lại đúng hộp đã cắt để script render
// cắt lại từ ảnh gốc (logo/minh họa/avatar) thay vì placeholder.
const LOGO_BOX = { x: 16, y: 6, w: 134, h: 80 }
const MEDIA_BOX_STEPS = { x: 585, y: 295, w: 400, h: 365 }
const MEDIA_BOX_NO_STEPS = { x: 585, y: 125, w: 400, h: 535 }
const sameBox = (a: any, b: any) => a && b && a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h
const builtRender = await buildTemplateSlide(genki, {
slideSize: SLIDE,
imgSize: IMG_SIZE,
cropImage: async (box: any) => {
const kind = sameBox(box, LOGO_BOX) ? 'logo' : sameBox(box, MEDIA_BOX_STEPS) || sameBox(box, MEDIA_BOX_NO_STEPS) ? 'media' : 'avatar'
return `data:image/png;base64,${kind}:${JSON.stringify(box)}`
},
measureText: measureTextWidthHeuristic,
})
const renderSpec = {
slide: SLIDE,
elements: builtRender.elements.map((el: any) => {
if (el.type === 'text') {
const { fontSize, font, plain, bold } = parseTextEl(el)
const align = /text-align:\s*(left|center|right)/.exec(el.content || '')?.[1] || 'left'
const color = /color:\s*(#[0-9a-fA-F]{3,6})/.exec(el.content || '')?.[1] || '#000000'
return { type: 'text', left: el.left, top: el.top, width: el.width, height: el.height, text: plain, fontSize, font, bold, color, align, lineHeight: el.lineHeight ?? 1.4, vAlign: el.vAlign || 'top', inset: el.inset || [10, 10, 10, 10] }
}
if (el.type === 'image') {
const m = /^data:image\/png;base64,(logo|media|avatar):(.*)$/.exec(el.src || '')
return { type: 'image', kind: m ? m[1] : 'avatar', box: m ? JSON.parse(m[2]) : null, left: el.left, top: el.top, width: el.width, height: el.height, radius: el.radius || 0 }
}
const circle = el.width === el.height && !el.outline && !el.pathFormula
return { type: 'shape', left: el.left, top: el.top, width: el.width, height: el.height, fill: el.fill, outline: el.outline?.color || null, radiusFrac: el.pathFormula ? (el.keypoints?.[0] ?? 0.12) : 0, circle }
}),
}
writeFileSync('/tmp/template_render.json', JSON.stringify(renderSpec, null, 1))
console.log(' (đã xuất /tmp/template_render.json cho render PIL)')

// --- Biên A: body rất dài + tên rất dài + 2 mục ---
// (3 mục với body dài thế này vượt khỏi khung thiết kế ở cỡ chữ tối
// thiểu 10px — renderer co hàng lại chứ không tràn xuống vùng dưới.)
const longBody = 'Ứng dụng AI tự động hóa quy trình tổng hợp hình ảnh và tạo báo cáo Genki hàng tháng. '.repeat(10)
const edgeA: TemplateSlideContent = {
header: 'GENKI チーム - AI Genki Automation',
title: 'Tổng quan dự án với tiêu đề rất dài cần co lại cho vừa khung',
sections: [
{ label: 'Tổng quan', body: longBody},
{ label: 'Mục tiêu', body: 'Giảm công việc thủ công, rút ngắn thời gian thực hiện và nâng cao chất lượng báo cáo lên mức tốt nhất có thể.'},
],
steps: [{ title: 'Tổng hợp hình ảnh'}, { title: 'Phân loại & chọn lọc'}, { title: 'Biên soạn tiếng Nhật'}, { title: 'Tạo PowerPoint'}],
membersTitle: 'Thành viên nhóm',
members: [
{ name: 'Nguyễn Văn Anh Khoa Trần', role: 'Phụ trách hình ảnh và truyền thông nội bộ'},
{ name: 'Gia Hân', role: 'Phụ trách tiếng Nhật'},
{ name: 'Cảnh Nguyễn', role: 'Phụ trách kỹ thuật'},
],
footer: '© Sorimachi Tech Group',
pageNumber: '1',
illustration: 'AI robot and laptop',
}
await checkBuilt('biên A: body rất dài + tên rất dài + 2 mục', await build(edgeA), [
'Tổng quan dự án', 'Nguyễn Văn Anh Khoa Trần', 'Phụ trách hình ảnh và truyền thông',
])

// --- Biên B: tối giản — 1 mục, không bước/thành viên/minh họa/header/footer ---
const edgeB: TemplateSlideContent = {
title: 'Chỉ có tiêu đề và một đoạn văn ngắn',
sections: [{ heading: 'Nội dung chính', body: 'Một đoạn văn ngắn gọn, không có gì khác trên slide này.'}],
steps: [],
members: [],
}
const builtB = await build(edgeB)
await checkBuilt('biên B: tối giản 1 mục', builtB, ['Chỉ có tiêu đề', 'Nội dung chính', 'Một đoạn văn ngắn gọn'])
check('biên B không có footer (vạch/chữ dưới 0.9H)', !builtB.elements.some(e => e.top > SLIDE.height * 0.9))

// --- Biên C: không có mục — 5 bước + 4 thành viên ---
const edgeC: TemplateSlideContent = {
header: 'GENKI チーム - AI Genki Automation',
title: 'Quy trình và đội ngũ thực hiện dự án',
sections: [],
steps: [
{ title: 'Bước một'}, { title: 'Bước hai dài hơn'}, { title: 'Bước ba'},
{ title: 'Bước bốn'}, { title: 'Bước năm cuối cùng'},
],
membersTitle: 'Thành viên nhóm',
members: [
{ name: 'Anh Khoa', role: 'Phụ trách hình ảnh'},
{ name: 'Gia Hân', role: 'Phụ trách tiếng Nhật'},
{ name: 'Cảnh Nguyễn', role: 'Phụ trách kỹ thuật'},
{ name: 'Minh Anh', role: 'Phụ trách kiểm tra chất lượng'},
],
footer: '© Sorimachi Tech Group',
pageNumber: '2',
}
await checkBuilt('biên C: không mục, 5 bước + 4 thành viên', await build(edgeC), [
'Quy trình và đội ngũ', 'Bước năm cuối cùng', 'Minh Anh', 'Phụ trách kiểm tra chất lượng',
])

// --- Biên D: stress — 5 mục + 6 bước + 4 thành viên ---
const edgeD: TemplateSlideContent = {
title: 'Báo cáo tổng kết dự án năm 2026',
sections: Array.from({ length: 5}, (_, i) => ({
label: `Mục ${i + 1}`,
body: 'Nội dung ngắn gọn cho từng mục trong báo cáo tổng kết, đủ ý nhưng không quá dài để vừa khung.',
})),
steps: Array.from({ length: 6}, (_, i) => ({ title: `Giai đoạn ${i + 1}`})),
members: [
{ name: 'Anh Khoa', role: 'Hình ảnh'},
{ name: 'Gia Hân', role: 'Tiếng Nhật'},
{ name: 'Cảnh Nguyễn', role: 'Kỹ thuật'},
{ name: 'Minh Anh', role: 'Kiểm tra'},
],
footer: '© Sorimachi Tech Group',
pageNumber: '3',
illustration: 'AI robot and laptop',
}
await checkBuilt('biên D: stress 5 mục + 6 bước + 4 thành viên', await build(edgeD), [
'Báo cáo tổng kết', 'Giai đoạn 6', 'Minh Anh',
])

console.log(`\n${pass} PASS, ${fail} FAIL`)
if (fail > 0) process.exitCode = 1
}

main().catch((err) => {
console.error(err)
process.exitCode = 1
})
