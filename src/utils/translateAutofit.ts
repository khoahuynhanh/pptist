// Cân chỉnh chữ sau khi dịch (chống tràn khung / tràn canvas).
//
// Bối cảnh: chữ tiếng Nhật thường dài hơn tiếng Việt gốc nên sau khi dịch,
// hộp chữ cố định có thể bị tràn, hộp chữ tự co chiều cao có thể dài tới
// mức chạy khỏi mép dưới slide, bảng có thể cao lên quá slide.
//
// Cách đo: dùng div ẩn ngoài màn hình như designQA.measureTextOverflow
// (cùng width/height, padding, font, line-height với phần tử thật) rồi so
// scrollHeight với clientHeight. Cách này đo được cho MỌI slide (kể cả
// slide chưa mở — không có DOM thật trên canvas), khác với
// textAutofit.autofitTextContent vốn cần khung DOM thật đang hiển thị.
//
// Giới hạn:
// - Chỉ thu nhỏ, không bao giờ phóng to; dừng ở 60% cỡ gốc (sàn chung của
//   tính năng autofit #6). Nếu tới sàn mà vẫn tràn thì giữ cỡ đó, không cắt
//   chữ, không đổi khung — caller báo lại cho user.
// - Chữ DỌC (vertical) không đo được bằng scrollHeight nên bỏ qua.
// - Chỉ chỉnh cỡ chữ (font-size inline trong HTML) và line-height của đúng
//   element bị tràn — không đổi vị trí, kích thước khung hay layout.

import { scaleContentFontSize, AUTOFIT_MIN_SCALE } from '@/utils/textAutofit'
import type { TableCell } from '@/types/slides'

const OVERFLOW_TOLERANCE_PX = 1
const MAX_ROUNDS = 12
const MAX_SHRINK_PER_ROUND = 0.8
const MIN_LINE_HEIGHT = 1.0
const LINE_HEIGHT_STEP = 0.1
// Cỡ chữ mặc định của ô bảng (xem getTextStyle trong TableElement/utils.ts)
const TABLE_CELL_DEFAULT_FONT_SIZE = 14

export interface FitResult {
  // HTML nội dung sau khi co (bằng nội dung gốc nếu không cần co)
  content: string
  // line-height mới (chỉ có khi đã giảm line-height)
  lineHeight?: number
  // true khi đã thu nhỏ chữ hoặc line-height
  fitted: boolean
  // true khi đã chạm sàn 60% mà vẫn còn tràn
  minScaleReached: boolean
}

export interface BoxMeasureOpts {
  width: number
  // Chiều cao khung (chỉ dùng cho hộp cố định chiều cao / chữ trong shape)
  height?: number
  // Khoảng cách mép trong [trên, phải, dưới, trái], mặc định [10,10,10,10]
  inset?: [number, number, number, number]
  fontFamily?: string
  lineHeight?: number
  wordSpace?: number
}

// Tạo div đo ẩn với đúng kích thước/font của phần tử thật.
const createMeasureDiv = (html: string, opts: BoxMeasureOpts): HTMLDivElement => {
  const inset = opts.inset ?? [10, 10, 10, 10]
  const div = document.createElement('div')
  div.innerHTML = html
  div.style.position = 'fixed'
  div.style.left = '-10000px'
  div.style.top = '0'
  div.style.visibility = 'hidden'
  div.style.pointerEvents = 'none'
  div.style.boxSizing = 'border-box'
  div.style.overflow = 'hidden'
  div.style.wordBreak = 'break-word'
  div.style.width = `${opts.width}px`
  if (opts.height !== undefined) div.style.height = `${opts.height}px`
  div.style.padding = `${inset[0]}px ${inset[1]}px ${inset[2]}px ${inset[3]}px`
  div.style.fontFamily = opts.fontFamily || 'inherit'
  div.style.lineHeight = `${opts.lineHeight ?? 1.5}`
  div.style.wordSpacing = `${opts.wordSpace ?? 0}px`
  return div
}

// Chiều cao nội dung thật của HTML ở chiều rộng cho trước (không giới hạn cao).
// Không đặt chiều cao cố định lên div đo: nếu đặt, scrollHeight sẽ trả về
// max(chiều cao nội dung, chiều cao khung) và làm sai phép đo với hộp tự cao.
const measureContentHeight = (html: string, opts: BoxMeasureOpts): number => {
  const { height: _ignoredHeight, ...rest } = opts
  const div = createMeasureDiv(html, rest)
  document.body.appendChild(div)
  try {
    return div.scrollHeight
  }
  finally {
    div.remove()
  }
}

