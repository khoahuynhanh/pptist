import type { PPTElement, PPTImageElement, PPTTextElement, Slide } from '@/types/slides'

// Gợi ý bố cục theo luật (không dùng AI): chỉ đổi vị trí và kích thước,
// không đổi nội dung, màu sắc hay ảnh. Mọi vị trí đều nằm trong slide và
// các phần tử được xếp không chồng lên nhau (trừ phần tử vốn đã chồng
// từ trước mà gợi ý không đụng tới, ví dụ hình nền trang trí).

export type LayoutPlacementKind = 'title' | 'text' | 'image'

export interface LayoutPlacement {
  elementId: string
  kind: LayoutPlacementKind
  left: number
  top: number
  width: number
  height: number
}

export interface LayoutSuggestion {
  id: string
  name: string
  description: string
  placements: LayoutPlacement[]
}

export interface LayoutSuggestSize {
  width: number
  height: number
}

const MARGIN = 60
const GAP = 24
const TEXT_GAP = 16

interface Rect {
  x: number
  y: number
  w: number
  h: number
}

interface Classified {
  title: PPTTextElement | null
  bodies: PPTTextElement[]
  images: PPTImageElement[]
}

const round = (value: number) => Math.round(value)

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

// Cỡ chữ lớn nhất trong nội dung HTML của phần tử text
const getMaxFontSize = (content: string): number => {
  const fontSizeRegex = /font-size\s*:\s*([\d.]+)px/gi
  let max = 0
  let match: RegExpExecArray | null
  while ((match = fontSizeRegex.exec(content)) !== null) {
    max = Math.max(max, parseFloat(match[1]) || 0)
  }
  return max
}

// Phân loại phần tử trên slide. Chỉ chữ và ảnh được sắp xếp lại:
// - phần tử bị khóa hoặc nằm trong nhóm thì giữ nguyên (tránh phá nhóm)
// - hình khối, biểu đồ, bảng, đường kẻ, video... giữ nguyên vị trí
const classifyElements = (slide: Slide): Classified => {
  const texts: PPTTextElement[] = []
  const images: PPTImageElement[] = []
  for (const el of slide.elements) {
    if (el.lock || el.groupId) continue
    if (el.type === 'text') texts.push(el)
    else if (el.type === 'image') images.push(el)
  }

  const byPosition = (a: PPTElement, b: PPTElement) => a.top - b.top || a.left - b.left
  texts.sort(byPosition)
  images.sort(byPosition)

  let title: PPTTextElement | null = null
  const typedTitle = texts.find(el => el.textType === 'title')
  if (typedTitle) title = typedTitle
  else if (texts.length) {
    // Không có textType thì lấy phần tử text có cỡ chữ lớn nhất;
    // hòa nhau thì lấy phần tử nằm cao nhất (đã xếp theo top trước)
    let best = texts[0]
    let bestSize = getMaxFontSize(best.content)
    for (const el of texts) {
      const size = getMaxFontSize(el.content)
      if (size > bestSize) {
        best = el
        bestSize = size
      }
    }
    title = best
  }

  const bodies = texts.filter(el => el !== title)
  return { title, bodies, images }
}

// Chia chiều cao cho một cột chữ: giữ chiều cao gốc, co đều khi thiếu chỗ
const fitStackHeights = (heights: number[], available: number, gap: number): number[] => {
  const count = heights.length
  if (!count) return []
  const totalGap = gap * (count - 1)
  const total = heights.reduce((sum, height) => sum + height, 0)
  if (total + totalGap <= available) return heights
  const scale = Math.max(0, (available - totalGap) / total)
  return heights.map(height => Math.max(24, round(height * scale)))
}

// Xếp các khối chữ chồng dọc trong một vùng, không tràn khỏi vùng
const stackTexts = (texts: PPTTextElement[], zone: Rect, gap = TEXT_GAP): LayoutPlacement[] => {
  if (!texts.length || zone.h <= 0 || zone.w <= 0) return []
  const heights = fitStackHeights(texts.map(el => Math.max(24, el.height || 60)), zone.h, gap)
  const placements: LayoutPlacement[] = []
  let y = zone.y
  texts.forEach((el, index) => {
    const height = Math.min(heights[index], zone.y + zone.h - y)
    if (height <= 0) return
    placements.push({ elementId: el.id, kind: 'text', left: round(zone.x), top: round(y), width: round(zone.w), height: round(height) })
    y += height + gap
  })
  return placements
}

const placeTitle = (title: PPTTextElement, zone: Rect): LayoutPlacement => {
  const height = clamp(title.height || 80, 48, zone.h)
  return { elementId: title.id, kind: 'title', left: round(zone.x), top: round(zone.y), width: round(zone.w), height: round(height) }
}

