import type { ShallowRef } from 'vue'
import { storeToRefs } from 'pinia'
import { useMainStore, useSlidesStore } from '@/store'
import type { CreateElementSelectionData } from '@/types/edit'
import useCreateElement from '@/hooks/useCreateElement'

export default (viewportRef: ShallowRef<HTMLElement | null>) => {
  const mainStore = useMainStore()
  const { canvasScale, creatingElement } = storeToRefs(mainStore)
  const slidesStore = useSlidesStore()
  const { viewportSize, viewportRatio } = storeToRefs(slidesStore)

  // Kéo vẽ quá tay sẽ tràn ra ngoài slide: kẹp khung chọn vào trong slide
  // (chỉ áp cho lúc VẼ MỚI — kéo di chuyển phần tử có sẵn vẫn tự do).
  //
  // QUAN TRỌNG: phải kẹp trong TOẠ ĐỘ SLIDE, không được kẹp bằng
  // viewportRect.width/height. Phần tử .viewport không có kích thước riêng
  // (kích thước nằm ở .viewport-wrapper qua viewportStyles, còn .viewport
  // chỉ có transform: scale) và mọi phần tử con của nó đều position:
  // absolute, nên getBoundingClientRect() của .viewport là 0×0. Kẹp điểm
  // theo rect 0×0 sẽ ép mọi khung chọn sụp thành 1 điểm rồi bị chặn bởi
  // điều kiện width/height <= 0 — vẽ shape/hộp chữ/đường thẳng đều không
  // tạo ra phần tử nào (hồi quy sau c9eef23). Chỉ gốc rect.x/rect.y của
  // .viewport là đúng (transform-origin 0 0, nằm đúng góc trái-trên của
  // slide), nên đổi điểm chuột sang toạ độ slide rồi kẹp theo kích thước
  // slide thật lấy từ store (viewportSize, viewportRatio).
  const clampPointToSlide = (x: number, y: number, viewportRect: DOMRect): [number, number] => ([
    Math.min(Math.max((x - viewportRect.x) / canvasScale.value, 0), viewportSize.value),
    Math.min(Math.max((y - viewportRect.y) / canvasScale.value, 0), viewportSize.value * viewportRatio.value),
  ])

  // 通过鼠标框选时的起点和终点，计算选区的位置大小
  const formatCreateSelection = (selectionData: CreateElementSelectionData) => {
    const { start, end } = selectionData

    if (!viewportRef.value) return
    const viewportRect = viewportRef.value.getBoundingClientRect()

    const [startX, startY] = start
    const [endX, endY] = end
    const [p1x, p1y] = clampPointToSlide(startX, startY, viewportRect)
    const [p2x, p2y] = clampPointToSlide(endX, endY, viewportRect)
    const minX = Math.min(p1x, p2x)
    const maxX = Math.max(p1x, p2x)
    const minY = Math.min(p1y, p2y)
    const maxY = Math.max(p1y, p2y)

    const left = minX
    const top = minY
    const width = maxX - minX
    const height = maxY - minY

    // Kéo hoàn toàn ngoài slide thì không tạo phần tử
    if (width <= 0 || height <= 0) return

    return { left, top, width, height }
  }

  // 通过鼠标框选时的起点和终点，计算线条在画布中的位置和起点终点
  const formatCreateSelectionForLine = (selectionData: CreateElementSelectionData) => {
    const { start, end } = selectionData

    if (!viewportRef.value) return
    const viewportRect = viewportRef.value.getBoundingClientRect()

    const [startX, startY] = start
    const [endX, endY] = end
    const [p1x, p1y] = clampPointToSlide(startX, startY, viewportRect)
    const [p2x, p2y] = clampPointToSlide(endX, endY, viewportRect)
    const minX = Math.min(p1x, p2x)
    const maxX = Math.max(p1x, p2x)
    const minY = Math.min(p1y, p2y)
    const maxY = Math.max(p1y, p2y)

    const left = minX
    const top = minY
    const width = maxX - minX
    const height = maxY - minY

    // Kéo hoàn toàn ngoài slide thì không tạo đường thẳng
    if (width <= 0 && height <= 0) return

    const _start: [number, number] = [
      p1x === minX ? 0 : width,
      p1y === minY ? 0 : height,
    ]
    const _end: [number, number] = [
      p2x === minX ? 0 : width,
      p2y === minY ? 0 : height,
    ]

    return {
      left,
      top,
      start: _start,
      end: _end,
      startBinding: selectionData.startBinding,
      endBinding: selectionData.endBinding,
    }
  }

  const { createTextElement, createShapeElement, createLineElement } = useCreateElement()

  // 根据鼠标选区的位置大小插入元素
  const insertElementFromCreateSelection = (selectionData: CreateElementSelectionData) => {
    if (!creatingElement.value) return

    const type = creatingElement.value.type
    if (type === 'text') {
      const position = formatCreateSelection(selectionData)
      position && createTextElement(position, { vertical: creatingElement.value.vertical })
    }
    else if (type === 'shape') {
      const position = formatCreateSelection(selectionData)
      position && createShapeElement(position, creatingElement.value.data)
    }
    else if (type === 'line') {
      const position = formatCreateSelectionForLine(selectionData)
      position && createLineElement(position, creatingElement.value.data)
    }
    mainStore.setCreatingElement(null)
  }

  return {
    formatCreateSelection,
    insertElementFromCreateSelection,
  }
}