// Số px tràn khỏi hộp cố định chiều cao (0 = vừa khung).
const measureBoxOverflow = (html: string, opts: BoxMeasureOpts & { height: number }): number => {
  const div = createMeasureDiv(html, opts)
  document.body.appendChild(div)
  try {
    const overflow = div.scrollHeight - div.clientHeight
    return overflow > OVERFLOW_TOLERANCE_PX ? overflow : 0
  }
  finally {
    div.remove()
  }
}

// Co chữ trong một hộp text (hộp chữ thường hoặc chữ trong shape) cho tới
// khi vừa khung và không chạy khỏi mép dưới slide.
//
// - fixedHeight=true: hộp có chiều cao cố định — tràn khi nội dung cao hơn
//   chiều cao hộp.
// - fixedHeight=false: hộp tự cao theo nội dung — tràn khi mép dưới nội dung
//   (top + chiều cao nội dung) vượt quá chiều cao slide.
// - top: vị trí trên của hộp trên slide; slideHeight: chiều cao slide.
export const fitTextBox = (
  content: string,
  opts: BoxMeasureOpts,
  top: number,
  slideHeight: number,
  fixedHeight: boolean,
): FitResult => {
  const notFitted: FitResult = { content, fitted: false, minScaleReached: false }
  if (!content.trim()) return notFitted

  const boxHeight = opts.height ?? 0
  const overflowOf = (html: string, lineHeight?: number): number => {
    const measureOpts = { ...opts, lineHeight: lineHeight ?? opts.lineHeight }
    if (fixedHeight) return measureBoxOverflow(html, { ...measureOpts, height: boxHeight })
    // Hộp tự cao: chỉ tính phần chạy khỏi mép dưới slide
    const contentHeight = measureContentHeight(html, measureOpts)
    const over = top + contentHeight - slideHeight
    return over > OVERFLOW_TOLERANCE_PX ? over : 0
  }

  if (overflowOf(content) <= 0) return notFitted

  // Giai đoạn 1: thu nhỏ cỡ chữ, mỗi vòng tối đa 20%, dừng ở 60% cỡ gốc.
  let scale = 1
  let bestContent = content
  let minScaleReached = false
  for (let round = 0; round < MAX_ROUNDS; round++) {
    const currentOverflow = overflowOf(bestContent)
    if (currentOverflow <= 0) break
    // Ước lượng tỉ lệ cần co từ độ tràn (giống textAutofit): chiều cao cần
    // có / chiều cao hiện tại.
    const currentHeight = fixedHeight
      ? boxHeight + currentOverflow
      : measureContentHeight(bestContent, opts)
    const available = fixedHeight ? boxHeight : slideHeight - top
    const ratio = available > 0 && currentHeight > 0 ? available / currentHeight : 1
    let nextScale = Math.max(scale * MAX_SHRINK_PER_ROUND, scale * ratio)
    nextScale = Math.min(nextScale, scale * 0.95)
    nextScale = Math.max(nextScale, AUTOFIT_MIN_SCALE)
    if (nextScale >= scale) break

    const candidate = scaleContentFontSize(content, nextScale)
    scale = nextScale
    bestContent = candidate
    if (scale <= AUTOFIT_MIN_SCALE) minScaleReached = true
    if (overflowOf(bestContent) <= 0) break
    if (minScaleReached) break
  }

  // Giai đoạn 2: đã tới sàn 60% mà vẫn tràn thì giảm line-height xuống tới 1.0.
  let lineHeight: number | undefined
  if (overflowOf(bestContent) > 0) {
    let lh = opts.lineHeight ?? 1.5
    while (lh > MIN_LINE_HEIGHT + 1e-9) {
      lh = Math.max(MIN_LINE_HEIGHT, Math.round((lh - LINE_HEIGHT_STEP) * 10) / 10)
      if (overflowOf(bestContent, lh) <= 0) {
        lineHeight = lh
        break
      }
    }
    // Giảm line-height mà vẫn tràn: giữ line-height nhỏ nhất đã thử (1.0)
    // để chữ gọn nhất có thể, và báo minScaleReached để caller nhắc user.
    if (lineHeight === undefined) lineHeight = MIN_LINE_HEIGHT
  }

  return {
    content: bestContent,
    lineHeight,
    fitted: bestContent !== content || lineHeight !== undefined,
    minScaleReached: minScaleReached && overflowOf(bestContent, lineHeight) > 0,
  }
}

// --- Bảng -----------------------------------------------------------------
// Hàng bảng có chiều cao tối thiểu (rowHeights / cellMinHeight) nhưng nội
// dung cao hơn sẽ làm hàng cao thêm (tr của HTML table coi height là tối
// thiểu) nên bảng có thể cao lên quá mép dưới slide. Đo bằng một bảng ẩn
// dựng đúng cấu trúc thật (table-layout fixed, đúng độ rộng cột, đúng
// padding/font/line-height của ô) rồi co cỡ chữ toàn bảng nếu vượt slide.

