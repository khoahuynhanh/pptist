// Dịch toàn bộ bài PPT Việt ⇄ Nhật bằng Gemini — một click là dịch ngay.
//
// Luồng: bấm mục menu "Việt → Nhật" / "Nhật → Việt" trong EditorHeader
//   -> chưa có key Gemini thì mở hộp thoại nhập key một lần, lưu xong dịch
//      tiếp; đã có key thì dịch luôn cả bài, hiện tiến trình, xong báo hoàn tất.
//   -> toàn bộ bản dịch bọc trong MỘT snapshot hoàn tác: một Ctrl+Z gỡ hết.
//
// Quy tắc dịch:
// - Chỉ dịch elements của từng slide, KHÔNG đụng master (header/footer/logo
//   trong slide master giữ nguyên).
// - Bỏ qua text element có textType 'header'/'footer' (gắn nhãn Đầu trang /
//   Chân trang trong MarkupPanel) và chữ trong shape có type tương ứng.
// - Bỏ qua "chrome" nhập từ PPTX: phần tử (chữ/shape) có cùng nội dung +
//   vị trí trên MỌI slide, nằm ở dải đầu/cuối slide — đó là header/footer/
//   logo của master PPTX gốc, nhập vào slide dưới dạng element thường nên
//   không có dấu hiệu nào khác (đã kiểm chứng trong pptxImport.ts /
//   useImport.ts: layoutElements không mang textType/name/placeholder).
//   Chỉ áp khi bài có >= 3 slide.
// - Giữ nguyên layout 100%: chỉ thay text node trong HTML (thẻ/style giữ
//   nguyên), không đổi vị trí/kích thước/khung. Sau đó tự co chữ nếu tràn
//   (xem translateAutofit.ts) — chỉ đổi cỡ chữ/line-height của đúng ô bị tràn.
// - Chữ đã dịch dùng font theo ngôn ngữ đích: dịch sang tiếng Nhật dùng
//   Meiryo, dịch sang tiếng Việt dùng Roboto. Gán font-family inline trong
//   HTML + defaultFontName của phần tử (ô bảng: style.fontname); đo co chữ
//   cũng đo bằng font đích.
// - Ảnh, biểu đồ, công thức, video, audio không dịch.

import { ref } from 'vue'
import { geminiTranslateTexts, getGeminiApiKey, mapGeminiTextError } from '@/services'
import { useSlidesStore, useSnapshotStore } from '@/store'
import useHistorySnapshot from '@/hooks/useHistorySnapshot'
import { splitHtmlText, setFontFamily, type HtmlTextParts } from '@/utils/translateHtml'
import { loadGoogleFonts } from '@/utils/font'
import { fitTextBox, fitTableContent } from '@/utils/translateAutofit'
import message from '@/utils/message'
import type { Slide, PPTTextElement, PPTShapeElement, PPTTableElement, TableCell } from '@/types/slides'

export type TranslateDirection = 'vi-ja' | 'ja-vi'

const DIRECTION_LANGS: Record<TranslateDirection, { from: string; to: string; label: string }> = {
  'vi-ja': { from: 'Tiếng Việt', to: 'Tiếng Nhật', label: 'Việt → Nhật' },
  'ja-vi': { from: 'Tiếng Nhật', to: 'Tiếng Việt', label: 'Nhật → Việt' },
}

// Số đoạn text gửi Gemini trong một lần gọi (giữ prompt gọn, lỗi một batch
// không làm hỏng cả bài).
const BATCH_SIZE = 40

// Font cho chữ đã dịch, theo ngôn ngữ đích: tiếng Nhật dùng Meiryo,
// tiếng Việt dùng Roboto (đủ dấu tiếng Việt). Áp cả font-family inline
// trong HTML lẫn defaultFontName của phần tử (đo co chữ cũng đo bằng
// font này).
const TRANSLATED_FONT: Record<TranslateDirection, string> = {
  'vi-ja': 'Meiryo',
  'ja-vi': 'Roboto',
}

interface TextElementItem {
  kind: 'text'
  element: PPTTextElement
  parts: HtmlTextParts
  originalHtml: string
}

interface ShapeTextItem {
  kind: 'shape'
  element: PPTShapeElement
  parts: HtmlTextParts
  originalHtml: string
}

