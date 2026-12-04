import tinycolor from 'tinycolor2'
import { storeToRefs } from 'pinia'
import { EditorState } from 'prosemirror-state'
import { useSlidesStore } from '@/store'
import type { PPTElement, Slide, SlideTheme, TableCell } from '@/types/slides'
import message from '@/utils/message'
import useHistorySnapshot from '@/hooks/useHistorySnapshot'
import useSlideTheme from '@/hooks/useSlideTheme'
import { parseTableText, serializeTableText, tableSchema, updateTableCellTextAttrs } from '@/utils/prosemirror/table'

// Chuẩn hoá màu để so sánh (bỏ alpha): '#2563EB' và 'rgb(37, 99, 235)' đều -> 'rgb(37, 99, 235)'
const normColor = (color: string): string => tinycolor(color).setAlpha(1).toRgbString()

// Màu trung tính (đen/trắng/xám/trong suốt) không tính là màu nhấn
const isNeutralColor = (color: string): boolean => {
  const tc = tinycolor(color)
  if (tc.getAlpha() === 0) return true
  const { s, l } = tc.toHsl()
  return s < 0.08 || l < 0.08 || l > 0.95
}

// Đổi sang màu mới nhưng giữ nguyên alpha của màu gốc
const swapColor = (oldColor: string, newColor: string): string => {
  const alpha = tinycolor(oldColor).getAlpha()
  if (alpha === 1) return newColor
  return tinycolor(newColor).setAlpha(alpha).toRgbString()
}

// Đổi màu nếu khớp màu nguồn, trả về màu mới hoặc undefined
const trySwapColor = (color: string | undefined, sourceNorm: string | null, newColor: string): string | undefined => {
  if (!sourceNorm || !color) return undefined
  return normColor(color) === sourceNorm ? swapColor(color, newColor) : undefined
}

const plainTextLength = (html: string): number => html.replace(/<[^>]+>/g, '').replace(/\s*/g, '').length

