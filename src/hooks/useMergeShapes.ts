import { computed } from 'vue'
import { nanoid } from 'nanoid'
import { storeToRefs } from 'pinia'
import { useMainStore, useSlidesStore } from '@/store'
import type { PPTElement, PPTShapeElement } from '@/types/slides'
import message from '@/utils/message'
import { confirmDialog } from '@/utils/confirm'
import {
  unionShapes as booleanUnion,
  fragmentShapes as booleanFragment,
  smoothShapePath as booleanSmooth,
  isStrokeOnlyShape,
  countBooleanNodes,
  BOOLEAN_NODE_WARN_THRESHOLD,
  type BooleanPiece,
} from '@/utils/shapeBoolean'
import useHistorySnapshot from '@/hooks/useHistorySnapshot'

// Gộp / cắt shape kiểu PowerPoint (Union + Fragment) bằng paper.js.
// - Hợp nhất: nhiều shape → 1 shape, fill của shape trên cùng.
// - Chia nhỏ: cắt tại mọi giao điểm, mỗi mảnh 1 shape, fill của mảnh =
//   fill của shape trên cùng phủ lên mảnh đó (đúng cách PowerPoint làm).
// Cả phép tính = 1 updateSlide + 1 snapshot (1 Ctrl+Z khôi phục).
// v1: bỏ chữ trong shape (báo ngắn); hình chỉ có viền thì chặn.

