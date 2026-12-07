// Ảnh → Layout kiểu Canva Magic Layers: chọn 1 hoặc nhiều hình, Gemini
// đọc hình rồi TÁCH thành các layer SỬA ĐƯỢC (ô chữ, hình khối, ảnh cắt từ
// gốc) — tuyệt đối KHÔNG dán nguyên hình làm nền.
//
// Luồng (mỗi hình):
//   1. Chèn hình GỐC vào 1 slide mới (nằm vừa khung slide, letterbox căn
//      giữa nếu tỉ lệ khác) — user nhìn thấy hình đã đặt đúng vị trí.
//   2. Gemini phân tích hình (bản thu nhỏ tối đa 1280px CHỈ để phân tích,
//      không dùng hiển thị) và trả JSON bố cục.
//   3. App dựng các layer và THAY THẾ hình đó ngay tại chỗ (cùng slide),
//      tọa độ map theo rect thật của hình đã chèn — không dùng viewportSize
//      hay giả định kích thước slide nên không lệch tỉ lệ.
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
import { useSlidesStore, useSnapshotStore } from '@/store'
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
  prepareImageFile,
  sanitizeAnalysis,
  type LoadedImage,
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
- fontSize: a number = the font size in pixels as it appears in the image provided; or "S" (small caption), "M" (body text), "L" (title/heading).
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

          // 2. Gemini phân tích hình (bản thu nhỏ chỉ để phân tích).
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

          // 3. Dựng các layer thay thế hình ngay tại chỗ (neo theo rect
          // thật của hình đã chèn).
          const built = await buildSlideFromAnalysis(analysis, {
            picRect,
            slideSize: { width: slideWidth, height: slideHeight },
            imgSize: { width: loaded.width, height: loaded.height },
            smallWidth: loaded.smallWidth,
            cropImage: (box) => cropImageRegion(loaded, box),
          })
          for (const crop of built.lowDpiCrops) {
            warnings.push(`"${file.name}": ảnh "${crop.label}" chỉ đạt ${Math.round(crop.dpi)}dpi (gốc ${crop.pixelWidth}px) — sẽ hơi mờ`)
          }

          // 4. Chống tràn chữ: co cỡ chữ các ô vừa dựng cho vừa khung.
          const autofit = autofitBuiltTexts(built.elements, slideHeight)
          if (autofit.stillOverflowing.length) {
            warnings.push(`"${file.name}": ${autofit.stillOverflowing.length} ô chữ vẫn tràn dù đã co nhỏ nhất ("${autofit.stillOverflowing.slice(0, 2).join('", "')}") — sửa tay lại giúp mình`)
          }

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

  // Hộp thoại key vừa lưu xong: đóng hộp thoại rồi chạy tiếp đợt đang chờ.
  const onKeySaved = () => {
    showKeyDialog.value = false
    const files = pendingFiles.value
    pendingFiles.value = []
    if (files.length) void runImageToLayout(files)
  }

  // Đóng hộp thoại key mà không lưu: hủy luôn đợt đang chờ.
  const onKeyDialogClosed = () => {
    showKeyDialog.value = false
    pendingFiles.value = []
  }

  return {
    building,
    progressText,
    showKeyDialog,
    requestImageToLayout,
    onKeySaved,
    onKeyDialogClosed,
  }
}
