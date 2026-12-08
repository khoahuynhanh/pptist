// Tuần tự hóa 1 nhóm shape (hoặc nhiều shape đang chọn) thành 1 file SVG độc lập
// (menu chuột phải "Lưu hình về PC"). Tái dùng renderShapeFragment của shapeToSvg:
// mỗi thành viên giữ nguyên fill/gradient/pattern/viền/xoay/lật/bóng, đặt đúng
// vị trí tương đối trong khung bao chung của nhóm. Hàm thuần, không đụng store.
import { ElementTypes, type PPTElement, type PPTShapeElement } from '@/types/slides'
import { fmt, renderShapeFragment } from '@/utils/shapeToSvg'

export interface GroupSvgResult {
  svg: string
  /** true khi có thành viên mang chữ nhưng SVG v1 không kèm chữ. */
  droppedText: boolean
}

const hasText = (el: PPTShapeElement): boolean =>
  !!(el.text?.content || '').replace(/<[^>]+>/g, '').trim()

// Độ thò ra ngoài khung frame của 1 shape: viền ngoài, bóng, và các góc khi xoay
// đều có thể vượt ra ngoài frame; khung bao chung được nới thêm đúng phần thò
// ra lớn nhất để file SVG độc lập mở lên không bị cắt ở mép.
const shapeOverhang = (el: PPTShapeElement): { x: number; y: number } => {
  const outline = el.outline
  const ow = outline?.width ?? 0
  const pos = outline?.position || 'center'
  const outlineOverhang = pos === 'outside' ? ow : pos === 'center' ? ow / 2 : 0
  const shadow = el.shadow
  const shadowX = shadow ? Math.abs(shadow.h) + shadow.blur : 0
  const shadowY = shadow ? Math.abs(shadow.v) + shadow.blur : 0
  const deg = ((el.rotate || 0) * Math.PI) / 180
  const cos = Math.abs(Math.cos(deg))
  const sin = Math.abs(Math.sin(deg))
  const rotateX = (el.width * cos + el.height * sin - el.width) / 2
  const rotateY = (el.width * sin + el.height * cos - el.height) / 2
  return {
    x: Math.max(outlineOverhang, shadowX, rotateX),
    y: Math.max(outlineOverhang, shadowY, rotateY),
  }
}

export const groupToSvg = (elements: PPTElement[]): GroupSvgResult | null => {
  if (!elements || elements.length === 0) return null
  // Menu chỉ hiện khi mọi phần tử đang chọn đều là shape; serializer tự guard
  // để gọi trực tiếp cũng không tạo file sai.
  if (!elements.every(el => el.type === ElementTypes.SHAPE)) return null
  const shapes = elements as PPTShapeElement[]

  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  let marginX = 0
  let marginY = 0
  let droppedText = false
  const parts: { el: PPTShapeElement; defs: string; inner: string }[] = []

  shapes.forEach((el, i) => {
    const fragment = renderShapeFragment(el, `m${i}-`)
    if (!fragment) return
    parts.push({ el, defs: fragment.defs, inner: fragment.inner })
    minX = Math.min(minX, el.left)
    minY = Math.min(minY, el.top)
    maxX = Math.max(maxX, el.left + el.width)
    maxY = Math.max(maxY, el.top + el.height)
    const overhang = shapeOverhang(el)
    marginX = Math.max(marginX, overhang.x)
    marginY = Math.max(marginY, overhang.y)
    if (hasText(el)) droppedText = true
  })
  if (parts.length === 0) return null

  const bw = maxX - minX
  const bh = maxY - minY
  if (!(bw > 0) || !(bh > 0)) return null

  // Nới khung bao thêm margin mỗi phía để viền ngoài/bóng/góc xoay không bị cắt.
  const totalW = bw + marginX * 2
  const totalH = bh + marginY * 2
  const defs = parts.map(p => p.defs).join('')
  const inner = parts.map(p => {
    const dx = p.el.left - minX + marginX
    const dy = p.el.top - minY + marginY
    return `<g transform="translate(${fmt(dx)} ${fmt(dy)})">${p.inner}</g>`
  }).join('')

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${fmt(totalW)}" height="${fmt(totalH)}" viewBox="0 0 ${fmt(totalW)} ${fmt(totalH)}">${defs ? `<defs>${defs}</defs>` : ''}${inner}</svg>`

  return { svg, droppedText }
}
