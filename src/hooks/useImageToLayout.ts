// Ảnh → Layout kiểu Canva Magic Layers: chọn 1 hoặc nhiều hình, Gemini
// đọc hình rồi TÁCH thành các layer SỬA ĐƯỢC (ô chữ, hình khối, ảnh cắt từ
// gốc) — tuyệt đối KHÔNG dán nguyên hình làm nền.
//
// Hai đường vào (bấm mục menu "Ảnh → Layout"):
//   A. Đang chọn 1 (hoặc nhiều) ảnh trên slide → tách LUÔN các ảnh đó
//      ngay tại chỗ, KHÔNG hỏi file (đúng kiểu Canva: chọn ảnh trên
//      canvas rồi chuyển thẳng thành layer). Lẫn phần tử khác thì chỉ
//      tách các ảnh, bỏ qua phần còn lại.
//   B. Không chọn ảnh nào → mở hộp chọn file (luồng chèn-trước-tách-sau):
//      chèn hình GỐC vào 1 slide mới (nằm vừa khung slide, letterbox căn
//      giữa nếu tỉ lệ khác) rồi tách tại chỗ.
//
// Luồng tách 1 hình (dùng chung cho cả 2 đường):
//   1. Nạp ảnh gốc (file mới up, hoặc src của phần tử ảnh đang chọn —
//      dataURL dùng thẳng, URL ngoài thì tải về trước).
//   2. Gemini phân tích hình (bản thu nhỏ tối đa 1280px CHỈ để phân tích,
//      không dùng hiển thị) và trả JSON bố cục.
//   3. App dựng các layer và THAY THẾ hình đó ngay tại chỗ (cùng slide),
//      tọa độ map theo rect thật của hình — không dùng viewportSize hay
//      giả định kích thước slide nên không lệch tỉ lệ.
//   4. Co chữ các ô vừa dựng cho vừa khung (chống tràn/chồng chữ).
//   Nếu Gemini lỗi thì hình vẫn ở nguyên trên slide (chưa tách lớp) để
//   user bấm lại thử, không mất gì.
//
// Chất lượng hình — tối thiểu 72dpi (xem trên PC):
// - Chèn và cắt đều dùng FILE GỐC đủ độ phân giải, không nén/thu nhỏ thêm,
//   không tự upscale. File gốc vốn đã dưới 72dpi ở kích thước hiển thị thì
//   báo mờ rõ trong thông báo hoàn tất (tên file + dpi thực tế).
//
// Hoàn tác: toàn bộ đợt (chèn hình + tách lớp) bọc trong MỘT snapshot:
// flush trước khi chạy, 1 snapshot sau khi xong — một Ctrl+Z gỡ hết
// (kể cả khi 1 slide giữa đợt bị lỗi và dừng lại).
//
// Quy tắc dựng slide:
// - Mỗi ảnh tạo 1 slide mới chèn sau slide hiện tại, theo thứ tự đã chọn.
// - Vùng photo được CẮT đúng vùng đó từ ảnh gốc bằng canvas (giữ tỉ lệ).
// - Chữ chép nguyên văn từ ảnh, font theo ngôn ngữ: có kana/kanji thì
//   Meiryo, còn lại Roboto (đúng quy tắc đã chốt cho tính năng dịch).
// - Ô chữ đặt fixedHeight để chữ thừa bị kẹp trong khung thay vì tràn ra
//   chồng lên phần tử khác (nguyên nhân chính làm vỡ layout bản đầu),
//   cộng thêm autofit co chữ vừa khung ngay sau khi dựng.