export interface FitTableResult {
  data: TableCell[][]
  fitted: boolean
  minScaleReached: boolean
}

const measureTableHeight = (
  data: TableCell[][],
  colWidths: number[],
  width: number,
  cellMinHeight: number,
  rowHeights?: number[],
): number => {
  const wrap = document.createElement('div')
  wrap.style.position = 'fixed'
  wrap.style.left = '-10000px'
  wrap.style.top = '0'
  wrap.style.visibility = 'hidden'
  wrap.style.pointerEvents = 'none'

  const table = document.createElement('table')
  table.style.width = `${width}px`
  table.style.tableLayout = 'fixed'
  table.style.borderCollapse = 'collapse'
  table.style.borderSpacing = '0'
  table.style.wordWrap = 'break-word'

  const colgroup = document.createElement('colgroup')
  for (const w of colWidths) {
    const col = document.createElement('col')
    col.style.width = `${w * width}px`
    colgroup.appendChild(col)
  }
  table.appendChild(colgroup)

  const tbody = document.createElement('tbody')
  data.forEach((rowCells, rowIndex) => {
    const tr = document.createElement('tr')
    const rowHeight = Math.max(rowHeights?.[rowIndex] || cellMinHeight, cellMinHeight)
    tr.style.height = `${rowHeight}px`
    for (const cell of rowCells) {
      const td = document.createElement('td')
      if (cell.colspan > 1) td.colSpan = cell.colspan
      if (cell.rowspan > 1) td.rowSpan = cell.rowspan
      const cellText = document.createElement('div')
      cellText.style.whiteSpace = 'pre-wrap'
      cellText.style.padding = '5px'
      cellText.style.lineHeight = '1.5'
      cellText.style.display = 'flex'
      cellText.style.flexDirection = 'column'
      cellText.style.fontSize = cell.style?.fontsize || `${TABLE_CELL_DEFAULT_FONT_SIZE}px`
      cellText.style.fontFamily = cell.style?.fontname || ''
      const content = document.createElement('div')
      content.innerHTML = cell.text
      cellText.appendChild(content)
      td.appendChild(cellText)
      tr.appendChild(td)
    }
    tbody.appendChild(tr)
  })
  table.appendChild(tbody)
  wrap.appendChild(table)
  document.body.appendChild(wrap)
  try {
    return table.offsetHeight
  }
  finally {
    wrap.remove()
  }
}

// Co chữ toàn bảng cho tới khi bảng vừa trong slide (mép dưới <= chiều cao
// slide). Co đều mọi ô theo cùng một tỉ lệ để bảng cân đối.
export const fitTableContent = (
  data: TableCell[][],
  colWidths: number[],
  width: number,
  cellMinHeight: number,
  rowHeights: number[] | undefined,
  top: number,
  slideHeight: number,
): FitTableResult => {
  const notFitted: FitTableResult = { data, fitted: false, minScaleReached: false }
  if (!data.length) return notFitted

  const scaleData = (scale: number): TableCell[][] =>
    data.map(row => row.map(cell => ({
      ...cell,
      text: scaleContentFontSize(cell.text, scale, false, TABLE_CELL_DEFAULT_FONT_SIZE),
    })))

  const over = (d: TableCell[][]): number => {
    const h = measureTableHeight(d, colWidths, width, cellMinHeight, rowHeights)
    const excess = top + h - slideHeight
    return excess > OVERFLOW_TOLERANCE_PX ? excess : 0
  }

  if (over(data) <= 0) return notFitted

  let scale = 1
  let bestData = data
  let minScaleReached = false
  for (let round = 0; round < MAX_ROUNDS; round++) {
    const currentOver = over(bestData)
    if (currentOver <= 0) break
    const totalHeight = measureTableHeight(bestData, colWidths, width, cellMinHeight, rowHeights)
    const available = slideHeight - top
    const ratio = totalHeight > 0 && available > 0 ? available / totalHeight : 1
    let nextScale = Math.max(scale * MAX_SHRINK_PER_ROUND, scale * ratio)
    nextScale = Math.min(nextScale, scale * 0.95)
    nextScale = Math.max(nextScale, AUTOFIT_MIN_SCALE)
    if (nextScale >= scale) break

    const candidate = scaleData(nextScale)
    scale = nextScale
    bestData = candidate
    if (scale <= AUTOFIT_MIN_SCALE) minScaleReached = true
    if (over(bestData) <= 0) break
    if (minScaleReached) break
  }

  return {
    data: bestData,
    fitted: bestData !== data,
    minScaleReached: minScaleReached && over(bestData) > 0,
  }
}
