import type { PPTElement } from '@/types/slides'

// Token dùng trong nội dung chữ của phần tử master (Slide Master giống PowerPoint).
// Khi master được áp lên từng slide, các token này được thay bằng giá trị thật của slide đó.
export const MASTER_PAGE_TOKEN = '{{page}}'
export const MASTER_TOTAL_TOKEN = '{{total}}'
export const MASTER_DATE_TOKEN = '{{date}}'

const replaceTokens = (text: string, pageIndex: number, totalSlides: number, dateStr: string): string => {
  // Dùng split/join thay cho replace/regex để thay TẤT CẢ lần xuất hiện
  // mà không lo ký tự đặc biệt trong token.
  return text
    .split(MASTER_PAGE_TOKEN).join(String(pageIndex + 1))
    .split(MASTER_TOTAL_TOKEN).join(String(totalSlides))
    .split(MASTER_DATE_TOKEN).join(dateStr)
}

/**
 * Trả về bản sao của mảng phần tử master, đã thay token trong nội dung chữ
 * theo slide đích (số thứ tự, tổng số slide, ngày hôm nay).
 * - Phần tử text: thay trong `content` (chuỗi HTML).
 * - Phần tử shape: thay trong `text.content` nếu có.
 * - Các loại phần tử khác giữ nguyên (chỉ clone).
 * Không sửa mảng gốc.
 */
export const resolveMasterElements = (elements: PPTElement[], pageIndex: number, totalSlides: number): PPTElement[] => {
  if (!elements || !elements.length) return []

  const dateStr = new Date().toLocaleDateString('vi-VN')

  return elements.map(el => {
    const cloned = JSON.parse(JSON.stringify(el)) as PPTElement

    if (cloned.type === 'text' && typeof cloned.content === 'string') {
      cloned.content = replaceTokens(cloned.content, pageIndex, totalSlides, dateStr)
    }
    else if (cloned.type === 'shape' && cloned.text && typeof cloned.text.content === 'string') {
      cloned.text.content = replaceTokens(cloned.text.content, pageIndex, totalSlides, dateStr)
    }

    return cloned
  })
}
