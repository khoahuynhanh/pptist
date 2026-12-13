import { storeToRefs } from 'pinia'
import { useSlidesStore } from '@/store'
import useHistorySnapshot from './useHistorySnapshot'
import message from '@/utils/message'
import type { PPTElement } from '@/types/slides'

// AI sửa thiết kế một chạm: áp một bộ quy tắc thiết kế lên slide hiện tại
// (hoặc toàn bài khi bấm giữ Alt): phối màu theo bảng màu chọn sẵn, căn
// lề đều, tiêu đề nổi bật, chữ dễ đọc, hình bo góc + bóng nhẹ. Chạy hoàn
// toàn tại máy, không cần key, không gọi mạng; bấm lại sẽ luân phiên sang
// bảng màu tiếp theo. Mọi thay đổi đều hoàn tác được bằng Ctrl+Z.
const PALETTES = [
  { name: 'Xanh lá tươi', bg: '#f4fbf2', title: '#14532d', body: '#334155', accent: '#16a34a', accent2: '#f59e0b' },
  { name: 'Xanh dương hiện đại', bg: '#eff6ff', title: '#1e3a8a', body: '#334155', accent: '#2563eb', accent2: '#06b6d4' },
  { name: 'Cam năng lượng', bg: '#fff7ed', title: '#7c2d12', body: '#44403c', accent: '#ea580c', accent2: '#facc15' },
  { name: 'Tím sáng tạo', bg: '#faf5ff', title: '#581c87', body: '#3f3f46', accent: '#9333ea', accent2: '#ec4899' },
  { name: 'Tối sang trọng', bg: '#111827', title: '#f9fafb', body: '#d1d5db', accent: '#84cc16', accent2: '#facc15' },
]

let paletteCursor = 0

const stripTags = (html: string): string => html.replace(/<[^>]+>/g, '').trim()

// Đổi màu/cỡ chữ trong HTML nội dung: gỡ style color/font-size cũ rồi bọc
// toàn bộ trong span mới, giữ nguyên đậm/nghiêng/gạch chân.
const restyleHtml = (html: string, color: string, fontSize?: number, accent = '#16a34a'): string => {
  const cleaned = html
    .replace(/color\s*:[^;"']+;?/gi, '')
    .replace(/font-size\s*:[^;"']+;?/gi, '')
  const size = fontSize ? `font-size:${fontSize}px;` : ''
  // Phân tích nội dung: số liệu và phần trăm là ý chính -> đậm, to, màu nhấn.
  // Câu đầu mỗi đoạn là ý chính -> đậm. Phần còn lại là phụ -> nhỏ, không đậm.
  let first = true
  const highlighted = cleaned.replace(/(\d[\d.,]*\s*(?:%|triệu|tỷ|nghìn|k|đ)?)/gi,
    `<strong style="color:${accent};font-size:1.25em">$1</strong>`)
  const paragraphed = highlighted.replace(/<p([^>]*)>(.*?)<\/p>/gi, (_m, attrs, inner) => {
    const plain = inner.replace(/<[^>]+>/g, '').trim()
    if (!plain) return `<p${attrs}>${inner}</p>`
    if (first) { first = false; return `<p${attrs}><strong>${inner}</strong></p>` }
    return `<p${attrs}><span style="font-size:0.92em">${inner}</span></p>`
  })
  return `<span style="color:${color};${size}">${paragraphed}</span>`
}

export default () => {
  const slidesStore = useSlidesStore()
  const { slides, slideIndex, viewportSize, viewportRatio } = storeToRefs(slidesStore)
  const { addHistorySnapshot } = useHistorySnapshot()

  const fixSlide = (index: number, palette: typeof PALETTES[number]) => {
    const slide = slides.value[index]
    if (!slide) return
    const W = viewportSize.value
    const H = viewportSize.value * viewportRatio.value
    const margin = Math.round(W * 0.055)
    const elements: PPTElement[] = JSON.parse(JSON.stringify(slide.elements || []))

    const texts = elements.filter(el => el.type === 'text' && stripTags((el as any).content || ''))
    // Tiêu đề = hộp chữ ở trên cùng, hoặc chữ ngắn nhất trong các hộp trên.
    const titleEl = [...texts].sort((a, b) => a.top - b.top)[0]

    for (const el of elements as any[]) {
      // Kéo mọi phần tử vào trong khung an toàn.
      el.left = Math.max(0, Math.min(el.left, W - Math.min(el.width, W)))
      el.top = Math.max(0, Math.min(el.top, H - Math.min(el.height, H)))
      if (el.width > W) el.width = W
      if (el.height > H) el.height = H

      if (el.type === 'text') {
        const isTitle = titleEl && el.id === titleEl.id
        const anyEl = el as any
        anyEl.defaultColor = isTitle ? palette.title : palette.body
        anyEl.content = restyleHtml(anyEl.content || '', isTitle ? palette.title : palette.body, isTitle ? 44 : 22, palette.accent)
        anyEl.lineHeight = isTitle ? 1.15 : 1.45
        anyEl.paragraphSpace = isTitle ? 6 : 10
        // Thiết kế lại bố cục, giữ nguyên nội dung:
        // tiêu đề trên cùng, nội dung dưới tiêu đề, căn lề đều.
        if (isTitle) { el.left = margin; el.top = Math.round(H * 0.08); el.width = W - margin * 2 }
        else { el.left = margin; if (el.top < H * 0.24) el.top = Math.round(H * 0.26); el.width = Math.min(el.width, W - margin * 2) }
      }
      else if (el.type === 'shape') {
        const anyEl = el as any
        // Chỉ đổi màu khối trang trí nhỏ; khối lớn làm nền giữ nguyên để
        // không phá bố cục người dùng đã dựng.
        if (el.width < W * 0.6 && el.height < H * 0.6) anyEl.fill = palette.accent
      }
      else if (el.type === 'image') {
        const anyEl = el as any
        anyEl.radius = Math.max(anyEl.radius || 0, 14)
        anyEl.shadow = anyEl.shadow || { h: 0, v: 6, blur: 16, color: 'rgba(0,0,0,0.25)' }
      }
    }

    slidesStore.updateSlide({
      elements,
      background: { type: 'solid', color: palette.bg } as any,
    }, slide.id)
  }

  const fixDesign = (allSlides = false) => {
    const palette = PALETTES[paletteCursor % PALETTES.length]
    paletteCursor++
    addHistorySnapshot()
    if (allSlides) slides.value.forEach((_, i) => fixSlide(i, palette))
    else fixSlide(slideIndex.value, palette)
    message.success(`Đã sửa thiết kế theo tông ${palette.name}${allSlides ? ' cho toàn bài' : ''} — bấm lại để đổi tông, Ctrl+Z để hoàn tác`)
  }

  return { fixDesign }
}
