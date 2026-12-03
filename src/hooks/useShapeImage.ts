import { useSlidesStore } from '@/store'
import type { PPTShapeElement } from '@/types/slides'
import { compressImageFile } from '@/utils/imageCompress'
import message from '@/utils/message'
import useHistorySnapshot from '@/hooks/useHistorySnapshot'

// Chèn hình từ PC vào shape: gán ảnh làm pattern fill của shape
// (render có sẵn ưu tiên pattern, xem BaseShapeElement + PatternDefs).
// Đi qua updateElement chuẩn + 1 lần addHistorySnapshot nên Ctrl+Z
// hoàn tác được về shape trơn như trước.
export default () => {
  const slidesStore = useSlidesStore()
  const { addHistorySnapshot } = useHistorySnapshot()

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
        // Pattern và gradient là 2 kiểu tô loại trừ nhau: bỏ gradient
        // trước khi gán pattern (giống updateFillType('pattern')).
        slidesStore.removeElementProps({ id: shapeId, propName: 'gradient' })
        const props: Partial<PPTShapeElement> = {
          pattern: dataURL,
          patternOffsetX: 0,
          patternOffsetY: 0,
          patternScale: 1,
        }
        slidesStore.updateElement({ id: shapeId, props })
        addHistorySnapshot()
      })
    }
    input.click()
  }

  return { insertImageIntoShape }
}
