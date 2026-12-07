import { onBeforeUnmount, watch, type Ref } from 'vue'
import { storeToRefs } from 'pinia'
import { useMainStore, useSlidesStore } from '@/store'
import type { PPTElement, PPTShapeElement } from '@/types/slides'
import useHistorySnapshot from '@/hooks/useHistorySnapshot'
import {
  normalizePathToEditCommands,
  encodeEditCommands,
  getPathNodes,
  movePathNode,
  screenDeltaToViewBox,
  type EditCommand,
} from '@/utils/svgPathParser'

// Chế độ "Sửa điểm": kéo node neo trên đường viền shape để đổi hình dạng.
// - Node đỉnh = điểm cuối mỗi lệnh M/L/C; node điều khiển = 2 điểm kiểm soát của C.
// - Kéo node lần đầu trên shape có công thức sẽ chuyển shape thành hình tự do
//   (xóa pathFormula/keypoints) — nếu giữ công thức thì lần resize sau sẽ tính
//   lại path từ công thức và xóa sạch phần sửa. Chuyển đổi nằm trong cùng 1 lần
//   commit ở mouseup nên 1 lần Ctrl+Z khôi phục cả công thức.
// - viewBox/path giữ nguyên hệ tọa độ cũ (không đóng băng viewBox): shape không
//   công thức vốn resize bằng transform SVG theo viewBox sẵn có, nên hình vẽ
//   ra không đổi sau khi chuyển đổi.
// - Tọa độ node trên màn hình = (tọa độ viewBox × tỉ lệ render) × canvasScale,
//   đã bù xoay -rotate và lật flipH/flipV (xem screenDeltaToViewBox).

export default (
  elementList: Ref<PPTElement[]>,
  canvasScale: Ref<number>,
) => {
  const mainStore = useMainStore()
  const slidesStore = useSlidesStore()
  const { editingShapePointsElementId, activeElementIdList } = storeToRefs(mainStore)
  const { addHistorySnapshot } = useHistorySnapshot()

  const exitEditPointsMode = () => {
    if (editingShapePointsElementId.value) mainStore.setEditingShapePointsElementId('')
  }

  // Esc thoát chế độ (chỉ lắng nghe khi đang trong chế độ)
  const onKeydown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') exitEditPointsMode()
  }
  watch(editingShapePointsElementId, (elId) => {
    if (elId) document.addEventListener('keydown', onKeydown)
    else document.removeEventListener('keydown', onKeydown)
  })

  // Đổi lựa chọn sang phần tử khác (hoặc bỏ chọn, đổi slide — các luồng này
  // đều xóa lựa chọn) thì thoát chế độ
  watch(activeElementIdList, (list) => {
    const elId = editingShapePointsElementId.value
    if (elId && !(list.length === 1 && list[0] === elId)) exitEditPointsMode()
  })

  onBeforeUnmount(() => {
    document.removeEventListener('keydown', onKeydown)
  })

  const editShapePoint = (e: MouseEvent | TouchEvent, element: PPTShapeElement, nodeIndex: number) => {
    const isTouchEvent = !(e instanceof MouseEvent)
    if (isTouchEvent && (!e.changedTouches || !e.changedTouches[0])) return

    const nodes = getPathNodes(element.path)
    const node = nodes[nodeIndex]
    if (!node) return

    let originCommands: EditCommand[]
    try {
      originCommands = normalizePathToEditCommands(element.path)
    }
    catch {
      return
    }

    let isMouseDown = true
    const startPageX = isTouchEvent ? e.changedTouches[0].pageX : e.pageX
    const startPageY = isTouchEvent ? e.changedTouches[0].pageY : e.pageY

    const rotate = element.rotate || 0
    const renderScaleX = element.width / (element.viewBox[0] || 1)
    const renderScaleY = element.height / (element.viewBox[1] || 1)

    const handleMousemove = (e: MouseEvent | TouchEvent) => {
      if (!isMouseDown) return

      const currentPageX = e instanceof MouseEvent ? e.pageX : e.changedTouches[0].pageX
      const currentPageY = e instanceof MouseEvent ? e.pageY : e.changedTouches[0].pageY

      // Delta chuột (px màn hình) → px canvas → px viewBox, đã bù xoay/lật
      const { dx, dy } = screenDeltaToViewBox(
        (currentPageX - startPageX) / canvasScale.value,
        (currentPageY - startPageY) / canvasScale.value,
        rotate,
        renderScaleX,
        renderScaleY,
        !!element.flipH,
        !!element.flipV,
      )

      // Tính lại từ ORIGIN mỗi lần di chuột (không cộng dồn, không trôi)
      const newCommands = movePathNode(originCommands, node, dx, dy)
      const newPath = encodeEditCommands(newCommands)

      elementList.value = elementList.value.map(el => {
        if (el.id === element.id) {
          return {
            ...el,
            path: newPath,
            pathFormula: undefined,
            keypoints: undefined,
          }
        }
        return el
      })
    }

    const handleMouseup = (e: MouseEvent | TouchEvent) => {
      isMouseDown = false

      document.ontouchmove = null
      document.ontouchend = null
      document.onmousemove = null
      document.onmouseup = null

      const currentPageX = e instanceof MouseEvent ? e.pageX : e.changedTouches[0].pageX
      const currentPageY = e instanceof MouseEvent ? e.pageY : e.changedTouches[0].pageY

      if (startPageX === currentPageX && startPageY === currentPageY) return

      slidesStore.updateSlide({ elements: elementList.value })
      addHistorySnapshot()
    }

    if (isTouchEvent) {
      document.ontouchmove = handleMousemove
      document.ontouchend = handleMouseup
    }
    else {
      document.onmousemove = handleMousemove
      document.onmouseup = handleMouseup
    }
  }

  return {
    editShapePoint,
    exitEditPointsMode,
  }
}
