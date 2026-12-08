import { onBeforeUnmount, watch, type Ref } from 'vue'
import { storeToRefs } from 'pinia'
import { useMainStore, useSlidesStore } from '@/store'
import type { PPTElement, PPTShapeElement } from '@/types/slides'
import useHistorySnapshot from '@/hooks/useHistorySnapshot'
import message from '@/utils/message'
import {
  normalizePathToEditCommands,
  encodeEditCommands,
  getPathNodes,
  movePathNode,
  screenDeltaToViewBox,
  screenPointToViewBox,
  findNearestSegment,
  insertPointOnSegment,
  deletePathNode,
  countSubpathVertices,
  smoothenVertexToCurve,
  snapViewBoxPointToGrid,
  type EditCommand,
  type ShapePathNode,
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
// - Thêm điểm (kiểu Figma): bấm vào đoạn đường (segment) để chèn điểm mới ngay
//   tại chỗ bấm, kéo luôn trong cùng một lần bấm; mỗi lần thêm = 1 Ctrl+Z.
// - Xóa điểm (kiểu Figma): bấm vào node để chọn nó, bấm Delete/Backspace để
//   xóa; subpath kín giữ tối thiểu 3 đỉnh, subpath hở giữ tối thiểu 2 đỉnh.

/**
 * Xóa điểm neo đang chọn trong chế độ Sửa điểm (gọi từ phím Delete toàn cục
 * trong useGlobalHotkey). Trả true khi phím đã được xử lý — kể cả khi điểm
 * không xóa được (điểm điều khiển, chạm số điểm tối thiểu) — để Delete toàn
 * cục không xóa cả shape. Trả false khi không ở trong ngữ cảnh Sửa điểm
 * (chưa chọn điểm nào) để Delete giữ hành vi cũ: xóa cả phần tử.
 */
export const deleteSelectedEditPoint = (): boolean => {
  const mainStore = useMainStore()
  const slidesStore = useSlidesStore()
  const elId = mainStore.editingShapePointsElementId
  const nodeIndex = mainStore.selectedEditPointNodeIndex
  if (!elId || nodeIndex === null) return false

  // Nguồn phần tử đang sửa: master khi ở chế độ master, slide hiện tại khi
  // ở chế độ thường (cùng cách lấy như useDeleteElement).
  const elements = mainStore.isEditingMaster ? slidesStore.masterElements : slidesStore.currentSlide.elements
  const element = elements.find(el => el.id === elId)
  if (!element || element.type !== 'shape') return true

  let commands: EditCommand[]
  let nodes: ShapePathNode[]
  try {
    commands = normalizePathToEditCommands(element.path)
    nodes = getPathNodes(element.path)
  }
  catch {
    return true
  }
  const node = nodes[nodeIndex]
  // Chỉ đỉnh mới xóa được; điểm điều khiển thì Delete không làm gì (nhưng
  // vẫn nuốt phím để khỏi xóa cả shape).
  if (!node || node.kind !== 'vertex') return true

  const { vertices, closed } = countSubpathVertices(commands, node.commandIndex)
  if (vertices <= (closed ? 3 : 2)) {
    message.warning(closed ? 'Cần ít nhất 3 điểm để giữ hình kín' : 'Cần ít nhất 2 điểm để giữ đường vẽ')
    return true
  }

  const newPath = encodeEditCommands(deletePathNode(commands, node))
  // updateElement đã rẽ nhánh chế độ master như updateSlide nên ghi được cả
  // khi đang sửa master; pathFormula/keypoints xóa cùng commit để shape công
  // thức chuyển thành tự do ngay lần xóa đầu tiên.
  slidesStore.updateElement({
    id: elId,
    props: { path: newPath, pathFormula: undefined, keypoints: undefined },
  })
  useHistorySnapshot().addHistorySnapshot()
  mainStore.setSelectedEditPointNodeIndex(null)
  return true
}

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
    mainStore.setSelectedEditPointNodeIndex(null)
  }

  // Esc thoát chế độ (chỉ lắng nghe khi đang trong chế độ)
  const onKeydown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') exitEditPointsMode()
  }
  watch(editingShapePointsElementId, (elId) => {
    if (elId) document.addEventListener('keydown', onKeydown)
    else {
      document.removeEventListener('keydown', onKeydown)
      mainStore.setSelectedEditPointNodeIndex(null)
    }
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

  // Máy kéo node dùng chung cho kéo điểm có sẵn và kéo điểm mới thêm: tính
  // lại từ originCommands mỗi lần di chuột (không cộng dồn, không trôi);
  // mouseup commit 1 lần (updateSlide + snapshot = 1 Ctrl+Z).
  // commitEvenWithoutMove dùng cho thêm điểm: bấm mà không kéo vẫn commit
  // lần chèn (điểm mới đã nằm trên path).
  const startNodeDrag = (
    e: MouseEvent | TouchEvent,
    element: PPTShapeElement,
    node: ShapePathNode,
    originCommands: EditCommand[],
    commitEvenWithoutMove = false,
  ) => {
    const isTouchEvent = !(e instanceof MouseEvent)
    if (isTouchEvent && (!e.changedTouches || !e.changedTouches[0])) return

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
      let { dx, dy } = screenDeltaToViewBox(
        (currentPageX - startPageX) / canvasScale.value,
        (currentPageY - startPageY) / canvasScale.value,
        rotate,
        renderScaleX,
        renderScaleY,
        !!element.flipH,
        !!element.flipV,
      )

      // Bám lưới (nếu bật): snap vị trí đích tuyệt đối của node (gốc + delta)
      // về giao lưới gần nhất ở hệ slide, rồi tính lại delta từ gốc. Snap vị
      // trí tuyệt đối, không snap delta (snap delta sẽ lệch dần theo mỗi lần
      // di chuột vì delta tích lũy từ gốc). Bước snap = gridLineSize hiện tại.
      if (mainStore.snapToGrid && mainStore.gridLineSize > 0) {
        const snapped = snapViewBoxPointToGrid(
          element,
          { x: node.x + dx, y: node.y + dy },
          mainStore.gridLineSize,
        )
        dx = snapped.x - node.x
        dy = snapped.y - node.y
      }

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

      if (!commitEvenWithoutMove && startPageX === currentPageX && startPageY === currentPageY) return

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

  const editShapePoint = (e: MouseEvent | TouchEvent, element: PPTShapeElement, nodeIndex: number) => {
    const isTouchEvent = !(e instanceof MouseEvent)
    if (isTouchEvent && (!e.changedTouches || !e.changedTouches[0])) return

    const nodes = getPathNodes(element.path)
    const node = nodes[nodeIndex]
    if (!node) return

    // Bấm vào node là chọn nó (kéo hay chỉ click đều chọn, như Figma) để
    // Delete xóa đúng điểm này.
    mainStore.setSelectedEditPointNodeIndex(nodeIndex)

    // Lấy lại focus cho vùng vẽ: bấm nút "Sửa điểm" ở panel phải làm mất
    // focus (v-click-outside), nên phím Delete bị chặn ở cổng focus trong
    // useGlobalHotkey. Bắt chước dòng đầu của selectElement.
    if (!mainStore.editorAreaFocus) mainStore.setEditorareaFocus(true)

    let originCommands: EditCommand[]
    try {
      originCommands = normalizePathToEditCommands(element.path)
    }
    catch {
      return
    }

    startNodeDrag(e, element, node, originCommands)
  }

  // Thêm điểm kiểu Figma: bấm vào đoạn đường của shape để chèn điểm mới ngay
  // tại chỗ bấm, rồi kéo luôn trong cùng một lần bấm.
  const addShapePoint = (e: MouseEvent, element: PPTShapeElement) => {
    // Điểm bấm trên overlay (hệ px màn hình, chưa xoay) → tọa độ viewBox.
    // getScreenCTM tính đúng cả khi lớp operate đã xoay; rớt về offsetX khi
    // trình duyệt không hỗ trợ.
    const svgEl = (e.currentTarget as SVGPathElement | null)?.ownerSVGElement ?? null
    let offsetX = 0
    let offsetY = 0
    const ctm = svgEl?.getScreenCTM() ?? null
    if (ctm) {
      const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse())
      offsetX = pt.x
      offsetY = pt.y
    }
    else {
      offsetX = e.offsetX
      offsetY = e.offsetY
    }

    const renderScaleX = element.width / (element.viewBox[0] || 1)
    const renderScaleY = element.height / (element.viewBox[1] || 1)
    const { x, y } = screenPointToViewBox(
      offsetX,
      offsetY,
      element.width * canvasScale.value,
      element.height * canvasScale.value,
      canvasScale.value,
      renderScaleX,
      renderScaleY,
      !!element.flipH,
      !!element.flipV,
    )

    let commands: EditCommand[]
    try {
      commands = normalizePathToEditCommands(element.path)
    }
    catch {
      return
    }

    // Ngưỡng bắt segment 8px màn hình: đổi sang hệ màn hình qua tỉ lệ
    // render × canvasScale; xa hơn thì bỏ qua (không chèn điểm linh tinh).
    const seg = findNearestSegment(commands, x, y, renderScaleX * canvasScale.value, renderScaleY * canvasScale.value)
    if (!seg || seg.distance > 8) return

    // Bám lưới (nếu bật): snap điểm chèn về giao lưới gần nhất ở hệ slide.
    // Đoạn thẳng thì điểm mới nằm đúng giao lưới; đoạn cong thì tách tại t
    // rồi dời đỉnh mới về điểm đã snap (cong lệch nhẹ khỏi cong gốc).
    let insertPoint = seg.point
    let snappedInsert = false
    if (mainStore.snapToGrid && mainStore.gridLineSize > 0) {
      insertPoint = snapViewBoxPointToGrid(element, seg.point, mainStore.gridLineSize)
      snappedInsert = true
    }

    const { commands: newCommands, insertedCommandIndex } = insertPointOnSegment(commands, seg.segmentIndex, seg.t, insertPoint)
    if (insertedCommandIndex < 0) return
    // Đoạn cong C: insertPointOnSegment bỏ qua point mà tách bằng de Casteljau
    // tại t — dời đỉnh mới tách (lệnh C trái) về điểm đã snap.
    if (snappedInsert && commands[seg.segmentIndex]?.type === 'C') {
      const inserted = newCommands[insertedCommandIndex]
      if (inserted && inserted.type === 'C') {
        inserted.x = insertPoint.x
        inserted.y = insertPoint.y
      }
    }
    const newPath = encodeEditCommands(newCommands)

    // Ghi điểm mới vào elementList local (chưa commit); mouseup của máy kéo
    // commit 1 lần (thêm + kéo = 1 Ctrl+Z). Shape công thức chuyển thành tự
    // do trong cùng commit như kéo điểm.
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

    const nodes = getPathNodes(newPath)
    const nodeIndex = nodes.findIndex(n => n.commandIndex === insertedCommandIndex && n.kind === 'vertex')
    if (nodeIndex < 0) return
    mainStore.setSelectedEditPointNodeIndex(nodeIndex)
    startNodeDrag(e, element, nodes[nodeIndex], newCommands, true)
  }

  // Đổi đỉnh góc thành đỉnh cong kiểu Figma (double-click điểm neo): 2 đoạn
  // thẳng kề đỉnh thành cong C, 2 đầu mút hiện ra kéo được ngay. Đỉnh đã
  // cong 2 phía thì smoothenVertexToCurve trả null → không làm gì, không
  // commit. 1 lần đổi = 1 Ctrl+Z, theo mẫu deleteSelectedEditPoint.
  // Chú ý: số lệnh không đổi nên commandIndex của đỉnh không lệch, nhưng
  // index trong mảng node của getPathNodes thì có lệch (2 node điều khiển
  // mới chèn trước đỉnh) nên phải tính lại đỉnh đang chọn sau khi đổi.
  const smoothenShapePoint = (e: MouseEvent, element: PPTShapeElement, nodeIndex: number) => {
    const nodes = getPathNodes(element.path)
    const node = nodes[nodeIndex]
    if (!node || node.kind !== 'vertex') return

    let commands: EditCommand[]
    try {
      commands = normalizePathToEditCommands(element.path)
    }
    catch {
      return
    }
    const newCommands = smoothenVertexToCurve(commands, node.commandIndex)
    if (!newCommands) return

    const newPath = encodeEditCommands(newCommands)
    slidesStore.updateElement({
      id: element.id,
      props: { path: newPath, pathFormula: undefined, keypoints: undefined },
    })
    addHistorySnapshot()
    // Giữ nguyên đỉnh đang chọn (tính lại index trong mảng node mới).
    const newNodes = getPathNodes(newPath)
    const newNodeIndex = newNodes.findIndex(n => n.commandIndex === node.commandIndex && n.kind === 'vertex')
    if (newNodeIndex >= 0) mainStore.setSelectedEditPointNodeIndex(newNodeIndex)
  }

  return {
    editShapePoint,
    addShapePoint,
    smoothenShapePoint,
    exitEditPointsMode,
  }
}