// Đặt ảnh vừa trong vùng, giữ nguyên tỉ lệ gốc, căn giữa vùng
const placeImage = (img: PPTImageElement, zone: Rect): LayoutPlacement => {
  const ratio = img.width > 0 && img.height > 0 ? img.width / img.height : 16 / 9
  let width = zone.w
  let height = width / ratio
  if (height > zone.h) {
    height = zone.h
    width = height * ratio
  }
  return {
    elementId: img.id,
    kind: 'image',
    left: round(zone.x + (zone.w - width) / 2),
    top: round(zone.y + (zone.h - height) / 2),
    width: round(width),
    height: round(height),
  }
}

// Xếp ảnh thành lưới đều nhau trong một vùng
const gridImages = (images: PPTImageElement[], zone: Rect, cols: number): LayoutPlacement[] => {
  if (!images.length || zone.w <= 0 || zone.h <= 0) return []
  const columns = clamp(cols, 1, images.length)
  const rows = Math.ceil(images.length / columns)
  const cellW = (zone.w - GAP * (columns - 1)) / columns
  const cellH = (zone.h - GAP * (rows - 1)) / rows
  return images.map((img, index) => {
    const col = index % columns
    const row = Math.floor(index / columns)
    return placeImage(img, { x: zone.x + col * (cellW + GAP), y: zone.y + row * (cellH + GAP), w: cellW, h: cellH })
  })
}

// Xếp ảnh thành một hàng ngang trong một vùng
const rowImages = (images: PPTImageElement[], zone: Rect): LayoutPlacement[] => {
  return gridImages(images, zone, images.length)
}

interface Frame {
  x0: number
  y0: number
  y1: number
  contentW: number
  contentH: number
  titleH: number
}

const makeFrame = (size: LayoutSuggestSize): Frame => {
  const contentW = size.width - MARGIN * 2
  const contentH = size.height - MARGIN * 2
  return {
    x0: MARGIN,
    y0: MARGIN,
    y1: size.height - MARGIN,
    contentW,
    contentH,
    titleH: clamp(round(size.height * 0.16), 64, 110),
  }
}

// Tiêu đề trên, chữ trái – ảnh phải
const layoutTextLeftImageRight = (c: Classified, size: LayoutSuggestSize): LayoutSuggestion => {
  const f = makeFrame(size)
  const placements: LayoutPlacement[] = []
  let bodyY = f.y0
  if (c.title) {
    placements.push(placeTitle(c.title, { x: f.x0, y: f.y0, w: f.contentW, h: f.titleH }))
    bodyY = f.y0 + f.titleH + 20
  }
  const bodyH = f.y1 - bodyY
  const halfW = (f.contentW - GAP) / 2
  if (c.bodies.length) {
    placements.push(...stackTexts(c.bodies, { x: f.x0, y: bodyY, w: halfW, h: bodyH }))
  }
  if (c.images.length) {
    const imgZone = c.bodies.length
      ? { x: f.x0 + halfW + GAP, y: bodyY, w: halfW, h: bodyH }
      : { x: f.x0, y: bodyY, w: f.contentW, h: bodyH }
    placements.push(...gridImages(c.images, imgZone, c.images.length <= 2 ? 1 : 2))
  }
  return {
    id: 'text-left-image-right',
    name: 'Tiêu đề trên, chữ trái – ảnh phải',
    description: 'Tiêu đề full-width trên cùng, nội dung nửa trái, ảnh nửa phải.',
    placements,
  }
}

// Ảnh trái, chữ phải
const layoutImageLeftTextRight = (c: Classified, size: LayoutSuggestSize): LayoutSuggestion => {
  const f = makeFrame(size)
  const placements: LayoutPlacement[] = []
  const halfW = (f.contentW - GAP) / 2
  const rightX = f.x0 + halfW + GAP
  if (c.images.length) {
    placements.push(...gridImages(c.images, { x: f.x0, y: f.y0, w: halfW, h: f.contentH }, c.images.length <= 2 ? 1 : 2))
  }
  let textY = f.y0
  if (c.title) {
    placements.push(placeTitle(c.title, { x: rightX, y: f.y0, w: halfW, h: f.titleH }))
    textY = f.y0 + f.titleH + 20
  }
  if (c.bodies.length) {
    placements.push(...stackTexts(c.bodies, { x: rightX, y: textY, w: halfW, h: f.y1 - textY }))
  }
  return {
    id: 'image-left-text-right',
    name: 'Ảnh trái, chữ phải',
    description: 'Ảnh chiếm nửa trái, tiêu đề và nội dung xếp ở nửa phải.',
    placements,
  }
}

