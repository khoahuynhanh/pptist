// Ảnh → Layout: chọn 1 hoặc nhiều hình, Gemini đọc hình rồi tự dựng slide
// mới với các phần tử SỬA ĐƯỢC (ô chữ, hình khối, ảnh cắt từ gốc) —
// tuyệt đối KHÔNG dán nguyên hình làm nền.
//
// Luồng: bấm mục menu "Ảnh → Layout" trong EditorHeader
//   -> chưa có key Gemini thì mở hộp thoại nhập key một lần, lưu xong chạy
//      tiếp; đã có key thì chạy luôn cả đợt, hiện tiến trình, xong báo hoàn tất.
//   -> toàn bộ slide dựng xong bọc trong MỘT snapshot hoàn tác: một Ctrl+Z
//      gỡ hết (kể cả khi 1 slide giữa đợt bị lỗi và dừng lại).
//
// Quy tắc dựng slide:
// - Mỗi ảnh tạo 1 slide mới chèn sau slide hiện tại, theo thứ tự đã chọn.
// - Gemini chỉ phân tích bố cục (trả JSON); app tự map tọa độ + dựng element.
// - Vùng photo được CẮT đúng vùng đó từ ảnh gốc bằng canvas (giữ tỉ lệ).
// - Chữ chép nguyên văn từ ảnh, font theo ngôn ngữ: có kana/kanji thì
//   Meiryo, còn lại Roboto (đúng quy tắc đã chốt cho tính năng dịch).

import { ref } from 'vue'
import { jsonrepair } from 'jsonrepair'
import { geminiAnalyzeImage, getGeminiApiKey, mapGeminiTextError } from '@/services'
import { useSlidesStore, useSnapshotStore } from '@/store'
import useHistorySnapshot from '@/hooks/useHistorySnapshot'
import message from '@/utils/message'
import {
  buildSlideFromAnalysis,
  cropImageRegion,
  prepareImageFile,
  sanitizeAnalysis,
  type LoadedImage,
} from '@/utils/imageToLayout'

// Prompt phân tích bố cục slide (tiếng Anh cho model bám JSON chắc hơn;
// nội dung chữ trong ảnh được chép nguyên văn, không dịch).
const LAYOUT_PROMPT = `You are an expert slide-layout analyst. Analyze this photo of a presentation slide and return ONLY ONE JSON object, no text outside JSON, no code block fences.
# Rules
- Copy ALL visible text verbatim, in its original language (Vietnamese and Japanese alike). Do not translate, summarize, invent, or omit any text — including small footer text, page numbers, and captions.
- Regions that are photos, illustrations, logos, or drawings are "photo" elements: describe only the region with a short label, do not try to read text inside them.
- Coordinates are relative 0-1000 with origin at the top-left: x/y is the top-left corner, w/h is the size. Keep every element inside 0-1000.
- If a text sits on top of a colored panel, output BOTH the shape (panel) and the text element.
# JSON shape
{
  "background": "#ffffff",
  "elements": [
    {"type":"text","x":0,"y":0,"w":100,"h":50,"text":"...","fontSize":"S","bold":false,"color":"#333333","align":"left"},
    {"type":"shape","x":0,"y":0,"w":100,"h":50,"fill":"#ddebf7","rounded":true},
    {"type":"photo","x":0,"y":0,"w":100,"h":50,"label":"logo"}
  ]
}
# Field notes
- fontSize: "S" = small body/caption (~18px), "M" = body text (~28px), "L" = title/heading (~44px) at 1280px slide width.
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

  const runImageToLayout = async (files: File[]) => {
    const slidesStore = useSlidesStore()
    const snapshotStore = useSnapshotStore()
    const slideWidth = slidesStore.viewportSize
    const slideHeight = slidesStore.viewportSize * slidesStore.viewportRatio
    const apiKey = getGeminiApiKey()

    building.value = true
    let builtCount = 0
    let failedSlide = 0
    let failedReason = ''
    try {
      if (!apiKey) throw new Error('Chưa nhập key Gemini')
      if (!files.length) {
        message.info('Chưa chọn hình nào')
        return
      }

      // Ghi lại snapshot đang chờ (nếu có) trước khi dựng để một Ctrl+Z
      // sau này gỡ đúng toàn bộ slide mới, không lẫn với lần sửa trước.
      await flushHistorySnapshots()

      for (let i = 0; i < files.length; i++) {
        const file = files[i]
        progressText.value = `Đang dựng slide ${i + 1}/${files.length}...`
        try {
          const loaded: LoadedImage = await prepareImageFile(file)
          const raw = await geminiAnalyzeImage(
            loaded.smallBase64,
            loaded.smallMimeType,
            LAYOUT_PROMPT,
            apiKey,
            { systemInstruction: LAYOUT_SYSTEM_INSTRUCTION, temperature: 0.2 },
          )
          const analysis = sanitizeAnalysis(parseAnalysisJson(raw))
          if (!analysis || !analysis.elements || !analysis.elements.length) {
            throw new Error('Gemini không nhận ra bố cục trong hình này')
          }
          const slide = await buildSlideFromAnalysis(
            analysis,
            { width: loaded.width, height: loaded.height },
            { width: slideWidth, height: slideHeight },
            (box) => cropImageRegion(loaded, box),
          )
          // Chèn ngay sau slide hiện tại (addSlide chèn sau slideIndex và
          // dời slideIndex tới slide mới nên các slide dựng sau nối tiếp
          // đúng thứ tự đã chọn).
          slidesStore.addSlide(slide)
          builtCount++
        }
        catch (err: any) {
          // Dừng cả đợt, giữ lại các slide đã dựng xong.
          failedSlide = i + 1
          failedReason = mapGeminiTextError(err)
          break
        }
      }

      if (!builtCount) {
        message.error(failedReason || 'Không dựng được slide nào')
        return
      }

      // MỘT snapshot cho toàn bộ đợt dựng: một Ctrl+Z gỡ hết.
      await snapshotStore.addSnapshot()
      if (failedSlide > 0) {
        message.warning(`Đã dựng xong ${builtCount}/${files.length} slide. Slide ${failedSlide} lỗi, đã dừng lại: ${failedReason}`)
      }
      else {
        message.success(`Đã dựng xong ${builtCount} slide từ ảnh. Bấm vào từng ô chữ để sửa.`)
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
