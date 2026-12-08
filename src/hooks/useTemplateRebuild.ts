// Ảnh → Mẫu sạch kiểu Genki: chọn 1 hoặc nhiều hình, Gemini chỉ trích
// xuất NỘI DUNG (không hỏi tọa độ — xem services/index.ts), app dựng 1
// slide mới cho mỗi hình theo mẫu Genki cố định (xem
// utils/templateRebuild): nền trắng, header + vạch gradient, tiêu đề xanh,
// chip nhãn, khối body, thẻ bước, thẻ thành viên, footer navy.
//
// KHÁC Ảnh → Layout (tách layer theo tọa độ Gemini, vỡ 3 lần): bố cục
// tính sẵn trong code nên không thể lệch; chữ dài tự co vừa khung cố định
// bằng autofit đã có (fitTextBox của tính năng dịch).
//
// Hoàn tác: toàn bộ đợt bọc trong MỘT snapshot: flush trước khi chạy, 1
// snapshot sau khi xong — một Ctrl+Z gỡ hết (kể cả khi 1 slide giữa đợt
// bị lỗi và dừng lại).
//
// Chất lượng hình — tối thiểu 72dpi (xem trên PC): logo/minh họa/avatar
// đều cắt từ FILE GỐC đủ độ phân giải, không nén/thu nhỏ. File gốc vốn đã
// dưới 72dpi ở kích thước hiển thị thì báo mờ rõ trong thông báo hoàn tất.

import { ref } from 'vue'
import { nanoid } from 'nanoid'
import { jsonrepair } from 'jsonrepair'
import { geminiExtractSlideContent, getGeminiApiKey, mapGeminiTextError } from '@/services'
import { useSlidesStore, useSnapshotStore } from '@/store'
import useHistorySnapshot from '@/hooks/useHistorySnapshot'
import message from '@/utils/message'
import { fitTextBox } from '@/utils/translateAutofit'
import type { PPTElement, PPTTextElement, Slide } from '@/types/slides'
import {
  MIN_DPI,
  checkPictureSharpness,
  cropImageRegion,
  fitPictureRect,
  prepareImageFile,
  type LoadedImage,
} from '@/utils/imageToLayout'
import { buildTemplateSlide, sanitizeTemplateContent } from '@/utils/templateRebuild'

const stripJsonFence = (raw: string): string =>
  raw.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim()

const parseContentJson = (raw: string): unknown => {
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
  // (Chung logic với hooks/useImageToLayout — giữ 2 bản để mỗi tính năng
  // tự chạy độc lập, không phụ thuộc nhau.)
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

  const runTemplateRebuild = async (files: File[]) => {
    const slidesStore = useSlidesStore()
    const snapshotStore = useSnapshotStore()
    const slideWidth = slidesStore.viewportSize
    const slideHeight = slidesStore.viewportSize * slidesStore.viewportRatio
    const apiKey = getGeminiApiKey()

    building.value = true
    let convertedCount = 0
    let failedSlide = 0
    let failedReason = ''
    const warnings: string[] = []
    try {
      if (!apiKey) throw new Error('Chưa nhập key Gemini')
      if (!files.length) {
        message.info('Chưa chọn hình nào')
        return
      }

      await flushHistorySnapshots()

      for (let i = 0; i < files.length; i++) {
        const file = files[i]
        progressText.value = `Đang dựng slide ${i + 1}/${files.length}...`
        try {
          const loaded: LoadedImage = await prepareImageFile(file)

          // Độ nét hình: logo/minh họa/avatar đều cắt từ file gốc. Dưới
          // 72dpi thì ảnh cắt ra sẽ mờ — báo rõ, không im lặng.
          const picRect = fitPictureRect(loaded.width, loaded.height, slideWidth, slideHeight)
          const sharp = checkPictureSharpness(loaded.width, loaded.height, picRect)
          if (!sharp.ok) {
            warnings.push(`"${file.name}" chỉ đạt ${Math.round(sharp.dpi)}dpi (hình gốc ${loaded.width}×${loaded.height}) — logo/minh họa cắt ra sẽ hơi mờ`)
          }

          const raw = await geminiExtractSlideContent(
            loaded.smallBase64,
            loaded.smallMimeType,
            apiKey,
          )
          const content = sanitizeTemplateContent(parseContentJson(raw))
          if (!content) throw new Error('Gemini không nhận ra nội dung trong hình này')

          const built = await buildTemplateSlide(content, {
            slideSize: { width: slideWidth, height: slideHeight },
            imgSize: { width: loaded.width, height: loaded.height },
            cropImage: (box) => cropImageRegion(loaded, box),
          })
          const autofit = autofitBuiltTexts(built.elements, slideHeight)
          if (autofit.stillOverflowing.length) {
            warnings.push(`"${file.name}": ${autofit.stillOverflowing.length} ô chữ vẫn tràn dù đã co nhỏ nhất ("${autofit.stillOverflowing.slice(0, 2).join('", "')}") — sửa tay lại giúp mình`)
          }

          const newSlide: Slide = {
            id: nanoid(10),
            elements: built.elements,
            background: built.background,
          }
          slidesStore.addSlide(newSlide)
          convertedCount++
        }
        catch (err: any) {
          failedSlide = i + 1
          failedReason = mapGeminiTextError(err)
          break
        }
      }

      if (!convertedCount) {
        message.error(failedReason || 'Không dựng được slide nào')
        return
      }

      // MỘT snapshot cho toàn bộ đợt: một Ctrl+Z gỡ hết.
      await snapshotStore.addSnapshot()

      const parts: string[] = [`Đã dựng xong ${convertedCount} slide theo mẫu Genki.`]
      if (failedSlide > 0) parts.push(`Slide ${failedSlide} lỗi, đã dừng lại: ${failedReason}.`)
      if (warnings.length) parts.push(`Lưu ý: ${warnings.join(' ')}`)
      const summary = parts.join(' ')
      if (failedSlide > 0 || warnings.length) message.warning(summary)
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

  // Bấm mục menu "Ảnh → Mẫu sạch": luôn mở hộp chọn file (không có đường
  // tách ảnh đang chọn như Ảnh → Layout — mẫu sạch dựng slide mới từ file).
  const clickTemplateRebuild = (): 'pick-files' | 'need-key' | 'busy' => {
    if (building.value) {
      message.info('Đang dựng slide, vui lòng chờ...')
      return 'busy'
    }
    if (!getGeminiApiKey()) {
      showKeyDialog.value = true
      return 'need-key'
    }
    return 'pick-files'
  }

  // Hộp chọn file vừa chọn xong: có key thì chạy ngay, chưa có key thì
  // hỏi key một lần rồi chạy tiếp đợt đang chờ.
  const requestTemplateRebuild = (files: FileList | File[]): 'started' | 'need-key' | 'busy' => {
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
    void runTemplateRebuild(list)
    return 'started'
  }

  // Hộp thoại key vừa lưu xong: đóng hộp thoại rồi chạy tiếp đợt đang chờ
  // (nếu có); chưa chọn file thì trả true để header mở hộp chọn file.
  const onKeySaved = (): boolean => {
    showKeyDialog.value = false
    const files = pendingFiles.value
    pendingFiles.value = []
    if (files.length) {
      void runTemplateRebuild(files)
      return false
    }
    return true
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
    clickTemplateRebuild,
    requestTemplateRebuild,
    onKeySaved,
    onKeyDialogClosed,
  }
}