// Tiêu đề trên, nội dung giữa, ảnh xếp hàng ngang dưới cùng
const layoutTitleTopImagesBottom = (c: Classified, size: LayoutSuggestSize): LayoutSuggestion => {
  const f = makeFrame(size)
  const placements: LayoutPlacement[] = []
  let bodyY = f.y0
  if (c.title) {
    placements.push(placeTitle(c.title, { x: f.x0, y: f.y0, w: f.contentW, h: f.titleH }))
    bodyY = f.y0 + f.titleH + 20
  }
  const remaining = f.y1 - bodyY
  const imgH = c.images.length ? clamp(round(remaining * 0.38), 120, remaining) : 0
  const bodyH = c.images.length ? remaining - imgH - GAP : remaining
  if (c.bodies.length && bodyH > 0) {
    placements.push(...stackTexts(c.bodies, { x: f.x0, y: bodyY, w: f.contentW, h: bodyH }))
  }
  if (c.images.length) {
    const imgY = c.bodies.length ? bodyY + bodyH + GAP : bodyY
    const zoneH = c.bodies.length ? imgH : remaining
    placements.push(...rowImages(c.images, { x: f.x0, y: imgY, w: f.contentW, h: zoneH }))
  }
  return {
    id: 'title-top-images-bottom',
    name: 'Tiêu đề trên, ảnh hàng ngang dưới',
    description: 'Tiêu đề trên cùng, nội dung full-width ở giữa, ảnh xếp hàng ngang dưới cùng.',
    placements,
  }
}

// Chỉ chữ: tiêu đề trên, nội dung xếp dọc dưới
const layoutTextStacked = (c: Classified, size: LayoutSuggestSize): LayoutSuggestion => {
  const f = makeFrame(size)
  const placements: LayoutPlacement[] = []
  let y = f.y0
  if (c.title) {
    placements.push(placeTitle(c.title, { x: f.x0, y: f.y0, w: f.contentW, h: f.titleH }))
    y = f.y0 + f.titleH + 20
  }
  if (c.bodies.length) {
    placements.push(...stackTexts(c.bodies, { x: f.x0, y, w: f.contentW, h: f.y1 - y }))
  }
  return {
    id: 'title-top-text-below',
    name: 'Tiêu đề trên, nội dung dưới',
    description: 'Tiêu đề full-width trên cùng, các khối nội dung xếp dọc bên dưới.',
    placements,
  }
}

// Chỉ chữ: tiêu đề trên, nội dung chia hai cột
const layoutTextTwoColumns = (c: Classified, size: LayoutSuggestSize): LayoutSuggestion => {
  const f = makeFrame(size)
  const placements: LayoutPlacement[] = []
  let y = f.y0
  if (c.title) {
    placements.push(placeTitle(c.title, { x: f.x0, y: f.y0, w: f.contentW, h: f.titleH }))
    y = f.y0 + f.titleH + 20
  }
  const halfW = (f.contentW - GAP) / 2
  const mid = Math.ceil(c.bodies.length / 2)
  placements.push(...stackTexts(c.bodies.slice(0, mid), { x: f.x0, y, w: halfW, h: f.y1 - y }))
  placements.push(...stackTexts(c.bodies.slice(mid), { x: f.x0 + halfW + GAP, y, w: halfW, h: f.y1 - y }))
  return {
    id: 'text-two-columns',
    name: 'Tiêu đề trên, nội dung hai cột',
    description: 'Tiêu đề trên cùng, nội dung chia đều hai cột trái – phải.',
    placements,
  }
}

// Chỉ chữ: tiêu đề cột trái, nội dung cột phải
const layoutTitleLeftTextRight = (c: Classified, size: LayoutSuggestSize): LayoutSuggestion => {
  const f = makeFrame(size)
  const placements: LayoutPlacement[] = []
  const leftW = round(f.contentW * 0.35)
  if (c.title) {
    const height = clamp(c.title.height || 80, 48, f.contentH)
    placements.push({
      elementId: c.title.id,
      kind: 'title',
      left: f.x0,
      top: round(f.y0 + (f.contentH - height) / 2),
      width: leftW,
      height: round(height),
    })
  }
  if (c.bodies.length) {
    placements.push(...stackTexts(c.bodies, { x: f.x0 + leftW + GAP, y: f.y0, w: f.contentW - leftW - GAP, h: f.contentH }))
  }
  return {
    id: 'title-left-text-right',
    name: 'Tiêu đề trái, nội dung phải',
    description: 'Tiêu đề ở cột trái, nội dung chiếm phần phải của slide.',
    placements,
  }
}

