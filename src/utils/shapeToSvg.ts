// Tuần tự hóa shape thành file SVG độc lập (menu chuột phải "Lưu hình về PC").
// Sao y cách canvas render (ShapeElement/index.vue): cùng công thức fill,
// gradient, pattern, viền, bóng, xoay/lật — chỉ đổi CSS thành thuộc tính SVG
// tương đương. Hàm thuần, không đụng store.
import type { PPTShapeElement } from '@/types/slides'
import { updateShapePathData } from '@/utils/shapePath'
import { getPatternTileSize } from '@/utils/shapePatternCrop'

export interface ShapeSvgResult {
  svg: string
  /** true khi shape có chữ nhưng SVG v1 không kèm chữ (xem kế hoạch). */
  droppedText: boolean
}

export interface ShapeFragment {
  /** Nội dung <defs> (chưa bọc thẻ <defs>), id đã gắn prefix. */
  defs: string
  /** Fragment <g> của shape trong hệ tọa độ riêng (gốc ở góc trái-trên, px). */
  inner: string
}

const esc = (v: string): string =>
  v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

// Làm tròn số để chuỗi SVG gọn (path `d` giữ nguyên văn, không đụng vào).
export const fmt = (n: number): string => {
  if (!Number.isFinite(n)) return '0'
  return String(Math.round(n * 1000) / 1000)
}

