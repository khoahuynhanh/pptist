// Helper cho panel chọn nhiều (MultiStylePanel): trích giá trị CHUNG từ các
// phần tử đang chọn. Quy tắc hiển thị: tất cả cùng một giá trị thì hiện giá
// trị đó; khác nhau (hoặc không trích được) thì trả undefined để panel hiện
// trống, thay vì ép hiển thị một giá trị sai.

import type { PPTElement } from '@/types/slides'
import { defaultRichTextAttrs } from '@/utils/prosemirror/utils'

// Cỡ chữ mặc định khi hộp không có mark cỡ chữ — cùng mặc định với
// getTextAttrs (_defaultAttrs.fontsize) trong utils/prosemirror/utils.ts;
// panel chọn 1 hiện 16px nhờ fallback này, panel chọn nhiều trước đây không
// có fallback nên hiện trống.
const DEFAULT_FONT_SIZE = defaultRichTextAttrs.fontsize // '16px'

// Trích cỡ chữ (px) + tên font HIỆU DỤNG của từng đoạn chữ trong HTML: cỡ/
// font của 1 đoạn = mark gần nhất trên chính nó/tổ tiên (kể cả cỡ ở cấp
// đoạn <p style="font-size: ...">), không có mark thì dùng mặc định (cỡ
// 16px, font defaultFontName của hộp). Nhờ đó:
// - Hộp tạo trong app (nội dung <p>chữ</p>, không có mark) vẫn ra đúng giá
//   trị hiển thị thật (16px + font mặc định) thay vì trống.
// - Mark luôn thắng default: hộp có mark font "Noto Sans JP" nhưng
//   defaultFontName là "Calibri" thì chỉ ra "Noto Sans JP" (trước đây gộp
//   cả hai thành 2 ứng viên nên hiện trống).
// - Hộp có 1 phần mark 20px + 1 phần không mark (hiển thị 16px) thì ra cả
//   hai cỡ -> panel hiện trống (đúng: hộp đang lẫn 2 cỡ).
export function effectiveTextStyles(content: string, defaultFontName: string): { sizes: Set<string>, families: Set<string> } {
  const sizes = new Set<string>()
  const families = new Set<string>()
  if (!content) return { sizes, families }

  const doc = new DOMParser().parseFromString(content, 'text/html')
  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT)
  let node: Text | null
  while ((node = walker.nextNode() as Text | null)) {
    if (!node.textContent || !node.textContent.trim()) continue
    let size: string | undefined
    let family: string | undefined
    let parent: Element | null = node.parentElement
    while (parent) {
      const style = parent.getAttribute('style') || ''
      if (size === undefined) {
        const m = /font-size\s*:\s*([\d.]+)\s*(px|pt)/i.exec(style)
        if (m) {
          // pt (nội dung chưa qua bước đổi pt->px lúc nhập) đổi ra px như
          // convertTextContent trong useImport.ts (96/72, làm tròn xuống)
          size = m[2].toLowerCase() === 'pt'
            ? `${Math.floor(parseFloat(m[1]) * 96 / 72)}px`
            : `${parseFloat(m[1])}px`
        }
      }
      if (family === undefined) {
        const m = /font-family\s*:\s*([^;]+)/i.exec(style)
        if (m) {
          // Lấy họ đầu tiên (bỏ fallback sau dấu phẩy), bỏ dấu ngoặc bao quanh
          // (DOMParser đã giải mã &quot; thành " thật nên cắt đúng họ)
          family = m[1].split(',')[0].trim().replace(/^[\"']|[\"']$/g, '')
        }
      }
      if (size !== undefined && family !== undefined) break
      parent = parent.parentElement
    }
    sizes.add(size ?? DEFAULT_FONT_SIZE)
    if (family) families.add(family)
    else if (defaultFontName) families.add(defaultFontName)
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
