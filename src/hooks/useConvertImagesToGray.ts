import { nanoid } from 'nanoid'
import { storeToRefs } from 'pinia'
import { useSlidesStore } from '@/store'
import type { PPTElement, PPTImageElement, PPTShapeElement } from '@/types/slides'
import message from '@/utils/message'
import useHistorySnapshot from '@/hooks/useHistorySnapshot'

// Màu xám đặc dùng thay cho hình
const GRAY_FILL = '#808080'
// Ngưỡng coi là ảnh nền: rộng hơn 1700px trên thang slide rộng 1920px
const BACKGROUND_WIDTH_RATIO = 1700 / 1920

// Hình chữ nhật phủ kín khung (chỉ dùng lệnh M/L/Z nên khi xuất PPTX
// vẫn là shape thật, không bị chuyển thành ảnh như các shape "special")
const GRAY_RECT_VIEWBOX: [number, number] = [100, 100]
const GRAY_RECT_PATH = 'M 0 0 L 100 0 L 100 100 L 0 100 Z'

export default () => {
  const slidesStore = useSlidesStore()
  const { slides, viewportSize } = storeToRefs(slidesStore)
  const { addHistorySnapshot } = useHistorySnapshot()

  // Chỉ đổi phần tử hình, và shape đang tô bằng ảnh (pattern).
  // Bỏ qua: ảnh nền slide (imageType === 'background') và mọi phần tử
  // rộng hơn 1700px theo thang slide rộng 1920px (coi như ảnh nền).
  // Nền của slide (slide.background) không phải phần tử nên không bị đụng tới.
  const isConvertible = (el: PPTElement): el is PPTImageElement | PPTShapeElement => {
    if (el.width > viewportSize.value * BACKGROUND_WIDTH_RATIO) return false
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
    const newSlides = slides.value.map(slide => {
      const elements = slide.elements.map(el => {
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
    message.success(`Đã đổi ${count} hình thành khối xám`)
  }

  return { convertImagesToGray }
}
