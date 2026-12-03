import { nanoid } from 'nanoid'
import { storeToRefs } from 'pinia'
import { useSlidesStore } from '@/store'
import type { PPTElement, PPTImageElement, PPTShapeElement } from '@/types/slides'
import message from '@/utils/message'
import useHistorySnapshot from '@/hooks/useHistorySnapshot'

// Màu xám đặc dùng thay cho hình
const GRAY_FILL = '#808080'

// Hình chữ nhật phủ kín khung (chỉ dùng lệnh M/L/Z nên khi xuất PPTX
// vẫn là shape thật, không bị chuyển thành ảnh như các shape "special")
const GRAY_RECT_VIEWBOX: [number, number] = [100, 100]
const GRAY_RECT_PATH = 'M 0 0 L 100 0 L 100 100 L 0 100 Z'

export default () => {
  const slidesStore = useSlidesStore()
  const { slides } = storeToRefs(slidesStore)
  const { addHistorySnapshot } = useHistorySnapshot()

  // Chỉ đổi phần tử hình, và shape đang tô bằng ảnh (pattern).
  // Chỉ bỏ qua ảnh nền slide đã được đánh dấu rõ (imageType === 'background').
  // KHÔNG bỏ qua theo chiều rộng nữa: nhiều deck thật (VD deck bản tin công ty)
  // mỗi slide là 1 ảnh PNG/JPG phủ kín slide — ảnh trong đó chính là nội dung
  // (hình chụp, icon...) chứ không phải ảnh nền; ngưỡng rộng cũ (>1700/1920
  // chiều rộng slide) đã bỏ qua toàn bộ các ảnh này nên bấm không đổi gì.
  // Nền của slide (slide.background) không phải phần tử nên không bị đụng tới.
  const isConvertible = (el: PPTElement): el is PPTImageElement | PPTShapeElement => {
    if (el.type === 'image') return el.imageType !== 'background'
    if (el.type === 'shape') return !!el.pattern
    return false
  }

  const toGrayBlock = (el: PPTImageElement | PPTShapeElement): PPTShapeElement => {
    const shape: PPTShapeElement = {
      type: 'shape',
      id: nanoid(10),
      left: el.left,
      top: el.top,
      width: el.width,
      height: el.height,
      rotate: el.rotate,
      viewBox: GRAY_RECT_VIEWBOX,
      path: GRAY_RECT_PATH,
      fill: GRAY_FILL,
      fixedRatio: false,
    }
    if (el.groupId) shape.groupId = el.groupId
    if (el.lock) shape.lock = el.lock
    if (el.name) shape.name = el.name
    return shape
  }

  // Đổi toàn bộ hình trên tất cả slide thành khối xám, một bước Undo duy nhất
  const convertImagesToGray = () => {
    let count = 0
    let skippedBackground = 0
    const newSlides = slides.value.map(slide => {
      const elements = slide.elements.map(el => {
        if (el.type === 'image' && el.imageType === 'background') {
          skippedBackground++
          return el
        }
        if (!isConvertible(el)) return el
        count++
        return toGrayBlock(el)
      })
      return { ...slide, elements }
    })

    if (!count) {
      message.warning('Không có hình nào để đổi')
      return
    }

    slidesStore.setSlides(newSlides)
    addHistorySnapshot()
    message.success(`Đã đổi ${count} hình thành khối xám${skippedBackground ? ` (bỏ qua ${skippedBackground} ảnh nền)` : ''}`)
  }

  return { convertImagesToGray }
}