import { ref } from 'vue'
import { nanoid } from 'nanoid'
import { jsonrepair } from 'jsonrepair'
import { geminiAnalyzeImage, getGeminiApiKey, mapGeminiTextError } from '@/services'
import { useMainStore, useSlidesStore, useSnapshotStore } from '@/store'
import useHistorySnapshot from '@/hooks/useHistorySnapshot'
import message from '@/utils/message'
import { fitTextBox } from '@/utils/translateAutofit'
import type { PPTElement, PPTImageElement, PPTTextElement, Slide } from '@/types/slides'
import {
  MIN_DPI,
  buildSlideFromAnalysis,
  checkPictureSharpness,
  cropImageRegion,
  fitPictureRect,
  pickImagesToSplit,
  prepareImageDataUrl,
  prepareImageFile,
  replaceElementWithLayers,
  sanitizeAnalysis,
  type BuiltSlide,
  type LoadedImage,
  type SlideRect,
} from '@/utils/imageToLayout'

// Prompt phân tích bố cục slide (tiếng Anh cho model bám JSON chắc hơn;
// nội dung chữ trong ảnh được chép nguyên văn, không dịch).
// Kích thước ảnh gửi Gemini được chèn vào prompt để model đo cỡ chữ theo
// đúng ảnh nó thấy (fontSize số = px trên ảnh đó).
const buildLayoutPrompt = (smallWidth: number, smallHeight: number) => `You are an expert slide-layout analyst. The image provided is ${smallWidth} px wide and ${smallHeight} px tall and shows ONE presentation slide. Return ONLY ONE JSON object, no text outside JSON, no code block fences.
# Rules
- Copy ALL visible text verbatim, in its original language (Vietnamese and Japanese alike). Do not translate, summarize, invent, or omit any text — including small footer text, page numbers, and captions.
- Regions that are photos, illustrations, logos, or drawings are "photo" elements: describe only the region with a short label, do not try to read text inside them.
- Coordinates are relative 0-1000 with origin at the top-left: x/y is the top-left corner, w/h is the size. Keep every element inside 0-1000.
- If a text sits on top of a colored panel, output BOTH the shape (panel) and the text element.
- slideRegion: the bounds of the slide itself inside the image (0-1000 coords). If the image is just the slide, use {"x":0,"y":0,"w":1000,"h":1000}. If the image also shows editor UI (side panels, toolbars, thumbnails) around the slide, set slideRegion to the slide area only — and give ALL element coordinates relative to that slide region, not the whole image.
# JSON shape
{
  "background": "#ffffff",
  "slideRegion": {"x":0,"y":0,"w":1000,"h":1000},
  "elements": [
    {"type":"text","x":0,"y":0,"w":100,"h":50,"text":"...","fontSize":28,"bold":false,"color":"#333333","align":"left"},
    {"type":"shape","x":0,"y":0,"w":100,"h":50,"fill":"#ddebf7","rounded":true},
    {"type":"photo","x":0,"y":0,"w":100,"h":50,"label":"logo"}
  ]
}
# Field notes
- fontSize: a NUMBER ONLY, never "S", "M" or "L". It is the font's em size in pixels as it appears in the image provided (the full point size, ascender to descender), NOT the visible glyph height. Estimate it from the visible glyph height: fontSize is roughly the glyph cap-height divided by 0.7 for Latin/Vietnamese text, and the glyph height divided by 0.85 for Japanese text. Typical values on a 1280 px wide slide image: slide title 28-32, section headings 22-28, body text 11-14, names 20-26, small captions and footer 10-14.
- Text boxes are LINE boxes, not glyph boxes: h must be at least fontSize x 1.4 (the full line height), i.e. clearly taller than the visible glyphs — do NOT hug the glyphs tightly. If the text wraps to N lines, h must cover N x fontSize x 1.4. w must be wide enough that the text fits on the intended number of lines at fontSize.
- Text on a colored panel (chip, button, role tag): the text box must sit INSIDE the panel and be vertically centered in it — set the text box y and h so its vertical center matches the panel's vertical center, and the text box must not extend below the panel's bottom edge.
- Footer: the thin strip at the very bottom of the slide is usually a WHITE or very light band with a thin colored rule at its top. Report its dominant background color (the color covering most of the strip: white or near-white), NOT the color of the thin rule or of small logos inside it. Small footer text (copyright, page number) is dark (black/dark gray) on that light band — the text color you report must be readable against the strip color you report.
- Photo boxes must hug the visible object tightly: a logo box covers the logo graphic only (not empty space around it); a small icon box covers only that one icon — do not merge two neighboring icons into one box, and do not include parts of adjacent text in a photo box.
- Keep boxes of nearby elements separate with a clear gap: a name text box and the role line under it must not overlap, and an icon box must not overlap the name text box next to it.
- align is "left", "center", or "right".
- color/fill/background are 6-digit hex colors, e.g. "#1f3864".
- List elements in reading order (top to bottom, left to right).`

