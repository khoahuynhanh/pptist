// Helper cho panel chọn nhiều (MultiStylePanel): trích giá trị CHUNG từ các
// phần tử đang chọn. Quy tắc hiển thị: tất cả cùng một giá trị thì hiện giá
// trị đó; khác nhau (hoặc không trích được) thì trả undefined để panel hiện
// trống, thay vì ép hiển thị một giá trị sai.

import type { PPTElement } from '@/types/slides'

const FONT_SIZE_RE = /font-size\s*:\s*([\d.]+)px/gi
const FONT_FAMILY_RE = /font-family\s*:\s*([^;]+)/gi

// Trích cỡ chữ (px) + tên font từ HTML nội dung của hộp chữ. Các mark của
// ProseMirror serialize thành <span style="font-size: 15px; font-family: ...">,
// kể cả cỡ ở cấp đoạn <p style="font-size: ..."> cũng bắt được vì quét toàn
// bộ chuỗi HTML. Chỉ nhận px (đơn vị app dùng); pt bỏ qua.
export function extractTextStyles(content: string): { sizes: Set<string>, families: Set<string> } {
  const sizes = new Set<string>()
  const families = new Set<string>()
  if (!content) return { sizes, families }

  // Giải mã &quot; trước: thực thể này chứa dấu ';' nên regex [^;]+ sẽ cắt
  // cụt giá trị font-family ngay giữa chừng (VD "Meiryo" -> "&quot").
  const decoded = content.replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, '\'')
  for (const m of decoded.matchAll(FONT_SIZE_RE)) {
    sizes.add(`${parseFloat(m[1])}px`)
  }
  for (const m of decoded.matchAll(FONT_FAMILY_RE)) {
    // Lấy họ đầu tiên (bỏ fallback sau dấu phẩy), bỏ dấu ngoặc bao quanh
    const first = m[1].split(',')[0].trim().replace(/^[\"']|[\"']$/g, '')
    if (first) families.add(first)
  }
  return { sizes, families }
}

// Giá trị chung của 1 danh sách: tất cả bằng nhau (và khác undefined) thì trả
// giá trị đó, còn lại trả undefined (panel hiện trống).
export function commonValue<T>(values: (T | undefined)[]): T | undefined {
  if (!values.length) return undefined
  const first = values[0]
  if (first === undefined) return undefined
  return values.every(v => v === first) ? first : undefined
}

// Nội dung chữ HTML của 1 phần tử (hộp chữ hoặc shape có chữ), để trích
// kiểu chữ; loại khác trả chuỗi rỗng.
export function textContentOf(el: PPTElement): string {
  if (el.type === 'text') return el.content
  if (el.type === 'shape' && el.text?.content) return el.text.content
  return ''
}

// Font mặc định của hộp (dùng khi nội dung không có mark font-family).
export function defaultFontOf(el: PPTElement): string {
  if (el.type === 'text') return el.defaultFontName || ''
  if (el.type === 'shape' && el.text) return el.text.defaultFontName || ''
  return ''
}