interface TableItem {
  kind: 'table'
  element: PPTTableElement
  cells: { row: number; col: number; parts: HtmlTextParts; originalText: string }[]
}

type SlideItem = TextElementItem | ShapeTextItem | TableItem

const plainText = (html: string): string =>
  html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()

// Tìm các phần tử "chrome" (header/footer/logo của master PPTX gốc):
// cùng nội dung + vị trí trên MỌI slide, nằm ở dải đầu/cuối slide.
// Trả về Map<slideIndex, Set<elementId>>.
const collectChromeElements = (slides: Slide[], slideHeight: number): Map<number, Set<string>> => {
  const result = new Map<number, Set<string>>()
  if (slides.length < 3) return result

  const inBand = (top: number, height: number): boolean =>
    top + height <= slideHeight * 0.15 || top >= slideHeight * 0.85

  interface FpEntry { slides: Set<number>; els: Map<number, string> }
  const fingerprints = new Map<string, FpEntry>()
  slides.forEach((slide, slideIndex) => {
    slide.elements.forEach((el) => {
      if (el.type !== 'text' && el.type !== 'shape') return
      if (!inBand(el.top, el.height)) return
      const text = el.type === 'text' ? plainText(el.content) : plainText(el.text?.content || '')
      if (!text) return
      const key = JSON.stringify([
        text,
        Math.round(el.left), Math.round(el.top),
        Math.round(el.width), Math.round(el.height),
      ])
      let entry = fingerprints.get(key)
      if (!entry) {
        entry = { slides: new Set(), els: new Map() }
        fingerprints.set(key, entry)
      }
      entry.slides.add(slideIndex)
      entry.els.set(slideIndex, el.id)
    })
  })

  fingerprints.forEach((entry) => {
    if (entry.slides.size !== slides.length) return
    entry.els.forEach((elId, slideIndex) => {
      let set = result.get(slideIndex)
      if (!set) {
        set = new Set()
        result.set(slideIndex, set)
      }
      set.add(elId)
    })
  })
  return result
}

const collectSlideItems = (slide: Slide, chromeIds: Set<string>): SlideItem[] => {
  const items: SlideItem[] = []
  for (const el of slide.elements) {
    if (chromeIds.has(el.id)) continue
    if (el.type === 'text') {
      if (el.textType === 'header' || el.textType === 'footer') continue
      if (!el.content.trim()) continue
      const parts = splitHtmlText(el.content)
      if (parts.nodes.length) items.push({ kind: 'text', element: el, parts, originalHtml: el.content })
    }
    else if (el.type === 'shape') {
      if (!el.text?.content?.trim()) continue
      if (el.text.type === 'header' || el.text.type === 'footer') continue
      const parts = splitHtmlText(el.text.content)
      if (parts.nodes.length) items.push({ kind: 'shape', element: el, parts, originalHtml: el.text.content })
    }
    else if (el.type === 'table') {
      const cells: TableItem['cells'] = []
      el.data.forEach((row, rowIndex) => {
        row.forEach((cell, colIndex) => {
          if (!cell.text.trim()) return
          const parts = splitHtmlText(cell.text)
          if (parts.nodes.length) cells.push({ row: rowIndex, col: colIndex, parts, originalText: cell.text })
        })
      })
      if (cells.length) items.push({ kind: 'table', element: el, cells })
    }
    // Ảnh, biểu đồ, latex, video, audio: không dịch.
  }
  return items
}