const LAYOUT_SYSTEM_INSTRUCTION = 'Bạn là chuyên gia phân tích bố cục slide. Chỉ trả về đúng một JSON object, không thêm chữ ngoài JSON, không bọc code block.'

const stripJsonFence = (raw: string): string =>
  raw.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim()

const parseAnalysisJson = (raw: string): unknown => {
  const cleaned = stripJsonFence(raw)
  try {
    return JSON.parse(cleaned)
  }
  catch {
    return JSON.parse(jsonrepair(cleaned))
  }
}

export default () => {
  const building = ref(false)
  const progressText = ref('')
  const showKeyDialog = ref(false)
  const pendingFiles = ref<File[]>([])
  const pendingImages = ref<PPTImageElement[]>([])

  const { flushHistorySnapshots } = useHistorySnapshot()

  // Co chữ các ô vừa dựng cho vừa khung (dùng lại logic autofit của tính
  // năng dịch — đo bằng div ẩn, chỉ thu nhỏ, dừng ở 60% cỡ gốc). Chạy
  // trong trình duyệt. Trả về số ô đã co và chữ các ô vẫn tràn ở sàn 60%.
  const autofitBuiltTexts = (elements: PPTElement[], slideHeight: number): { fitted: number; stillOverflowing: string[] } => {
    let fitted = 0
    const stillOverflowing: string[] = []
    for (const el of elements) {
      if (el.type !== 'text') continue
      const textEl = el as PPTTextElement
      const plain = textEl.content.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()
      const result = fitTextBox(textEl.content, {
        width: textEl.width,
        height: textEl.height,
        inset: [10, 10, 10, 10],
        fontFamily: textEl.defaultFontName,
        lineHeight: textEl.lineHeight ?? 1.4,
      }, textEl.top, slideHeight, true)
      if (result.fitted) {
        textEl.content = result.content
        if (result.lineHeight !== undefined) textEl.lineHeight = result.lineHeight
        fitted++
      }
      if (result.minScaleReached) stillOverflowing.push(plain.slice(0, 40) || 'ô chữ')
    }
    return { fitted, stillOverflowing }
  }

  // Phân tích 1 ảnh đã nạp bằng Gemini rồi dựng các layer thay thế.
  // Dùng chung cho cả 2 đường: chèn file mới và tách ảnh đang chọn.
  // Trả về các layer đã dựng (caller tự chèn/thay thế tại chỗ).
  const convertLoadedImage = async (
    loaded: LoadedImage,
    picRect: SlideRect,
    slideWidth: number,
    slideHeight: number,
    apiKey: string,
    warnings: string[],
    label: string,
  ): Promise<{ built: BuiltSlide }> => {
    const raw = await geminiAnalyzeImage(
      loaded.smallBase64,
      loaded.smallMimeType,
      buildLayoutPrompt(loaded.smallWidth, loaded.smallHeight),
      apiKey,
      { systemInstruction: LAYOUT_SYSTEM_INSTRUCTION, temperature: 0.2 },
    )
    const analysis = sanitizeAnalysis(parseAnalysisJson(raw))
    if (!analysis || !analysis.elements || !analysis.elements.length) {
      throw new Error('Gemini không nhận ra bố cục trong hình này')
    }
    const built = await buildSlideFromAnalysis(analysis, {
      picRect,
      slideSize: { width: slideWidth, height: slideHeight },
      imgSize: { width: loaded.width, height: loaded.height },
      smallWidth: loaded.smallWidth,
      cropImage: (box) => cropImageRegion(loaded, box),
    })
    for (const crop of built.lowDpiCrops) {
      warnings.push(`"${label}": ảnh "${crop.label}" chỉ đạt ${Math.round(crop.dpi)}dpi (gốc ${crop.pixelWidth}px) — sẽ hơi mờ`)
    }
    const autofit = autofitBuiltTexts(built.elements, slideHeight)
    if (autofit.stillOverflowing.length) {
      warnings.push(`"${label}": ${autofit.stillOverflowing.length} ô chữ vẫn tràn dù đã co nhỏ nhất ("${autofit.stillOverflowing.slice(0, 2).join('", "')}") — sửa tay lại giúp mình`)
    }
    return { built }
  }

  // Nạp ảnh từ src của phần tử ảnh đang chọn: dataURL (ảnh user up lên)
  // dùng thẳng; URL ngoài thì tải về trước. Máy chủ ảnh chặn CORS/không
  // đọc được thì báo rõ tiếng Việt và dừng — không tách ra slide rỗng.
  const loadImageFromSrc = async (src: string): Promise<LoadedImage> => {
    if (src.startsWith('data:')) return prepareImageDataUrl(src)
    try {
      const res = await fetch(src)
      if (!res.ok) throw new Error(`Không tải được ảnh từ đường dẫn ngoài (máy chủ trả lỗi ${res.status}). Hãy tải ảnh về máy rồi chèn lại.`)
      const blob = await res.blob()
      if (!blob.type.startsWith('image/')) throw new Error('Đường dẫn đang chọn không phải file ảnh. Hãy chọn lại ảnh khác.')
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(reader.result as string)
        reader.onerror = () => reject(new Error('Không đọc được ảnh đã tải về. Hãy tải ảnh về máy rồi chèn lại.'))
        reader.readAsDataURL(blob)
      })
      return prepareImageDataUrl(dataUrl)
    }
    catch (err: any) {
      const msg = err instanceof Error ? err.message : ''
      if (msg.startsWith('Không tải được ảnh') || msg.startsWith('Đường dẫn') || msg.startsWith('Không đọc được ảnh')) throw err
      throw new Error('Không tải được ảnh từ đường dẫn ngoài — máy chủ ảnh có thể chặn truy cập (CORS). Hãy tải ảnh về máy rồi chèn lại.')
    }
  }

  // Ảnh đang chọn trên slide hiện tại (để tách tại chỗ kiểu Canva Magic
  // Layers). Lẫn phần tử khác thì chỉ lấy ảnh, bỏ qua phần còn lại.
  const getSelectedImages = (): PPTImageElement[] => {
    const mainStore = useMainStore()
    return pickImagesToSplit(mainStore.activeElementList, mainStore.isEditingMaster)
  }

  // Bấm mục menu "Ảnh → Layout": đang chọn ảnh trên slide thì tách luôn
  // các ảnh đó tại chỗ, KHÔNG hỏi file; không chọn ảnh nào thì trả
  // 'pick-files' để header mở hộp chọn file như cũ.
  const clickImageToLayout = (): 'selected' | 'pick-files' | 'need-key' | 'busy' => {
    if (building.value) {
      message.info('Đang dựng slide, vui lòng chờ...')
      return 'busy'
    }
    const images = getSelectedImages()
    if (!images.length) return 'pick-files'
    if (!getGeminiApiKey()) {
      pendingImages.value = images
      showKeyDialog.value = true
      return 'need-key'
    }
    void runSplitSelectedImages(images)
    return 'selected'
  }

  // Tách các ảnh ĐANG CHỌN trên slide hiện tại ngay tại chỗ (đường A):
  // lấy src làm nguồn, map theo rect thật của từng ảnh, thay thế ảnh bằng
  // các layer mới trên cùng slide. Nhiều ảnh thì tách lần lượt trong cùng
  // 1 đợt, 1 Ctrl+Z gỡ hết như luồng chọn file.
  const runSplitSelectedImages = async (images: PPTImageElement[]) => {
    const mainStore = useMainStore()
    const slidesStore = useSlidesStore()
    const snapshotStore = useSnapshotStore()
    const slideWidth = slidesStore.viewportSize
    const slideHeight = slidesStore.viewportSize * slidesStore.viewportRatio
    const apiKey = getGeminiApiKey()

    building.value = true
    let convertedCount = 0
    let failedIndex = 0
    let failedReason = ''
    const warnings: string[] = []
    const newLayerIds: string[] = []
    try {
      if (!apiKey) throw new Error('Chưa nhập key Gemini')
      if (!images.length) {
        message.info('Chưa chọn ảnh nào')
        return
      }

      await flushHistorySnapshots()

      for (let i = 0; i < images.length; i++) {
        const picEl = images[i]
        const label = `Ảnh ${i + 1}`
        progressText.value = `Đang dựng slide ${i + 1}/${images.length}...`
        try {
          // Ảnh còn trên slide hiện tại không (đề phòng đã bị xóa/xê dịch
          // sau khi bấm menu mà trước khi chạy).
          const current = slidesStore.currentSlide
          const found = current?.elements.find(el => el.id === picEl.id)
          if (!found || found.type !== 'image') throw new Error('Ảnh đã bị xóa khỏi slide, chọn lại rồi tách giúp mình')
          const imgEl = found as PPTImageElement
          // Ảnh đang xoay/lật/cắt thì rect trên slide không còn khớp với
          // ảnh gốc — tách ra sẽ lệch, bỏ qua cho chắc.
          if (imgEl.rotate || imgEl.flipH || imgEl.flipV || imgEl.clip) {
            throw new Error('Ảnh đang bị xoay/lật/cắt, hãy đưa về trạng thái gốc rồi tách lại')
          }

          const loaded = await loadImageFromSrc(imgEl.src)
          const picRect: SlideRect = { left: imgEl.left, top: imgEl.top, width: imgEl.width, height: imgEl.height }

          // Độ nét ảnh trên slide: dùng đúng ảnh gốc, không nén thêm.
          // Dưới 72dpi thì ảnh tách ra sẽ mờ — báo rõ, không im lặng.
          const sharp = checkPictureSharpness(loaded.width, loaded.height, picRect)
          if (!sharp.ok) {
            warnings.push(`"${label}" chỉ đạt ${Math.round(sharp.dpi)}dpi (hình gốc ${loaded.width}×${loaded.height}, cần tối thiểu ${Math.round(picRect.width * MIN_DPI / 96)}×${Math.round(picRect.height * MIN_DPI / 96)}) — ảnh tách ra sẽ hơi mờ`)
          }

          const { built } = await convertLoadedImage(loaded, picRect, slideWidth, slideHeight, apiKey, warnings, label)

          // Thay thế ảnh bằng các layer ngay tại chỗ (giữ đúng vị trí
          // trong danh sách phần tử để thứ tự lớp không đổi).
          const elements = [...(slidesStore.currentSlide?.elements || [])]
          const nextElements = replaceElementWithLayers(elements, imgEl.id, built.elements)
          if (!nextElements) throw new Error('Ảnh đã bị xóa khỏi slide, chọn lại rồi tách giúp mình')
          slidesStore.updateSlide(
            { elements: nextElements, ...(built.background ? { background: built.background } : {}) },
            slidesStore.currentSlide?.id,
          )
          newLayerIds.push(...built.elements.map(el => el.id))
          convertedCount++
        }
        catch (err: any) {
          // Dừng cả đợt, giữ lại các ảnh đã tách xong.
          failedIndex = i + 1
          failedReason = mapGeminiTextError(err)
          break
        }
      }

      if (!convertedCount) {
        message.error(failedReason || 'Không tách được ảnh nào')
        return
      }

      // MỘT snapshot cho toàn bộ đợt: một Ctrl+Z gỡ hết.
      await snapshotStore.addSnapshot()
      // Chọn sẵn các layer vừa tách để user thấy kết quả ngay.
      if (newLayerIds.length) mainStore.setActiveElementIdList(newLayerIds)

      const parts: string[] = [`Đã tách xong ${convertedCount} ảnh trên slide.`]
      if (failedIndex > 0) parts.push(`Ảnh ${failedIndex} lỗi, đã dừng lại: ${failedReason}.`)
      if (warnings.length) parts.push(`Lưu ý: ${warnings.join(' ')}`)
      const summary = parts.join(' ')
      if (failedIndex > 0 || warnings.length) message.warning(summary)
      else message.success(`${summary} Bấm vào từng ô chữ để sửa.`)
    }
    catch (err: any) {
      message.error(mapGeminiTextError(err))
    }
    finally {
      building.value = false
      progressText.value = ''
    }
  }

  const runImageToLayout = async (files: File[]) => {
    const slidesStore = useSlidesStore()
    const snapshotStore = useSnapshotStore()
    const slideWidth = slidesStore.viewportSize
    const slideHeight = slidesStore.viewportSize * slidesStore.viewportRatio
    const apiKey = getGeminiApiKey()

    building.value = true
    let convertedCount = 0
    let pictureOnlyCount = 0
    let failedSlide = 0
    let failedReason = ''
    const warnings: string[] = []
    try {
      if (!apiKey) throw new Error('Chưa nhập key Gemini')
      if (!files.length) {
        message.info('Chưa chọn hình nào')
        return
      }

      // Ghi lại snapshot đang chờ (nếu có) trước khi dựng để một Ctrl+Z
      // sau này gỡ đúng toàn bộ đợt mới, không lẫn với lần sửa trước.
      await flushHistorySnapshots()

      for (let i = 0; i < files.length; i++) {
        const file = files[i]
        progressText.value = `Đang dựng slide ${i + 1}/${files.length}...`
        let pictureInserted = false
        try {
          const loaded: LoadedImage = await prepareImageFile(file)
          const picRect = fitPictureRect(loaded.width, loaded.height, slideWidth, slideHeight)

          // Độ nét hình chèn: dùng đúng file gốc, không nén thêm. Dưới
          // 72dpi thì hình sẽ mờ — báo rõ, không im lặng, không upscale.
          const sharp = checkPictureSharpness(loaded.width, loaded.height, picRect)
          if (!sharp.ok) {
            warnings.push(`"${file.name}" chỉ đạt ${Math.round(sharp.dpi)}dpi (hình gốc ${loaded.width}×${loaded.height}, cần tối thiểu ${Math.round(picRect.width * MIN_DPI / 96)}×${Math.round(picRect.height * MIN_DPI / 96)}) — chữ tách ra vẫn nét nhưng ảnh sẽ hơi mờ`)
          }

          // 1. Chèn hình GỐC vào slide mới trước (hình nằm vừa khung, đúng
          // vị trí) — user nhìn thấy hình đã đặt đúng rồi mới tách lớp.
          const picEl: PPTImageElement = {
            type: 'image',
            id: nanoid(10),
            left: picRect.left,
            top: picRect.top,
            width: picRect.width,
            height: picRect.height,
            rotate: 0,
            src: loaded.dataUrl,
            fixedRatio: true,
          }
          const newSlide: Slide = {
            id: nanoid(10),
            elements: [picEl],
            background: { type: 'solid', color: '#fff' },
          }
          slidesStore.addSlide(newSlide)
          const newSlideId = newSlide.id
          pictureInserted = true

          // 2-4. Gemini phân tích rồi dựng các layer thay thế hình ngay
          // tại chỗ (chống tràn chữ luôn trong bước này).
          const { built } = await convertLoadedImage(loaded, picRect, slideWidth, slideHeight, apiKey, warnings, file.name)

          // 5. Thay thế hình bằng các layer đã tách.
          slidesStore.updateSlide(
            { elements: built.elements, ...(built.background ? { background: built.background } : {}) },
            newSlideId,
          )
          convertedCount++
        }
        catch (err: any) {
          // Dừng cả đợt. Slide hình vừa chèn (nếu có) vẫn ở đó, chưa tách
          // lớp — user bấm lại để thử, không mất hình.
          if (pictureInserted) pictureOnlyCount++
          failedSlide = i + 1
          failedReason = mapGeminiTextError(err)
          break
        }
      }

      if (!convertedCount && !pictureOnlyCount) {
        message.error(failedReason || 'Không dựng được slide nào')
        return
      }

      // MỘT snapshot cho toàn bộ đợt (chèn hình + tách lớp): một Ctrl+Z gỡ hết.
      await snapshotStore.addSnapshot()

      const parts: string[] = []
      if (convertedCount) parts.push(`Đã tách xong ${convertedCount} slide từ ảnh.`)
      if (pictureOnlyCount) parts.push(`${pictureOnlyCount} slide chỉ chèn được hình, chưa tách lớp.`)
      if (failedSlide > 0) parts.push(`Slide ${failedSlide} lỗi, đã dừng lại: ${failedReason}.`)
      if (warnings.length) parts.push(`Lưu ý: ${warnings.join(' ')}`)
      const summary = parts.join(' ')
      if (!convertedCount) {
        message.error(summary)
      }
      else if (failedSlide > 0 || warnings.length) {
        message.warning(summary)
      }
      else {
        message.success(`${summary} Bấm vào từng ô chữ để sửa.`)
      }
    }
    catch (err: any) {
      message.error(mapGeminiTextError(err))
    }
    finally {
      building.value = false
      progressText.value = ''
    }
  }

  // Bấm mục menu: có key thì chạy ngay, chưa có key thì hỏi key một lần.
  const requestImageToLayout = (files: FileList | File[]): 'started' | 'need-key' | 'busy' => {
    const list = Array.from(files).filter(file => file.type.startsWith('image/'))
    if (building.value) {
      message.info('Đang dựng slide, vui lòng chờ...')
      return 'busy'
    }
    if (!list.length) {
      message.info('Vui lòng chọn file hình ảnh')
      return 'busy'
    }
    if (!getGeminiApiKey()) {
      pendingFiles.value = list
      showKeyDialog.value = true
      return 'need-key'
    }
    void runImageToLayout(list)
    return 'started'
  }

  // Hộp thoại key vừa lưu xong: đóng hộp thoại rồi chạy tiếp đợt đang chờ
  // (file chờ hoặc ảnh đang chọn chờ).
  const onKeySaved = () => {
    showKeyDialog.value = false
    const files = pendingFiles.value
    pendingFiles.value = []
    if (files.length) {
      void runImageToLayout(files)
      return
    }
    const images = pendingImages.value
    pendingImages.value = []
    if (images.length) void runSplitSelectedImages(images)
  }

  // Đóng hộp thoại key mà không lưu: hủy luôn đợt đang chờ.
  const onKeyDialogClosed = () => {
    showKeyDialog.value = false
    pendingFiles.value = []
    pendingImages.value = []
  }

  return {
    building,
    progressText,
    showKeyDialog,
    clickImageToLayout,
    requestImageToLayout,
    onKeySaved,
    onKeyDialogClosed,
  }
}
