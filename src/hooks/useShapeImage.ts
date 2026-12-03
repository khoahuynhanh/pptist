import { storeToRefs } from 'pinia'
import { useSlidesStore, useMainStore } from '@/store'
import type { PPTShapeElement } from '@/types/slides'
import { compressImageFile } from '@/utils/imageCompress'
import { getPatternImageSize } from '@/utils/shapePatternCrop'
import message from '@/utils/message'
import useHistorySnapshot from '@/hooks/useHistorySnapshot'

// Chèn hình từ PC vào shape: gán ảnh làm pattern fill của shape
// (render có sẵn ưu tiên pattern, xem BaseShapeElement + PatternDefs).
// Đi qua updateElement chuẩn + 1 lần addHistorySnapshot nên Ctrl+Z
// hoàn tác được về shape trơn như trước.
export default () => {
  const slidesStore = useSlidesStore()
  const { activeElementList } = storeToRefs(useMainStore())
  const { addHistorySnapshot } = useHistorySnapshot()

  // Gán cùng một ảnh làm pattern fill cho nhiều shape.
  // Mỗi shape: bỏ gradient (pattern và gradient loại trừ nhau) rồi gán
  // pattern + offset 0/0 + scale 1; chỉ 1 lần addHistorySnapshot cho cả
  // đợt nên Ctrl+Z hoàn tác toàn bộ trong 1 bước.
  const applyImageToShapes = (shapeIds: string[], dataUrl: string) => {
    for (const shapeId of shapeIds) {
      // Pattern và gradient là 2 kiểu tô loại trừ nhau: bỏ gradient
      // trước khi gán pattern (giống updateFillType('pattern')).
      slidesStore.removeElementProps({ id: shapeId, propName: 'gradient' })
      const props: Partial<PPTShapeElement> = {
        pattern: dataUrl,
        patternOffsetX: 0,
        patternOffsetY: 0,
        patternScale: 1,
      }
      slidesStore.updateElement({ id: shapeId, props })
    }
    addHistorySnapshot()
    // Đo tỉ lệ ảnh phụ sau khi gán (không snapshot thêm — aspect chỉ là dữ
    // liệu phụ để tính bù khi patternKeepSize bật, snapshot của lần gán
    // ảnh đã có).
    getPatternImageSize(dataUrl).then(size => {
      if (!size) return
      for (const shapeId of shapeIds) {
        slidesStore.updateElement({ id: shapeId, props: { patternImageAspect: size.width / size.height } })
      }
    })
  }

  // Dán ảnh vào các shape đang chọn (nếu được): chỉ áp dụng khi đang chọn
  // ít nhất 1 phần tử, TẤT CẢ đều là shape và không bị khóa. Trả về true
  // khi đã gán (kèm toast), false khi điều kiện không thỏa — caller giữ
  // nguyên hành vi dán thường (tạo phần tử ảnh mới).
  const applyImageToSelectedShapes = (dataUrl: string) => {
    const selectedShapes = activeElementList.value
    if (!selectedShapes.length) return false
    if (!selectedShapes.every(el => el.type === 'shape' && !el.lock)) return false
    applyImageToShapes(selectedShapes.map(el => el.id), dataUrl)
    message.success('Đã dán hình vào shape')
    return true
  }

  const insertImageIntoShape = (shapeId: string) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = 'image/*'
    input.onchange = () => {
      const file = input.files?.[0]
      // User bấm hủy hộp chọn file thì không làm gì, không báo lỗi.
      if (!file) return
      if (!file.type.startsWith('image/')) {
        message.error('Vui lòng chọn file ảnh')
        return
      }
      // Chèn hình vào shape: nén trước khi gán làm pattern (PNG alpha giữ PNG).
      compressImageFile(file).then(({ dataUrl }) => {
        const dataURL = dataUrl
        if (!dataURL.startsWith('data:image/')) {
          message.error('Không đọc được file ảnh, thử file khác')
          return
        }
        applyImageToShapes([shapeId], dataURL)
      })
    }
    input.click()
  }

  return { insertImageIntoShape, applyImageToShapes, applyImageToSelectedShapes }
}
