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
import { buildSlideFromAnalysis, fitTextToBox, fontSizePx, measureTextWidthHeuristic, sanitizeAnalysis } from '../src/utils/imageToLayout'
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
  let lineW = 0
  for (const para of text.split('\n')) {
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
  check('ảnh/photo và shape vẫn đủ', built.elements.filter(e => e.type === 'image').length >= 8 && built.elements.filter(e => e.type === 'shape').length >= 10)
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

await runFixture('genki-slide1-gemini-v1.json')
await runFixture('genki-slide1-gemini-v2.json')
runUnits()

console.log(`\n${pass} PASS, ${fail} FAIL`)
process.exit(fail ? 1 : 0)