export default () => {
  const translating = ref(false)
  const progressText = ref('')
  const showKeyDialog = ref(false)
  const pendingDirection = ref<TranslateDirection | null>(null)
  const { flushHistorySnapshots } = useHistorySnapshot()

  const runTranslation = async (direction: TranslateDirection) => {
    const { from, to } = DIRECTION_LANGS[direction]
    const translatedFont = TRANSLATED_FONT[direction]
    const slidesStore = useSlidesStore()
    const snapshotStore = useSnapshotStore()
    const slides = slidesStore.slides
    const slideHeight = slidesStore.viewportSize * slidesStore.viewportRatio
    const apiKey = getGeminiApiKey()

    translating.value = true
    try {
      if (!apiKey) throw new Error('Chưa nhập key Gemini')
      if (!slides.length) {
        message.info('Bài chưa có slide nào')
        return
      }

      // Ghi lại snapshot đang chờ (nếu có) trước khi dịch để một Ctrl+Z
      // sau này gỡ đúng toàn bộ bản dịch, không lẫn với lần sửa trước.
      await flushHistorySnapshots()

      // Nạp font đích trước khi dịch (Roboto tải từ Google Fonts; Meiryo
      // là font hệ thống nên tự bỏ qua) để chữ dịch xong hiển thị đúng font.
      loadGoogleFonts([translatedFont])

      const chrome = collectChromeElements(slides, slideHeight)
      let translatedSlides = 0
      let translatedSegments = 0
      let fittedCount = 0
      const minScaleSlides = new Set<number>()

      for (let i = 0; i < slides.length; i++) {
        const slide = slides[i]
        progressText.value = `Đang dịch slide ${i + 1}/${slides.length}...`
        const items = collectSlideItems(slide, chrome.get(i) || new Set())
        if (!items.length) continue

        // Gom mọi đoạn text của slide thành một map key -> text gốc.
        const sourceMap: Record<string, string> = {}
        const entries: { key: string; node: Text }[] = []
        items.forEach((item) => {
          if (item.kind === 'table') {
            item.cells.forEach((cell) => {
              cell.parts.nodes.forEach((node) => {
                const key = `s${entries.length}`
                sourceMap[key] = node.textContent || ''
                entries.push({ key, node })
              })
            })
          }
          else {
            item.parts.nodes.forEach((node) => {
              const key = `s${entries.length}`
              sourceMap[key] = node.textContent || ''
              entries.push({ key, node })
            })
          }
        })
        if (!entries.length) continue

        // Dịch theo batch để prompt gọn; một batch lỗi thì dừng cả bài
        // (các slide đã dịch trước đó vẫn giữ — một Ctrl+Z gỡ hết).
        const translations: Record<string, string> = {}
        const keys = Object.keys(sourceMap)
        for (let b = 0; b < keys.length; b += BATCH_SIZE) {
          const batch: Record<string, string> = {}
          keys.slice(b, b + BATCH_SIZE).forEach((k) => { batch[k] = sourceMap[k] })
          const res = await geminiTranslateTexts(batch, from, to, apiKey)
          Object.assign(translations, res)
        }

        entries.forEach(({ key, node }) => {
          const t = translations[key]
          if (t !== undefined && t !== '' && t !== node.textContent) {
            node.textContent = t
            translatedSegments++
          }
        })

        // Áp bản dịch vào store, kèm co chữ chống tràn nếu cần.
        let slideChanged = false
        for (const item of items) {
          if (item.kind === 'text') {
            const el = item.element
            const newHtml = item.parts.serialize()
            if (newHtml === item.originalHtml) continue
            slideChanged = true
            // Chữ đã dịch dùng font Meiryo; đo co chữ cũng bằng font này
            // (Meiryo rộng hơn font cũ nên đo bằng font cũ sẽ lệch).
            const translatedHtml = setFontFamily(newHtml, translatedFont)
            let content = translatedHtml
            let lineHeight: number | undefined
            if (!el.vertical) {
              const fit = fitTextBox(
                translatedHtml,
                {
                  width: el.width, height: el.height, inset: el.inset,
                  fontFamily: translatedFont, lineHeight: el.lineHeight,
                  wordSpace: el.wordSpace,
                },
                el.top, slideHeight, !!el.fixedHeight,
              )
              content = fit.content
              lineHeight = fit.lineHeight
              if (fit.fitted) fittedCount++
              if (fit.minScaleReached) minScaleSlides.add(i + 1)
            }
            slidesStore.updateElement({
              id: el.id,
              props: { content, defaultFontName: translatedFont, ...(lineHeight !== undefined ? { lineHeight } : {}) },
              slideId: slide.id,
            })
          }
          else if (item.kind === 'shape') {
            const el = item.element
            const newHtml = item.parts.serialize()
            if (newHtml === item.originalHtml || !el.text) continue
            slideChanged = true
            const translatedHtml = setFontFamily(newHtml, translatedFont)
            const fit = fitTextBox(
              translatedHtml,
              {
                width: el.width, height: el.height, inset: el.text.inset,
                fontFamily: translatedFont, lineHeight: el.text.lineHeight,
              },
              el.top, slideHeight, true,
            )
            if (fit.fitted) fittedCount++
            if (fit.minScaleReached) minScaleSlides.add(i + 1)
            slidesStore.updateElement({
              id: el.id,
              props: {
                text: {
                  ...el.text,
                  content: fit.content,
                  defaultFontName: translatedFont,
                  ...(fit.lineHeight !== undefined ? { lineHeight: fit.lineHeight } : {}),
                },
              },
              slideId: slide.id,
            })
          }
          else {
            const el = item.element
            const newData: TableCell[][] = el.data.map(row => row.map(cell => ({ ...cell })))
            let tableChanged = false
            item.cells.forEach((cellEntry) => {
              const newText = cellEntry.parts.serialize()
              if (newText !== cellEntry.originalText) {
                newData[cellEntry.row][cellEntry.col].text = setFontFamily(newText, translatedFont)
                // fontname để đo co chữ + hiển thị ô bảng dùng Meiryo
                newData[cellEntry.row][cellEntry.col].style = {
                  ...newData[cellEntry.row][cellEntry.col].style,
                  fontname: translatedFont,
                }
                tableChanged = true
              }
            })
            if (!tableChanged) continue
            slideChanged = true
            const fit = fitTableContent(
              newData, el.colWidths, el.width, el.cellMinHeight, el.rowHeights,
              el.top, slideHeight,
            )
            if (fit.fitted) fittedCount++
            if (fit.minScaleReached) minScaleSlides.add(i + 1)
            slidesStore.updateElement({
              id: el.id,
              props: { data: fit.data },
              slideId: slide.id,
            })
          }
        }
        if (slideChanged) translatedSlides++
      }

      if (!translatedSegments) {
        message.info('Không tìm thấy chữ để dịch')
        return
      }

      // MỘT snapshot cho toàn bộ bản dịch: một Ctrl+Z gỡ hết.
      await snapshotStore.addSnapshot()
      let msg = `Đã dịch xong ${translatedSlides} slide (${translatedSegments} đoạn).`
      if (fittedCount > 0) msg += ` Đã co chữ ở ${fittedCount} ô để vừa khung.`
      message.success(msg)
      if (minScaleSlides.size > 0) {
        message.warning(`Chữ ở slide ${[...minScaleSlides].sort((a, b) => a - b).join(', ')} vẫn tràn sau khi co nhỏ nhất, hãy tăng cỡ khung hoặc bớt chữ`)
      }
    }
    catch (err: any) {
      // Dịch dở dang vẫn giữ các slide đã dịch xong; một Ctrl+Z gỡ hết
      // vì chưa ghi snapshot mới (snapshot vẫn ở trạng thái trước khi dịch).
      message.error(mapGeminiTextError(err))
    }
    finally {
      translating.value = false
      progressText.value = ''
    }
  }

  // Bấm mục menu: có key thì dịch ngay, chưa có key thì hỏi key một lần.
  const requestTranslate = (direction: TranslateDirection): 'started' | 'need-key' | 'busy' => {
    if (translating.value) {
      message.info('Đang dịch, vui lòng chờ...')
      return 'busy'
    }
    if (!getGeminiApiKey()) {
      pendingDirection.value = direction
      showKeyDialog.value = true
      return 'need-key'
    }
    void runTranslation(direction)
    return 'started'
  }

  // Hộp thoại key vừa lưu xong: đóng hộp thoại rồi dịch tiếp hướng đang chờ.
  const onKeySaved = () => {
    showKeyDialog.value = false
    const dir = pendingDirection.value
    pendingDirection.value = null
    if (dir) void runTranslation(dir)
  }

  // Đóng hộp thoại key mà không lưu: hủy luôn lần dịch đang chờ.
  const onKeyDialogClosed = () => {
    showKeyDialog.value = false
    pendingDirection.value = null
  }

  return {
    translating,
    progressText,
    showKeyDialog,
    requestTranslate,
    onKeySaved,
    onKeyDialogClosed,
  }
}
