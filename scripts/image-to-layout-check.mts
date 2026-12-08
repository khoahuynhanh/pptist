// Kiểm tra hồi quy cho tính năng Ảnh → Layout (src/utils/imageToLayout.ts).
//
// Bối cảnh: Gemini trả ô chữ ôm sát nét chữ (cao ≈ chiều cao glyph) còn app
// cần hộp dòng (cao = cỡ chữ × 1.4 + padding), nên chữ to hơn hộp → tràn,
// bị kẹp, chồng lên nhau. Test này chạy logic dựng slide trên JSON Gemini
// THẬT của slide Genki 1 (fixtures/) và khẳng định sau khi sửa: mọi ô chữ
// đều vừa khung (chiều rộng 1 dòng vừa hộp, chiều cao số dòng vừa hộp),
// cỡ chữ nằm trong khoảng hợp lý so với slide gốc, không còn phần tử nào
// bị co xuống sàn autofit 10px.
//
// Chạy:
//   ./node_modules/.bin/esbuild scripts/image-to-layout-check.mts --bundle \
//     --platform=node --format=esm --outfile=/tmp/image-to-layout-check.mjs \
//     --alias:@=/home/hatch/workspace/pptist-src/src && node /tmp/image-to-layout-check.mjs
// (Đường dẫn alias là tuyệt đối theo repo local; sửa lại nếu clone ở chỗ khác.)
// Node không có document nên dùng measurer ước lượng theo độ rộng ký tự;
// kiểm chứng độ rộng thật bằng font hệ thống xem scripts/check-text-fit-pil.py.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { buildSlideFromAnalysis, correctGlyphHeightSize, fitTextToBox, fontSizePx, measureTextWidthHeuristic, sanitizeAnalysis } from '../src/utils/imageToLayout'
import type { LayoutAnalysis, SlideRect } from '../src/utils/imageToLayout'

const SLIDE = { width: 1280, height: 720 }
const SMALL_W = 1280
// Ảnh Genki 1: 1672×941, slide chiếm toàn khung → rect ảnh = toàn slide.
const PIC_RECT: SlideRect = { left: 0.34, top: 0, width: 1279.3, height: 720 }
const IMG_SIZE = { width: 1672, height: 941 }

let pass = 0
let fail = 0
const check = (name: string, ok: boolean, detail = '') => {
  if (ok) {
    pass++
    console.log(`  PASS ${name}`)
  }
  else {
    fail++
    console.log(`  FAIL ${name}${detail ? ` — ${detail}` : ''}`)
  }
}

// Đo độc lập bằng cùng measurer ước lượng mà code dùng trong Node: ngắt dòng
// theo chiều rộng hộp trừ padding 10px mỗi bên, chiều cao cần = số dòng × cỡ × 1.4.
const CJK_RE = /[\u3040-\u30ff\u4e00-\u9faf]/
const wrapCount = (text: string, fontSize: number, font: string, bold: boolean, maxW: number): number => {
  let lines = 1
  for (const para of text.split('\n')) {
    let lineW = 0
    for (const ch of para) {
      const w = measureTextWidthHeuristic(ch, fontSize, font, bold)
      if (lineW + w > maxW && lineW > 0) {
        lines++
        lineW = w
      }
      else lineW += w
    }
    lines++
  }
  return lines - 1
}

const loadFixture = (name: string): LayoutAnalysis => {
  // Chạy từ gốc repo (process.cwd()): scripts/fixtures/<name>
  const raw = readFileSync(join(process.cwd(), 'scripts', 'fixtures', name), 'utf8')
  return sanitizeAnalysis(JSON.parse(raw))
}

