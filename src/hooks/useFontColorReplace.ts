import tinycolor from 'tinycolor2'
import { storeToRefs } from 'pinia'
import { EditorState } from 'prosemirror-state'
import { useSlidesStore } from '@/store'
import type { PPTElement, Slide, SlideTheme, TableCell } from '@/types/slides'
import message from '@/utils/message'
import { markAutofittedOnLoad } from '@/utils/textAutofit'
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

// So sánh cỡ chữ: chỉ khớp đúng số (24 khớp '24px' và '24.0px', không khớp '24.5px')
const sameFontSize = (value: string | undefined, size: number): boolean => {
  if (!value) return false
  const m = /^([\d.]+)px$/.exec(value.trim())
  return !!m && Math.abs(parseFloat(m[1]) - size) < 1e-6
}

// Thay cỡ chữ trong HTML, trả về HTML mới + số lần thay
const replaceHtmlFontSize = (html: string, oldSize: number, newSize: number): { html: string, count: number } => {
  let count = 0
  const out = html.replace(/font-size:\s*([\d.]+)px/g, (match, num) => {
    if (Math.abs(parseFloat(num) - oldSize) < 1e-6) {
      count++
      return `font-size: ${newSize}px`
    }
    return match
  })
  return { html: out, count }
}

// Đoạn HTML có chữ nào đang dùng cỡ này không
const hasHtmlFontSize = (html: string, size: number): boolean => {
  const re = /font-size:\s*([\d.]+)px/g
  let m: RegExpExecArray | null
  while ((m = re.exec(html)) !== null) {
    if (Math.abs(parseFloat(m[1]) - size) < 1e-6) return true
  }
  return false
}

// Chỉ đổi cỡ chữ nào đang dùng cỡ nguồn trong ô bảng (giữ nguyên các cỡ khác trong ô)
const replaceTableCellFontSize = (cell: TableCell, oldSize: number, newSize: number): boolean => {
  const doc = parseTableText(cell.text)
  const state = EditorState.create({ doc })
  const fontsize = tableSchema.marks.fontsize
  let tr = state.tr
  let changed = false
  doc.descendants((node, pos) => {
    if (!node.isText) return
    const mark = fontsize.isInSet(node.marks)
    const size = mark?.attrs.fontsize as string | undefined
    if (size && sameFontSize(size, oldSize)) {
      tr = tr.removeMark(pos, pos + node.nodeSize, fontsize)
      tr = tr.addMark(pos, pos + node.nodeSize, fontsize.create({ fontsize: `${newSize}px` }))
      changed = true
    }
  })
  if (changed) cell.text = serializeTableText(state.apply(tr).doc)
  // Cỡ mặc định của ô (chữ không gắn cỡ riêng)
  if (sameFontSize(cell.style?.fontsize, oldSize)) {
    cell.style = { ...cell.style, fontsize: `${newSize}px` }
    changed = true
  }
  return changed
}

// Đổi cỡ chữ của một phần tử: chữ/shape theo HTML, bảng theo từng ô.
// Chỉ đổi đúng cỡ cũ; trả về true nếu có đổi.
const applyFontSizeToElement = (el: PPTElement, oldSize: number, newSize: number): boolean => {
  let changed = false
  const applyTextBlock = (block: { content: string }) => {
    const replaced = replaceHtmlFontSize(block.content, oldSize, newSize)
    if (replaced.count > 0) {
      block.content = replaced.html
      changed = true
    }
  }
  if (el.type === 'text') applyTextBlock(el)
  else if (el.type === 'shape') {
    if (el.text) applyTextBlock(el.text)
  }
  else if (el.type === 'table') {
    for (const row of el.data) {
      for (const cell of row) {
        if (replaceTableCellFontSize(cell, oldSize, newSize)) changed = true
      }
    }
  }
  return changed
}