// Render 1 shape thành fragment (defs + <g>) để gộp nhiều shape vào 1 file SVG.
// idPrefix gắn trước mọi id trong defs ('m0-', 'm1-', ...) để không trùng nhau
// khi gộp; prefix '' cho ra đúng id gốc nên đầu ra shapeToSvg không đổi.
export const renderShapeFragment = (el: PPTShapeElement, idPrefix = ''): ShapeFragment | null => {
  const width = el.width
  const height = el.height

  // Path công thức đã giải sẵn lúc insert/resize; gọi phòng hờ một lần
  // để chắc path khớp đúng kích thước hiện tại (rẻ, thuần túy).
  const resolved = updateShapePathData(el, width, height)
  const path = resolved ? resolved.path : el.path
  const viewBox: [number, number] = resolved ? resolved.viewBox : el.viewBox

  if (!(width > 0) || !(height > 0) || !path || !path.trim()) return null
  if (!(viewBox[0] > 0) || !(viewBox[1] > 0)) return null

  const gid = (id: string) => (idPrefix ? `${idPrefix}${id}` : id)

  let defs = ''

  // --- Fill: pattern > gradient > màu đơn sắc (useElementFill.ts) ---
  const hasPattern = !!el.pattern
  const hasGradient = !hasPattern && !!el.gradient && el.gradient.colors.length > 0
  const fill = hasPattern
    ? `url(#${gid('shape-pattern')})`
    : hasGradient
      ? `url(#${gid('shape-gradient')})`
      : (el.fill || 'none')

  if (hasGradient) {
    const g = el.gradient!
    const stops = g.colors
      .map(c => `<stop offset="${fmt(c.pos)}%" stop-color="${esc(c.color)}"/>`)
      .join('')
    if (g.type === 'linear') {
      defs += `<linearGradient id="${gid('shape-gradient')}" x1="0%" y1="0%" x2="100%" y2="0%" gradientTransform="rotate(${fmt(g.rotate ?? 0)},0.5,0.5)">${stops}</linearGradient>`
    } else {
      defs += `<radialGradient id="${gid('shape-gradient')}">${stops}</radialGradient>`
    }
  }

  if (hasPattern) {
    // Rect ảnh trong tile, đúng công thức PatternDefs.vue (true cover).
    const s = el.patternScale ?? 1
    const ox = el.patternOffsetX ?? 0
    const oy = el.patternOffsetY ?? 0
    const aspect = el.patternImageAspect ?? 0
    const hasAspect = width > 0 && height > 0 && aspect > 0 && Number.isFinite(aspect)
    const { tileW, tileH } = getPatternTileSize(width, height, aspect)
    const x0 = (1 - tileW) / 2
    const y0 = (1 - tileH) / 2
    const rx = s * x0 + 0.5 - 0.5 * s + ox
    const ry = s * y0 + 0.5 - 0.5 * s + oy
    defs += `<pattern id="${gid('shape-pattern')}" patternContentUnits="objectBoundingBox" patternUnits="objectBoundingBox" width="1" height="1"><image href="${esc(el.pattern!)}" x="${fmt(rx)}" y="${fmt(ry)}" width="${fmt(s * tileW)}" height="${fmt(s * tileH)}" preserveAspectRatio="${hasAspect ? 'none' : 'xMidYMid slice'}"/></pattern>`
  }

  // --- Viền (useElementOutline.ts + StrokeClipPath.vue) ---
  const outline = el.outline
  const outlineWidth = outline?.width ?? 0
  const outlineStyle = outline?.style || 'solid'
  const outlineColor = outline?.color || '#d14424'
  const outlinePosition = outline?.position || 'center'
  // Viền trong/ngoài: vẽ stroke gấp đôi rồi cắt một nửa bằng clip-path.
  const renderStrokeWidth = outlinePosition === 'center' ? outlineWidth : outlineWidth * 2
  const calcDashArray = (size: number): string => {
    if (outlineStyle === 'dashed') return size <= 6 ? `${fmt(size * 4.5)} ${fmt(size * 2)}` : `${fmt(size * 4)} ${fmt(size * 1.5)}`
    if (outlineStyle === 'dotted') return size <= 6 ? `${fmt(size * 1.8)} ${fmt(size * 1.6)}` : `${fmt(size * 1.5)} ${fmt(size * 1.2)}`
    return ''
  }
  const dashArray = calcDashArray(renderStrokeWidth)

  let clipAttr = ''
  if (outlineWidth > 0 && outlinePosition !== 'center') {
    if (outlinePosition === 'inside') {
      defs += `<clipPath id="${gid('stroke-clip')}"><path d="${esc(path)}"/></clipPath>`
    } else {
      defs += `<clipPath id="${gid('stroke-clip')}" clip-rule="evenodd"><rect x="-10000" y="-10000" width="20000" height="20000"/><path d="${esc(path)}"/></clipPath>`
    }
    clipAttr = ` clip-path="url(#${gid('stroke-clip')})"`
  }

  // --- Đổ bóng (useElementShadow.ts) ---
  // Đặt filter + opacity lên nhóm ngoài (không gian px của element) chứ không
  // lên <path> trong nhóm scale theo viewBox: drop-shadow của canvas tính bằng
  // px màn hình, để trong nhóm scale thì icon (viewBox 1000, element ~100px)
  // sẽ có bóng nhỏ hơn ~10 lần. Opacity cũng vậy — canvas đặt trên cả div
  // content nên bóng mờ theo cùng shape.
  let shadowFilterAttr = ''
  if (el.shadow) {
    const { h, v, blur, color } = el.shadow
    defs += `<filter id="${gid('shape-shadow')}" x="-50%" y="-50%" width="200%" height="200%"><feDropShadow dx="${fmt(h)}" dy="${fmt(v)}" stdDeviation="${fmt(blur)}" flood-color="${esc(color)}"/></filter>`
    shadowFilterAttr = ` filter="url(#${gid('shape-shadow')})"`
  }
  const opacityAttr = el.opacity !== undefined ? ` opacity="${fmt(el.opacity)}"` : ''

  const strokeAttr = outlineWidth > 0
    ? ` stroke="${esc(outlineColor)}" stroke-width="${fmt(renderStrokeWidth)}"${dashArray ? ` stroke-dasharray="${dashArray}"` : ''}`
    : ' stroke="none"'

  const pathEl = `<path d="${esc(path)}" fill="${esc(fill)}"${strokeAttr} stroke-linecap="butt" stroke-miterlimit="8" vector-effect="non-scaling-stroke"${clipAttr}/>`

  // Lồng transform đúng thứ tự canvas: xoay (wrapper) → lật (content) → scale theo viewBox.
  // Nhóm bóng/độ mờ nằm trong xoay, ngoài lật — đúng vị trí div content của canvas.
  let inner = `<g transform="scale(${fmt(width / viewBox[0])} ${fmt(height / viewBox[1])})">${pathEl}</g>`
  if (el.flipH || el.flipV) {
    const flip = el.flipH && el.flipV
      ? `translate(${fmt(width)} ${fmt(height)}) scale(-1 -1)`
      : el.flipH
        ? `translate(${fmt(width)} 0) scale(-1 1)`
        : `translate(0 ${fmt(height)}) scale(1 -1)`
    inner = `<g transform="${flip}">${inner}</g>`
  }
  if (shadowFilterAttr || opacityAttr) {
    inner = `<g${shadowFilterAttr}${opacityAttr}>${inner}</g>`
  }
  if (el.rotate) {
    inner = `<g transform="rotate(${fmt(el.rotate)} ${fmt(width / 2)} ${fmt(height / 2)})">${inner}</g>`
  }

  return { defs, inner }
}

export const shapeToSvg = (el: PPTShapeElement): ShapeSvgResult | null => {
  const width = el.width
  const height = el.height

  const fragment = renderShapeFragment(el)
  if (!fragment) return null
  const { defs, inner } = fragment

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${fmt(width)}" height="${fmt(height)}" viewBox="0 0 ${fmt(width)} ${fmt(height)}">${defs ? `<defs>${defs}</defs>` : ''}${inner}</svg>`

  // v1 bỏ chữ trong shape (chữ lưu dạng HTML ProseMirror, không phải dữ liệu SVG).
  const droppedText = !!(el.text?.content || '').replace(/<[^>]+>/g, '').trim()

  return { svg, droppedText }
}