// Regex màu chữ inline trong HTML: khớp 'color:' nhưng không đụng 'background-color:'/'border-color:'
const HTML_COLOR_RE = /(^|["';{\s])(background-|border-)?color:\s*([^;]+);/g

// Thay màu chữ inline trong HTML, trả về HTML mới + cờ có đổi hay không
const replaceHtmlColor = (html: string, sourceNorm: string, newColor: string): { html: string, changed: boolean } => {
  let changed = false
  const out = html.replace(HTML_COLOR_RE, (match, prefix, kind, color) => {
    if (kind) return match
    if (normColor(color) === sourceNorm) {
      changed = true
      return `${prefix}color: ${swapColor(color, newColor)};`
    }
    return match
  })
  return { html: out, changed }
}

// Chỉ đổi màu chữ nào đang dùng màu nguồn trong ô bảng (giữ nguyên các màu khác trong ô)
const replaceTableCellColor = (cell: TableCell, sourceNorm: string, newColor: string): boolean => {
  const doc = parseTableText(cell.text)
  const state = EditorState.create({ doc })
  const forecolor = tableSchema.marks.forecolor
  let tr = state.tr
  let changed = false
  doc.descendants((node, pos) => {
    if (!node.isText) return
    const mark = forecolor.isInSet(node.marks)
    const color = mark?.attrs.color as string | undefined
    if (color && normColor(color) === sourceNorm) {
      tr = tr.removeMark(pos, pos + node.nodeSize, forecolor)
      tr = tr.addMark(pos, pos + node.nodeSize, forecolor.create({ color: swapColor(color, newColor) }))
      changed = true
    }
  })
  if (changed) cell.text = serializeTableText(state.apply(tr).doc)
  return changed
}

interface ElementChange {
  font: boolean
  color: boolean
}

// Đổi font (fontName = null thì bỏ qua) + đổi màu nguồn của một phần tử.
// Chỉ đổi đúng màu nguồn đã xác định; không đụng màu ảnh, nền slide hay màu khác.
const applyToElement = (
  el: PPTElement,
  fontName: string | null,
  sourceNorm: string | null,
  newColor: string,
): ElementChange => {
  let font = false
  let color = false

  // Đổi màu một trường màu nếu đang dùng màu nguồn
  const swapField = (get: () => string | undefined, set: (v: string) => void) => {
    const swapped = trySwapColor(get(), sourceNorm, newColor)
    if (swapped !== undefined) {
      set(swapped)
      color = true
    }
  }

  // Đổi font + màu chữ của một khối text (text element hoặc text trong shape).
  // Chỉ đổi họ font, giữ nguyên cỡ chữ, đậm/nghiêng và màu chữ riêng từng đoạn (trừ màu nguồn).
  const applyTextBlock = (block: { content: string, defaultFontName: string, defaultColor: string }) => {
    if (fontName !== null) {
      if (block.defaultFontName !== fontName) {
        block.defaultFontName = fontName
        font = true
      }
      if (/font-family:/.test(block.content)) {
        block.content = block.content.replace(/font-family: .+?;/g, '')
        font = true
      }
    }
    if (sourceNorm) {
      if (normColor(block.defaultColor) === sourceNorm) {
        block.defaultColor = swapColor(block.defaultColor, newColor)
        color = true
      }
      const replaced = replaceHtmlColor(block.content, sourceNorm, newColor)
      if (replaced.changed) {
        block.content = replaced.html
        color = true
      }
    }
  }

  const swapOutline = () => {
    if ('outline' in el && el.outline?.color) {
      swapField(() => el.outline!.color, v => { el.outline!.color = v })
    }
  }

  if (el.type === 'text') {
    applyTextBlock(el)
    swapField(() => el.fill, v => { el.fill = v })
    swapOutline()
  }
  else if (el.type === 'shape') {
    swapField(() => el.fill, v => { el.fill = v })
    if (el.gradient) {
      for (const gc of el.gradient.colors) {
        const swapped = trySwapColor(gc.color, sourceNorm, newColor)
        if (swapped !== undefined) {
          gc.color = swapped
          color = true
        }
      }
    }
    if (el.text) applyTextBlock(el.text)
    swapOutline()
  }
  else if (el.type === 'line') {
    swapField(() => el.color, v => { el.color = v })
  }
  else if (el.type === 'audio') {
    swapField(() => el.color, v => { el.color = v })
  }
  else if (el.type === 'latex') {
    swapField(() => el.color, v => { el.color = v })
  }
  else if (el.type === 'image') {
    // Chỉ đổi màu viền khung ảnh, không đụng màu ảnh (colorMask/src/filter)
    swapOutline()
  }
  else if (el.type === 'chart') {
    swapField(() => el.fill, v => { el.fill = v })
    let themeChanged = false
    el.themeColors = el.themeColors.map(c => {
      const swapped = trySwapColor(c, sourceNorm, newColor)
      if (swapped !== undefined) {
        themeChanged = true
        return swapped
      }
      return c
    })
    if (themeChanged) color = true
    swapField(() => el.textColor, v => { el.textColor = v })
    swapField(() => el.lineColor, v => { el.lineColor = v })
    swapOutline()
  }
  else if (el.type === 'table') {
    if (el.theme) swapField(() => el.theme!.color, v => { el.theme!.color = v })
    swapOutline()
    for (const row of el.data) {
      for (const cell of row) {
        const hasText = plainTextLength(cell.text) > 0
        if (fontName !== null) {
          if (hasText && (cell.style?.fontname ?? '') !== fontName) font = true
          updateTableCellTextAttrs(cell, { fontname: fontName })
        }
        if (sourceNorm) {
          swapField(() => cell.style?.backcolor, v => { cell.style!.backcolor = v })
          swapField(() => cell.style?.color, v => { cell.style!.color = v })
          if (hasText && replaceTableCellColor(cell, sourceNorm, newColor)) color = true
        }
      }
    }
  }
  // video: không có font/màu để đổi

  return { font, color }
}

export interface DeckFontColorStats {
  fontNames: string[]
  accentColors: string[]
  textCount: number
}

export interface FontColorApplyResult {
  fontChanged: number
  colorChanged: number
}

export interface DeckColorUsage {
  color: string // màu chuẩn hoá dạng rgb(...)
  count: number // số lần xuất hiện (một phần tử có thể đóng góp nhiều lần)
}

// Liệt kê mọi màu đang dùng trong bài (để chọn "Màu cũ"), xếp theo số lần dùng giảm dần.
// Bao phủ đúng các trường mà applyToElement có thể đổi; riêng màu chữ từng đoạn trong ô bảng
// (ProseMirror mark) không liệt kê ở đây — vẫn đổi được nếu chọn tay bằng ColorPicker.
const listDeckColorsFromSlides = (slides: Slide[]): DeckColorUsage[] => {
  const map = new Map<string, number>()
  const add = (color: string | undefined) => {
    if (!color) return
    const n = normColor(color)
    map.set(n, (map.get(n) ?? 0) + 1)
  }
  const addHtmlColors = (html: string) => {
    const re = /(^|["';{\s])color:\s*([^;]+);/g
    let m: RegExpExecArray | null
    while ((m = re.exec(html)) !== null) add(m[2])
  }
  for (const slide of slides) {
    for (const el of slide.elements) {
      if (el.type === 'text') {
        add(el.defaultColor)
        addHtmlColors(el.content)
        add(el.fill)
        if (el.outline?.color) add(el.outline.color)
      }
      else if (el.type === 'shape') {
        add(el.fill)
        if (el.gradient) {
          for (const gc of el.gradient.colors) add(gc.color)
        }
        if (el.text) {
          add(el.text.defaultColor)
          addHtmlColors(el.text.content)
        }
        if (el.outline?.color) add(el.outline.color)
      }
      else if (el.type === 'line' || el.type === 'audio' || el.type === 'latex') {
        add(el.color)
      }
      else if (el.type === 'image') {
        if (el.outline?.color) add(el.outline.color)
      }
      else if (el.type === 'chart') {
        add(el.fill)
        for (const c of el.themeColors) add(c)
        add(el.textColor)
        add(el.lineColor)
        if (el.outline?.color) add(el.outline.color)
      }
      else if (el.type === 'table') {
        if (el.theme?.color) add(el.theme.color)
        if (el.outline?.color) add(el.outline.color)
        for (const row of el.data) {
          for (const cell of row) {
            add(cell.style?.backcolor)
            add(cell.style?.color)
          }
        }
      }
    }
  }
  return [...map.entries()]
    .map(([color, count]) => ({ color, count }))
    .sort((a, b) => b.count - a.count)
}

export default () => {
  const slidesStore = useSlidesStore()
  const { slides, theme } = storeToRefs(slidesStore)
  const { addHistorySnapshot } = useHistorySnapshot()
  const { getSlidesThemeStyles } = useSlideTheme()

  // Phân tích toàn bài: font dùng nhiều nhất, màu nhấn dùng nhiều nhất (bỏ đen/trắng/xám), số đoạn chữ
  const analyzeDeck = (): DeckFontColorStats => {
    const { themeColors, fontColors, fontNames } = getSlidesThemeStyles(slides.value)
    const seen = new Set<string>()
    const accentColors: string[] = []
    for (const c of [...themeColors, ...fontColors]) {
      const n = normColor(c)
      if (seen.has(n) || isNeutralColor(c)) continue
      seen.add(n)
      accentColors.push(n)
    }

    let textCount = 0
    for (const slide of slides.value) {
      for (const el of slide.elements) {
        if (el.type === 'text') {
          if (plainTextLength(el.content) > 0) textCount++
        }
        else if (el.type === 'shape') {
          if (el.text && plainTextLength(el.text.content) > 0) textCount++
        }
        else if (el.type === 'table') {
          for (const row of el.data) {
            for (const cell of row) {
              if (cell.text && plainTextLength(cell.text) > 0) textCount++
            }
          }
        }
      }
    }
    return { fontNames, accentColors: accentColors.slice(0, 6), textCount }
  }

  // Đếm số phần tử đang dùng một màu (để hiện trước khi áp dụng)
  const countColorUsage = (color: string): number => {
    const sourceNorm = normColor(color)
    const cloned: Slide[] = JSON.parse(JSON.stringify(slides.value))
    let count = 0
    for (const slide of cloned) {
      for (const el of slide.elements) {
        if (applyToElement(el, null, sourceNorm, '#000000').color) count++
      }
    }
    return count
  }

  // Đổi font + màu chủ đạo toàn bài, một bước Undo duy nhất
  const applyFontAndColor = (fontName: string, sourceColor: string | null, newColor: string): FontColorApplyResult | null => {
    const sourceNorm = sourceColor ? normColor(sourceColor) : null
    const newSlides: Slide[] = JSON.parse(JSON.stringify(slides.value))

    let fontChanged = 0
    let colorChanged = 0
    for (const slide of newSlides) {
      for (const el of slide.elements) {
        const r = applyToElement(el, fontName, sourceNorm, newColor)
        if (r.font) fontChanged++
        if (r.color) colorChanged++
      }
    }

    if (!fontChanged && !colorChanged) {
      message.warning('Không có gì để đổi')
      return null
    }

    // Cập nhật luôn theme của bài (font mặc định cho chữ mới + bảng màu chủ đề) để đồng bộ
    const themePatch: Partial<SlideTheme> = {}
    if (fontName !== theme.value.fontName) themePatch.fontName = fontName
    if (sourceNorm) {
      const newPalette = theme.value.themeColors.map(c => trySwapColor(c, sourceNorm, newColor) ?? c)
      if (JSON.stringify(newPalette) !== JSON.stringify(theme.value.themeColors)) themePatch.themeColors = newPalette
    }
    if (Object.keys(themePatch).length) slidesStore.setTheme(themePatch)

    slidesStore.setSlides(newSlides)
    addHistorySnapshot()
    return { fontChanged, colorChanged }
  }

  // Liệt kê mọi màu đang dùng trong bài, xếp theo số lần dùng giảm dần
  const listDeckColors = (): DeckColorUsage[] => {
    return listDeckColorsFromSlides(slides.value)
  }

  // Chỉ đổi màu nguồn sang màu mới trên toàn bài (không đổi font), một bước Undo duy nhất
  const applyColorReplace = (sourceColor: string, newColor: string): FontColorApplyResult | null => {
    const sourceNorm = normColor(sourceColor)
    if (sourceNorm === normColor(newColor)) {
      message.warning('Màu cũ và màu mới giống nhau')
      return null
    }
    const newSlides: Slide[] = JSON.parse(JSON.stringify(slides.value))

    let colorChanged = 0
    for (const slide of newSlides) {
      for (const el of slide.elements) {
        const r = applyToElement(el, null, sourceNorm, newColor)
        if (r.color) colorChanged++
      }
    }

    if (!colorChanged) {
      message.warning(`Không tìm thấy đối tượng nào có màu ${tinycolor(sourceColor).toHexString()}`)
      return null
    }

    slidesStore.setSlides(newSlides)
    addHistorySnapshot()
    return { fontChanged: 0, colorChanged }
  }

  return { analyzeDeck, countColorUsage, listDeckColors, applyFontAndColor, applyColorReplace }
}