export default () => {
  const mainStore = useMainStore()
  const slidesStore = useSlidesStore()
  const { activeElementList } = storeToRefs(mainStore)
  const { currentSlide, masterElements } = storeToRefs(slidesStore)
  const { isEditingMaster } = storeToRefs(mainStore)
  const { addHistorySnapshot } = useHistorySnapshot()

  // Nguồn phần tử đang sửa (theo mẫu useCombineElement): phần tử master khi
  // ở chế độ master, phần tử của slide hiện tại khi ở chế độ thường.
  const editingElements = computed(() => isEditingMaster.value ? masterElements.value : currentSlide.value.elements)

  // Các shape đang chọn, theo thứ tự slide (cuối = trên cùng).
  const selectedShapes = computed((): PPTShapeElement[] => {
    const ids = new Set(activeElementList.value.map(el => el.id))
    return (editingElements.value as PPTElement[])
      .filter((el): el is PPTShapeElement => el.type === 'shape' && ids.has(el.id))
  })

  // Hiện menu "Hợp nhất hình dạng" khi chọn từ 2 phần tử trở lên và tất cả
  // đều là shape (chọn lẫn ảnh/chữ/bảng thì ẩn).
  const canMergeShapes = computed(() =>
    activeElementList.value.length >= 2 &&
    activeElementList.value.every(el => el.type === 'shape'),
  )

  // Dựng shape kết quả từ 1 mảnh: khung + path mới, fill/outline lấy từ
  // shape gốc của mảnh; xoay/lật/formula/group/chữ đều bỏ (path đã đúng
  // hướng hiển thị, không còn là shape công thức nữa).
  const buildResultShape = (piece: BooleanPiece, source: PPTShapeElement): PPTShapeElement => {
    const shape: PPTShapeElement = {
      type: 'shape',
      id: nanoid(10),
      left: piece.left,
      top: piece.top,
      width: piece.width,
      height: piece.height,
      rotate: 0,
      viewBox: [piece.width, piece.height],
      path: piece.path,
      fill: source.fill,
      fixedRatio: false,
    }
    if (source.gradient) shape.gradient = source.gradient
    if (source.pattern) {
      shape.pattern = source.pattern
      if (source.patternOffsetX !== undefined) shape.patternOffsetX = source.patternOffsetX
      if (source.patternOffsetY !== undefined) shape.patternOffsetY = source.patternOffsetY
      if (source.patternScale !== undefined) shape.patternScale = source.patternScale
      if (source.patternKeepSize !== undefined) shape.patternKeepSize = source.patternKeepSize
      if (source.patternImageAspect !== undefined) shape.patternImageAspect = source.patternImageAspect
    }
    if (source.outline) shape.outline = source.outline
    if (source.opacity !== undefined) shape.opacity = source.opacity
    if (source.shadow) shape.shadow = source.shadow
    if (source.link) shape.link = source.link
    if (source.name) shape.name = source.name
    return shape
  }

  const runMerge = async (mode: 'union' | 'fragment') => {
    const shapes = selectedShapes.value
    if (shapes.length < 2) return

    if (shapes.some(el => el.lock)) {
      message.warning('Có hình đang bị khóa, mở khóa trước khi gộp/cắt')
      return
    }
    if (shapes.some(isStrokeOnlyShape)) {
      message.warning('Chưa gộp được hình chỉ có viền (không có màu nền)')
      return
    }

    const nodes = countBooleanNodes(shapes)
    if (nodes > BOOLEAN_NODE_WARN_THRESHOLD) {
      const ok = await confirmDialog({
        title: 'Hình có nhiều điểm neo',
        message: `Hình đã chọn có khoảng ${nodes} điểm neo, gộp/cắt có thể mất vài giây.`,
        confirmText: 'Tiếp tục',
        cancelText: 'Hủy',
      })
      if (!ok) return
    }

    const loading = message.loading(mode === 'union' ? 'Đang hợp nhất...' : 'Đang chia nhỏ...', { duration: 0 })
    try {
      const pieces = mode === 'union'
        ? await booleanUnion(shapes)
        : await booleanFragment(shapes)
      if (!pieces.length) {
        message.warning('Không gộp/cắt được các hình này')
        return
      }

      const droppedText = shapes.some(el => !!(el.text?.content || '').replace(/<[^>]+>/g, '').trim())
      const results = pieces.map(piece => buildResultShape(piece, shapes[piece.sourceIndex]))

      // Thay đúng vị trí của shape trên cùng (giữ thứ tự lớp z): bỏ các
      // shape gốc rồi chèn kết quả vào đúng chỗ shape trên cùng từng đứng.
      const operandIds = new Set(shapes.map(el => el.id))
      const topIndex = Math.max(...shapes.map(el => editingElements.value.findIndex(item => item.id === el.id)))
      const newElements = (editingElements.value as PPTElement[]).filter(el => !operandIds.has(el.id))
      newElements.splice(topIndex - shapes.length + 1, 0, ...results)

      slidesStore.updateSlide({ elements: newElements })
      mainStore.setActiveElementIdList(results.map(shape => shape.id))
      addHistorySnapshot()

      message.success(mode === 'union' ? 'Đã hợp nhất thành 1 hình' : `Đã chia thành ${results.length} hình`)
      if (droppedText) message.warning('Đã bỏ chữ trong hình')
    }
    catch (error) {
      message.error(error instanceof Error ? error.message : 'Không gộp/cắt được các hình này')
    }
    finally {
      loading.close()
    }
  }

  const mergeShapes = () => runMerge('union')
  const fragmentShapes = () => runMerge('fragment')

  // Làm mượt kiểu Illustrator Smooth: lọc bớt điểm neo thừa gây răng cưa,
  // rồi simplify + bo tròn góc. Giữ nguyên khung/fill — chỉ đổi dữ liệu
  // path; shape theo công thức thì bỏ công thức (path đã mượt thành path
  // tự do). Báo rõ lý do khi không làm mượt được.
  const canSmoothShapes = computed(() =>
    activeElementList.value.length >= 1 &&
    activeElementList.value.every(el => el.type === 'shape'),
  )

  const smoothShapes = async () => {
    const shapes = selectedShapes.value
    if (!shapes.length) return
    const loading = message.loading('Đang làm mượt...', { duration: 0 })
    try {
      const updates = new Map<string, string>()
      let reason: 'too-few-points' | 'bad-path' | 'unchanged' | undefined
      for (const shape of shapes) {
        const res = await booleanSmooth(shape)
        if (res.ok) updates.set(shape.id, res.path)
        else reason = res.reason
      }
      if (!updates.size) {
        if (reason === 'unchanged') message.warning('Hình này đã mượt rồi')
        else if (reason === 'too-few-points') message.warning('Hình có quá ít điểm để làm mượt')
        else message.warning('Không đọc được đường path của hình này')
        return
      }
      const newElements = (editingElements.value as PPTElement[]).map(el => {
        if (el.type !== 'shape' || !updates.has(el.id)) return el
        const next = { ...el, path: updates.get(el.id)! }
        delete (next as PPTShapeElement).pathFormula
        return next
      })
      slidesStore.updateSlide({ elements: newElements })
      addHistorySnapshot()
      message.success('Đã làm mượt')
    }
    catch (error) {
      message.error(error instanceof Error ? error.message : 'Không làm mượt được hình này')
    }
    finally {
      loading.close()
    }
  }

  return {
    canMergeShapes,
    mergeShapes,
    fragmentShapes,
    canSmoothShapes,
    smoothShapes,
  }
}