const runFixture = async (name: string) => {
  console.log(`\n== ${name} ==`)
  const analysis = loadFixture(name)
  const built = await buildSlideFromAnalysis(analysis, {
    picRect: PIC_RECT,
    slideSize: SLIDE,
    imgSize: IMG_SIZE,
    smallWidth: SMALL_W,
    cropImage: async () => 'data:image/png;base64,PLACEHOLDER',
    measureText: measureTextWidthHeuristic,
  })
  const texts = built.elements.filter(e => e.type === 'text') as Array<Extract<typeof built.elements[number], { type: 'text' }>>
  console.log(`  elements: ${built.elements.length}, text: ${texts.length}`)

  // content là HTML <p><span style="font-size: Npx; ...">TEXT</span></p> — parse ra.
  const unescapeHtml = (s: string) => s.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
  const parseEl = (el: (typeof texts)[number]) => {
    const fs = Number(/font-size:\s*([\d.]+)px/.exec(el.content)?.[1] ?? 0)
    const font = /font-family:\s*([^;]+)/.exec(el.content)?.[1]?.trim() ?? ''
    const bold = /font-weight:\s*700/.test(el.content)
    const paras = [...el.content.matchAll(/<span[^>]*>(.*?)<\/span>/g)].map(m => unescapeHtml(m[1]))
    return { fs, font, bold, text: paras.join('\n') }
  }

  for (const el of texts) {
    const { fs, font, bold, text: full } = parseEl(el)
    const availW = Math.max(10, el.width - 20)
    const availH = Math.max(10, el.height - 20)
    const oneLineW = measureTextWidthHeuristic(full, fs, font, bold)
    const isSingle = !full.includes('\n') && el.height <= fs * 1.9 + 20
    if (isSingle) {
      check(`1 dòng vừa rộng: "${full.slice(0, 28)}" (${Math.round(oneLineW)} ≤ ${Math.round(availW)} @ ${fs}px)`, oneLineW <= availW + 1, `rộng ${Math.round(oneLineW)} > ${Math.round(availW)}`)
      check(`hộp 1 dòng đủ cao: "${full.slice(0, 28)}" (${Math.round(el.height)} ≥ ${Math.round(fs * 1.4 + 20)})`, el.height >= fs * 1.4 + 20 - 1, `cao ${Math.round(el.height)} < ${Math.round(fs * 1.4 + 20)}`)
    }
    else {
      const n = wrapCount(full, fs, font, bold, availW)
      check(`nhiều dòng vừa cao: "${full.slice(0, 28)}" (${n} dòng × ${fs}px = ${Math.round(n * fs * 1.4)} ≤ ${Math.round(availH)})`, n * fs * 1.4 <= availH + 1, `${n} dòng cần ${Math.round(n * fs * 1.4)} > ${Math.round(availH)}`)
    }
    check(`cỡ chữ hợp lý: "${full.slice(0, 28)}" = ${fs}px`, fs >= 10 && fs <= 45, `${fs}px`)
  }

  const byText = (re: RegExp) => texts.find(t => re.test(parseEl(t).text))
  const title = byText(/GENKI/)
  const body = byText(/Ứng dụng AI/)
  if (title) {
    const fs = parseEl(title).fs
    check(`tiêu đề về đúng cỡ (~27-40px, gốc 39px)`, fs >= 27 && fs <= 40, `${fs}px`)
  }
  else check('tìm được tiêu đề', false)
  if (body) {
    const fs = parseEl(body).fs
    check(`body vừa khung không tràn (~11-16px, gốc 15px)`, fs >= 11 && fs <= 16, `${fs}px`)
  }
  else check('tìm được body', false)
  check('không phần tử nào bị co xuống sàn 10px do tràn', texts.every(t => parseEl(t).fs > 10))
  check('ảnh/photo và shape vẫn đủ', built.elements.filter(e => e.type === 'image').length >= 8 && built.elements.filter(e => e.type === 'shape').length >= 8)

  // --- Vòng 2: chữ phải căn đúng vị trí gốc, không tụt xuống (hộp nới
  // cao phải mọc đối xứng quanh tâm hộp cũ). Dải glyph của ô chữ: từ
  // top+10+fs*0.2 tới top+10+fs*1.2 (padding 10px + line-height 1.4).
  const glyphBand = (el: (typeof texts)[number]) => {
    const fs = parseEl(el).fs
    return { top: el.top + 10 + fs * 0.2, bottom: el.top + 10 + fs * 1.2, center: el.top + el.height / 2, fs }
  }
  const shapes = built.elements.filter(e => e.type === 'shape')
  const shapeUnder = (x: number, y: number) =>
    shapes.filter(s => x >= s.left && x <= s.left + s.width && y >= s.top && y <= s.top + s.height)
  // (a) Chữ trong chip 【Tổng quan】/【Mục tiêu】: tâm dải glyph trùng tâm
  // chip (±5px), dải glyph nằm trong chiều cao chip.
  for (const re of [/【Tổng quan】/, /【Mục tiêu】/]) {
    const chipText = byText(re)
    if (!chipText) { check(`tìm được chữ chip ${re}`, false); continue }
    const band = glyphBand(chipText)
    const cx = chipText.left + chipText.width / 2
    const chip = shapeUnder(cx, band.center)[0]
    if (!chip) { check(`tìm được chip cho chữ ${re}`, false); continue }
    const chipCenter = chip.top + chip.height / 2
    check(`chữ chip ${re} căn giữa chip (tâm ${Math.round(band.center)} ≈ ${Math.round(chipCenter)})`, Math.abs(band.center - chipCenter) <= 5, `lệch ${Math.round(band.center - chipCenter)}px`)
    check(`dải glyph chip ${re} trong chip (${Math.round(band.top)}-${Math.round(band.bottom)} trong ${Math.round(chip.top)}-${Math.round(chip.top + chip.height)})`, band.top >= chip.top - 2 && band.bottom <= chip.top + chip.height + 2, `glyph ${Math.round(band.top)}-${Math.round(band.bottom)}`)
  }
  // (b) Thẻ thành viên: tên không chồng lên chip chức vụ; chữ chức vụ nằm
  // trong chip; tên về đúng cỡ (hiệu chỉnh glyph-height 18 → ~26).
  const names = texts.filter(t => /Anh Khoa|Gia Hân|Cảnh Nguyễn/.test(parseEl(t).text))
  check('tìm đủ 3 tên thành viên', names.length === 3, `${names.length}`)
  for (const nm of names) {
    const fs = parseEl(nm).fs
    check(`tên "${parseEl(nm).text}" về đúng cỡ (~23-28px, gốc ~27px)`, fs >= 23 && fs <= 28, `${fs}px`)
    const band = glyphBand(nm)
    const cx = nm.left + nm.width / 2
    const below = shapes.filter(s => s.left <= cx && cx <= s.left + s.width && s.top >= band.bottom - 2 && s.top < band.bottom + 60)
    if (below.length) {
      const chipTop = Math.min(...below.map(s => s.top))
      check(`tên "${parseEl(nm).text}" không chồng chip chức vụ (glyph tới ${Math.round(band.bottom)}, chip từ ${Math.round(chipTop)})`, band.bottom <= chipTop + 2, `chồng ${Math.round(band.bottom - chipTop)}px`)
    }
  }
  const roles = texts.filter(t => /Phụ trách/.test(parseEl(t).text))
  check('tìm đủ 3 dòng chức vụ', roles.length === 3, `${roles.length}`)
  for (const role of roles) {
    const band = glyphBand(role)
    const cx = role.left + role.width / 2
    const chip = shapeUnder(cx, band.center)[0]
    if (!chip) { check(`tìm được chip cho "${parseEl(role).text.slice(0, 20)}"`, false); continue }
    check(`chữ chức vụ "${parseEl(role).text.slice(0, 20)}" nằm trong chip`, band.top >= chip.top - 2 && band.bottom <= chip.top + chip.height + 2, `glyph ${Math.round(band.top)}-${Math.round(band.bottom)} chip ${Math.round(chip.top)}-${Math.round(chip.top + chip.height)}`)
  }
  // (c) Footer: dải đáy phải sáng (không còn thanh xanh đặc) và chữ © đọc
  // được (tương phản với nền dưới nó ≥ 4.5); số trang trong slide.
  const copy = byText(/Sorimachi Tech Group/)
  if (copy) {
    const band = glyphBand(copy)
    const cx = copy.left + copy.width / 2
    const under = shapeUnder(cx, band.center)
    const fill = under.length ? (under[under.length - 1] as Extract<typeof built.elements[number], { type: 'shape' }>).fill : '#ffffff'
    const lum = (hex: string) => {
      const n = parseInt(hex.slice(1), 16)
      const ch = (v: number) => {
        const c = v / 255
        return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
      }
      return 0.2126 * ch((n >> 16) & 255) + 0.7152 * ch((n >> 8) & 255) + 0.0722 * ch(n & 255)
    }
    const cr = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
    const fg = /color:\s*(#[0-9a-fA-F]{6})/.exec(copy.content)?.[1] ?? '#333333'
    check(`footer sáng, chữ © đọc được (nền ${fill}, tương phản ${cr(lum(fg), lum(fill)).toFixed(1)})`, cr(lum(fg), lum(fill)) >= 4.5, `nền ${fill}`)
    check('chữ © trong slide', copy.top + copy.height <= 721, `bottom ${Math.round(copy.top + copy.height)}`)
  }
  else check('tìm được chữ © footer', false)
  const page = byText(/^1$/)
  if (page) check('số trang trong slide', page.left + page.width <= 1281 && page.top + page.height <= 721, `${Math.round(page.left + page.width)}x${Math.round(page.top + page.height)}`)
  // (d) Không còn chữ Nhật đầu slide bị cắt: chữ 2 dòng (nếu có) vừa hộp.
  const jp = byText(/誰かのために/)
  if (jp) {
    const { fs, text: full } = parseEl(jp)
    const availH = Math.max(10, jp.height - 20)
    const n = wrapCount(full, fs, 'Meiryo', false, Math.max(10, jp.width - 20))
    check(`chữ Nhật đầu slide vừa hộp (${n} dòng × ${fs}px)`, n * fs * 1.4 <= availH + 1, `${n} dòng cần ${Math.round(n * fs * 1.4)} > ${Math.round(availH)}`)
  }
  // (e) Không còn ảnh lồng nhau: không ảnh nào chứa ≥2 phần tử khác.
  const photos = built.elements.filter(e => e.type === 'image')
  const containsOther = photos.filter(p =>
    built.elements.filter(o => o !== p && o.left >= p.left - 1 && o.top >= p.top - 1 &&
      o.left + o.width <= p.left + p.width + 1 && o.top + o.height <= p.top + p.height + 1).length >= 2)
  check('không còn ảnh nền thẻ chứa phần tử con', containsOther.length === 0, `${containsOther.length} ảnh chứa`)
  // Mọi phần tử trong khung slide.
  check('mọi phần tử trong khung slide', built.elements.every(e => e.left >= -1 && e.top >= -1 && e.left + e.width <= 1282 && e.top + e.height <= 722))
}

// Hồi quy unit: fitTextToBox và fontSizePx giữ đúng hành vi cũ.
const runUnits = () => {
  console.log('\n== unit ==')
  // S/M/L giữ nguyên như trước (fallback cho JSON cũ).
  check('fontSizePx L=44', fontSizePx('L', 1280, 1280) === 44)
  check('fontSizePx M=28', fontSizePx('M', 1280, 1280) === 28)
  check('fontSizePx S=18', fontSizePx('S', 1280, 1280) === 18)
  check('fontSizePx số 13 giữ nguyên', fontSizePx(13, 1280, 1280) === 13)
  // Chữ 1 dòng to hơn hộp: co theo chiều rộng, nới cao hộp.
  const f1 = fitTextToBox('GENKI チーム – AI Genki Automation', 'Meiryo', 568, 26, 44, true, measureTextWidthHeuristic)
  check('1 dòng: co 44 → ≤ 36px', f1.fontSize <= 36 && f1.fontSize >= 28, `${f1.fontSize}px`)
  check('1 dòng: hộp nới ≥ cỡ×1.4+20', f1.height >= f1.fontSize * 1.4 + 20 - 1, `${f1.height}px`)
  // Chữ nhiều dòng: co theo chiều cao, giữ nguyên hộp (dùng đúng body thật 449 ký tự).
  const body = 'Ứng dụng AI tự động hóa quy trình tổng hợp hình ảnh và tạo báo cáo Genki hàng tháng. Xây dựng workflow ứng dụng AI để tự động tổng hợp hình ảnh, thông tin các sự kiện và hoạt động của công ty trong tháng. AI sẽ phân loại sự kiện, lựa chọn hình ảnh tiêu biểu, biên soạn nội dung tiếng Nhật và tự động tạo file PowerPoint theo phong cách Genki hiện có. Sau đó, người phụ trách chỉ cần kiểm tra, điều chỉnh và hoàn thiện báo cáo trước khi gửi giám đốc.'
  const f2 = fitTextToBox(body, 'Meiryo', 609, 117, 18, false, measureTextWidthHeuristic)
  check('nhiều dòng: co 18 → ≤ 15px', f2.fontSize <= 15 && f2.fontSize >= 10, `${f2.fontSize}px`)
  check('nhiều dòng: hộp giữ 117', f2.height === 117, `${f2.height}px`)
  // Hộp 1 dòng hẹp hơn cả chữ + padding (số trang "1" chỉ 13px): nới rộng.
  const f4 = fitTextToBox('1', 'Meiryo', 13, 14, 18, false, measureTextWidthHeuristic)
  check('hộp hẹp: nới rộng ≥ chữ + 20px', f4.width >= Math.ceil(measureTextWidthHeuristic('1', f4.fontSize, 'Meiryo', false)) + 20, `${f4.width}px`)
  // Chữ vừa hộp: không đổi.
  const f3 = fitTextToBox('Anh Khoa', 'Meiryo', 182, 22, 28, true, measureTextWidthHeuristic)
  check('chữ vừa: giữ 28px', f3.fontSize === 28, `${f3.fontSize}px`)
}

// Vòng 2: hộp nới cao phải giữ tâm nét chữ (mọc đối xứng quanh tâm hộp
// cũ), hiệu chỉnh cỡ glyph-height, chống nền tối nuốt chữ tối, bỏ ảnh
// nền thẻ chứa phần tử con.
const runUnits2 = async () => {
  console.log('\n== unit vòng 2 ==')
  // Hộp 1 dòng nới cao: tâm hộp giữ nguyên (top dời lên một nửa phần nới).
  const g1 = fitTextToBox('【Tổng quan】', 'Meiryo', 182, 17, 16, true, measureTextWidthHeuristic, { top: 131, left: 86 })
  const oldCenter = 131 + 17 / 2
  check('nới hộp giữ tâm (chip)', Math.abs(g1.top + g1.height / 2 - oldCenter) <= 1, `tâm ${g1.top + g1.height / 2} vs ${oldCenter}`)
  check('nới hộp không tụt top xuống', g1.top < 131, `top ${g1.top}`)
  // Chữ nhiều dòng co tới sàn mà vẫn tràn: nới cao hộp thay vì co tiếp.
  const jp2 = '誰かのために、次代の先頭に立つ\nAGRI NEXT！「加速し突破し 未来を築く」'
  const g2 = fitTextToBox(jp2, 'Meiryo', 315, 26, 12, false, measureTextWidthHeuristic, { top: 9, left: 937, slideHeight: 720 })
  check('nhiều dòng tràn: nới cao hộp thay vì co tới 10px', g2.height > 26 && g2.fontSize >= 10, `h=${g2.height} fs=${g2.fontSize}`)
  check('nhiều dòng tràn: hộp không vượt mép trên', g2.top >= 0, `top ${g2.top}`)
  // Hiệu chỉnh glyph-height: tên 18px trong hộp rộng → ~26px (cỡ em thật).
  const c1 = correctGlyphHeightSize('Anh Khoa', 'Roboto', 166, 20, 18, true, measureTextWidthHeuristic, false, true)
  check('hiệu chỉnh tên 18 → 24-28px', c1 >= 24 && c1 <= 28, `${c1}px`)
  // Không hiệu chỉnh khi chữ đã đúng cỡ (tiêu đề 28 trong hộp vừa).
  const c2 = correctGlyphHeightSize('GENKI チーム – AI Genki Automation', 'Meiryo', 568, 36, 28, true, measureTextWidthHeuristic, false, true)
  check('không hiệu chỉnh chữ đã đúng cỡ (tiêu đề giữ ~28-32)', c2 >= 28 && c2 <= 32, `${c2}px`)
  // Không hiệu chỉnh chữ trên panel nhỏ (chữ chip/tag).
  const c3 = correctGlyphHeightSize('Phụ trách hình ảnh', 'Roboto', 179, 13, 11, false, measureTextWidthHeuristic, true, true)
  check('không hiệu chỉnh chữ trên panel (giữ 11)', c3 === 11, `${c3}px`)
  // Tương phản: chữ đen trên nền xanh đặc → nền bị đưa về trắng.
  const dark = await buildSlideFromAnalysis(sanitizeAnalysis({
    background: '#ffffff',
    elements: [
      { type: 'shape', x: 0, y: 947, w: 1000, h: 53, fill: '#014fa5' },
      { type: 'text', x: 435, y: 965, w: 130, h: 18, text: '© Sorimachi Tech Group', fontSize: 12, color: '#000000' },
    ],
  })!, {
    picRect: PIC_RECT, slideSize: SLIDE, imgSize: IMG_SIZE, smallWidth: SMALL_W,
    cropImage: async () => 'data:image/png;base64,PLACEHOLDER', measureText: measureTextWidthHeuristic,
  })
  const strip = dark.elements.find(e => e.type === 'shape') as Extract<typeof dark.elements[number], { type: 'shape' }> | undefined
  check('nền tối nuốt chữ tối → đưa về trắng', strip?.fill === '#ffffff', `fill ${strip?.fill}`)
  // Ảnh nền thẻ chứa ≥2 phần tử con → bị bỏ, phần tử con giữ nguyên.
  const card = sanitizeAnalysis({
    background: '#ffffff',
    elements: [
      { type: 'photo', x: 31, y: 670, w: 284, h: 169, label: 'member card background' },
      { type: 'photo', x: 31, y: 680, w: 130, h: 145, label: 'avatar' },
      { type: 'text', x: 171, y: 743, w: 130, h: 28, text: 'Anh Khoa', fontSize: 18, bold: true },
    ],
  })!
  check('bỏ ảnh nền thẻ chứa phần tử con', card.elements.filter(e => e.type === 'photo').length === 1, `${card.elements.filter(e => e.type === 'photo').length} ảnh`)
  check('giữ lại avatar + tên trong thẻ', card.elements.some(e => e.type === 'text' && (e as { text?: string }).text === 'Anh Khoa'))
}

await runFixture('genki-slide1-gemini-v1.json')
await runFixture('genki-slide1-gemini-v2.json')
await runFixture('genki-slide1-gemini-v3.json')
runUnits()
await runUnits2()

console.log(`\n${pass} PASS, ${fail} FAIL`)
process.exit(fail ? 1 : 0)
