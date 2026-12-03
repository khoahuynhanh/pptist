import type { ShallowRef } from 'vue'
import { storeToRefs } from 'pinia'
import { useMainStore } from '@/store'
import type { CreateElementSelectionData } from '@/types/edit'
import useCreateElement from '@/hooks/useCreateElement'

export default (viewportRef: ShallowRef<HTMLElement | null>) => {
  const mainStore = useMainStore()
  const { canvasScale, creatingElement } = storeToRefs(mainStore)

  // Kéo vẽ quá tay sẽ tràn ra ngoài slide: kẹp khung chọn vào trong slide
  // (chỉ áp cho lúc VẼ MỚI — kéo di chuyển phần tử có sẵn vẫn tự do).
  const clampPointToViewport = (x: number, y: number, viewportRect: DOMRect) => ({
    x: Math.min(Math.max(x, viewportRect.x), viewportRect.x + viewportRect.width),
    y: Math.min(Math.max(y, viewportRect.y), viewportRect.y + viewportRect.height),
  })

  // 通过鼠标框选时的起点和终点，计算选区的位置大小
  const formatCreateSelection = (selectionData: CreateElementSelectionData) => {
    const { start, end } = selectionData

    if (!viewportRef.value) return
    const viewportRect = viewportRef.value.getBoundingClientRect()

    const [startX, startY] = start
    const [endX, endY] = end
    const p1 = clampPointToViewport(startX, startY, viewportRect)
    const p2 = clampPointToViewport(endX, endY, viewportRect)
    const minX = Math.min(p1.x, p2.x)
    const maxX = Math.max(p1.x, p2.x)
    const minY = Math.min(p1.y, p2.y)
    const maxY = Math.max(p1.y, p2.y)

    const left = (minX - viewportRect.x) / canvasScale.value
    const top = (minY - viewportRect.y) / canvasScale.value
    const width = (maxX - minX) / canvasScale.value
    const height = (maxY - minY) / canvasScale.value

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
    const p1 = clampPointToViewport(startX, startY, viewportRect)
    const p2 = clampPointToViewport(endX, endY, viewportRect)
    const minX = Math.min(p1.x, p2.x)
    const maxX = Math.max(p1.x, p2.x)
    const minY = Math.min(p1.y, p2.y)
    const maxY = Math.max(p1.y, p2.y)

    const left = (minX - viewportRect.x) / canvasScale.value
    const top = (minY - viewportRect.y) / canvasScale.value
    const width = (maxX - minX) / canvasScale.value
    const height = (maxY - minY) / canvasScale.value

    // Kéo hoàn toàn ngoài slide thì không tạo đường thẳng
    if (width <= 0 && height <= 0) return

    const _start: [number, number] = [
      p1.x === minX ? 0 : width,
      p1.y === minY ? 0 : height,
    ]
    const _end: [number, number] = [
      p2.x === minX ? 0 : width,
      p2.y === minY ? 0 : height,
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