// Phần tử có đoạn chữ nào đang dùng cỡ này không (để đếm trước khi áp dụng)
const elementHasFontSize = (el: PPTElement, size: number): boolean => {
  if (el.type === 'text') return hasHtmlFontSize(el.content, size)
  if (el.type === 'shape') return !!el.text && hasHtmlFontSize(el.text.content, size)
  if (el.type === 'table') {
    for (const row of el.data) {
      for (const cell of row) {
        if (hasHtmlFontSize(cell.text, size) || sameFontSize(cell.style?.fontsize, size)) return true
      }
    }
  }
  return false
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

export interface DeckFontSizeUsage {
  size: number // cỡ chữ (px)
  count: number // số lần xuất hiện
}

export interface FontSizeApplyResult {
  changed: number // số phần tử đã đổi cỡ chữ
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

// Liệt kê mọi cỡ chữ đang dùng trong bài (chữ/shape theo HTML, bảng theo từng ô
// + cỡ mặc định của ô), xếp theo số lần dùng giảm dần
const listDeckFontSizesFromSlides = (slides: Slide[]): DeckFontSizeUsage[] => {
  const map = new Map<number, number>()
  const addHtml = (html: string) => {
    const re = /font-size:\s*([\d.]+)px/g
    let m: RegExpExecArray | null
    while ((m = re.exec(html)) !== null) {
      const v = parseFloat(m[1])
      map.set(v, (map.get(v) ?? 0) + 1)
    }
  }
  for (const slide of slides) {
    for (const el of slide.elements) {
      if (el.type === 'text') addHtml(el.content)
      else if (el.type === 'shape') {
        if (el.text) addHtml(el.text.content)
      }
      else if (el.type === 'table') {
        for (const row of el.data) {
          for (const cell of row) {
            addHtml(cell.text)
            if (cell.style?.fontsize) {
              const m = /^([\d.]+)px$/.exec(cell.style.fontsize.trim())
              if (m) {
                const v = parseFloat(m[1])
                map.set(v, (map.get(v) ?? 0) + 1)
              }
            }
          }
        }
      }
    }
  }
  return [...map.entries()]
    .map(([size, count]) => ({ size, count }))
    .sort((a, b) => b.count - a.count)
}

export default () => {
  const slidesStore = useSlidesStore()
  const { slides, theme, slideIndex } = storeToRefs(slidesStore)
  const { addHistorySnapshot, flushHistorySnapshots } = useHistorySnapshot()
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

  // Liệt kê mọi cỡ chữ đang dùng trong bài, xếp theo số lần dùng giảm dần
  const listDeckFontSizes = (): DeckFontSizeUsage[] => {
    return listDeckFontSizesFromSlides(slides.value)
  }

  // Đếm số phần tử đang dùng một cỡ chữ (để hiện trước khi áp dụng)
  const countFontSizeUsage = (size: number, allSlides = true): number => {
    const targetSlides = allSlides ? slides.value : slides.value.slice(slideIndex.value, slideIndex.value + 1)
    let count = 0
    for (const slide of targetSlides) {
      for (const el of slide.elements) {
        if (elementHasFontSize(el, size)) count++
      }
    }
    return count
  }

  // Đổi cỡ chữ cũ sang cỡ mới (khớp đúng số), một bước Undo duy nhất.
  // allSlides = true: toàn bài; false: chỉ slide hiện tại.
  const applyFontSizeReplace = (oldSize: number, newSize: number, allSlides: boolean): FontSizeApplyResult | null => {
    if (!(oldSize > 0) || !(newSize > 0)) {
      message.warning('Nhập cỡ chữ cũ và cỡ chữ mới')
      return null
    }
    if (oldSize === newSize) {
      message.warning('Cỡ chữ cũ và cỡ chữ mới giống nhau')
      return null
    }
    const newSlides: Slide[] = JSON.parse(JSON.stringify(slides.value))
    const targetSlides = allSlides ? newSlides : newSlides.slice(slideIndex.value, slideIndex.value + 1)

    let changed = 0
    const changedElements: PPTElement[] = []
    for (const slide of targetSlides) {
      for (const el of slide.elements) {
        if (applyFontSizeToElement(el, oldSize, newSize)) {
          changed++
          changedElements.push(el)
        }
      }
    }

    if (!changed) {
      message.warning(`Không tìm thấy đoạn chữ nào có cỡ ${oldSize}`)
      return null
    }

    slidesStore.setSlides(newSlides)
    // Ghi nhớ cỡ mới là đã vừa ý để lần nạp slide sau autofit không co lại
    // (guard băm cả font-size trong HTML nên cỡ mới sẽ bị coi là "nội dung
    // mới"). Chỉ chữ/shape có autofit; bảng không có autofit nên không cần.
    for (const el of changedElements) {
      if (el.type === 'text') markAutofittedOnLoad(el.id, el.content)
      else if (el.type === 'shape' && el.text) markAutofittedOnLoad(el.id, el.text.content)
    }
    addHistorySnapshot()
    void flushHistorySnapshots()
    return { changed }
  }

  return { analyzeDeck, countColorUsage, listDeckColors, applyFontAndColor, applyColorReplace, listDeckFontSizes, countFontSizeUsage, applyFontSizeReplace }
}