// Chỉ có tiêu đề: tiêu đề căn giữa slide
const layoutTitleCentered = (c: Classified, size: LayoutSuggestSize): LayoutSuggestion => {
  const f = makeFrame(size)
  const placements: LayoutPlacement[] = []
  if (c.title) {
    const height = clamp(c.title.height || 80, 48, f.contentH)
    placements.push({
      elementId: c.title.id,
      kind: 'title',
      left: f.x0,
      top: round(f.y0 + (f.contentH - height) / 2),
      width: f.contentW,
      height: round(height),
    })
  }
  return {
    id: 'title-centered',
    name: 'Tiêu đề giữa slide',
    description: 'Tiêu đề căn giữa slide theo chiều dọc.',
    placements,
  }
}

// Chỉ có nội dung, không tiêu đề: nội dung căn giữa slide
const layoutTextCentered = (c: Classified, size: LayoutSuggestSize): LayoutSuggestion => {
  const f = makeFrame(size)
  const placements: LayoutPlacement[] = []
  if (c.bodies.length) {
    const heights = fitStackHeights(c.bodies.map(el => Math.max(24, el.height || 60)), f.contentH, TEXT_GAP)
    const totalH = heights.reduce((sum, height) => sum + height, 0) + TEXT_GAP * (heights.length - 1)
    const startY = f.y0 + Math.max(0, (f.contentH - totalH) / 2)
    placements.push(...stackTexts(c.bodies, { x: f.x0, y: round(startY), w: f.contentW, h: f.y1 - round(startY) }))
  }
  return {
    id: 'text-centered',
    name: 'Nội dung giữa slide',
    description: 'Các khối nội dung xếp dọc và căn giữa slide.',
    placements,
  }
}

// Chỉ có ảnh: xếp lưới 2 cột
const layoutImagesGrid = (c: Classified, size: LayoutSuggestSize): LayoutSuggestion => {
  const f = makeFrame(size)
  return {
    id: 'images-grid',
    name: 'Ảnh xếp lưới',
    description: 'Các ảnh xếp thành lưới đều nhau, không chồng lấn.',
    placements: gridImages(c.images, { x: f.x0, y: f.y0, w: f.contentW, h: f.contentH }, Math.min(2, c.images.length)),
  }
}

// Chỉ có ảnh: xếp hàng ngang
const layoutImagesRow = (c: Classified, size: LayoutSuggestSize): LayoutSuggestion => {
  const f = makeFrame(size)
  return {
    id: 'images-row',
    name: 'Ảnh xếp hàng ngang',
    description: 'Các ảnh xếp thành một hàng ngang đều nhau dưới cùng.',
    placements: rowImages(c.images, { x: f.x0, y: f.y0, w: f.contentW, h: f.contentH }),
  }
}

// Chỉ có ảnh: xếp dọc một cột
const layoutImagesColumn = (c: Classified, size: LayoutSuggestSize): LayoutSuggestion => {
  const f = makeFrame(size)
  return {
    id: 'images-column',
    name: 'Ảnh xếp dọc một cột',
    description: 'Các ảnh xếp chồng dọc thành một cột ở giữa slide.',
    placements: gridImages(c.images, { x: f.x0, y: f.y0, w: f.contentW, h: f.contentH }, 1),
  }
}

// Gợi ý 2–3 bố cục cho slide hiện tại, theo số lượng và loại phần tử đang có.
// Trả về mảng rỗng khi slide không có chữ hoặc ảnh để sắp xếp.
export const suggestLayouts = (slide: Slide, size: LayoutSuggestSize): LayoutSuggestion[] => {
  if (!slide || !slide.elements.length) return []
  if (!size || size.width < 240 || size.height < 135) return []

  const classified = classifyElements(slide)
  const movableCount = (classified.title ? 1 : 0) + classified.bodies.length + classified.images.length
  if (movableCount === 0) return []

  // Chỉ có ảnh, không có chữ
  if (classified.images.length > 0 && !classified.title && classified.bodies.length === 0) {
    return [
      layoutImagesGrid(classified, size),
      layoutImagesRow(classified, size),
      layoutImagesColumn(classified, size),
    ]
  }

  // Chỉ có chữ, không có ảnh
  if (classified.images.length === 0) {
    const suggestions = [layoutTextStacked(classified, size)]
    if (classified.title && classified.bodies.length === 0) {
      suggestions.push(layoutTitleCentered(classified, size))
    }
    else if (classified.bodies.length >= 2) {
      suggestions.push(layoutTextTwoColumns(classified, size))
    }
    else if (classified.title && classified.bodies.length === 1) {
      suggestions.push(layoutTitleLeftTextRight(classified, size))
    }
    else {
      suggestions.push(layoutTextCentered(classified, size))
    }
    return suggestions
  }

  // Có cả chữ và ảnh
  return [
    layoutTextLeftImageRight(classified, size),
    layoutImageLeftTextRight(classified, size),
    layoutTitleTopImagesBottom(classified, size),
  ]
}
