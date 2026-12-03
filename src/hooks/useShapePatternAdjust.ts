import { computed, onBeforeUnmount, ref, watch, type Ref } from 'vue'
import { storeToRefs } from 'pinia'
import { useMainStore, useSlidesStore } from '@/store'
import type { PPTShapeElement } from '@/types/slides'
import useHistorySnapshot from '@/hooks/useHistorySnapshot'

// Chỉnh hình trực tiếp trong shape (pattern fill) bằng kéo/lăn chuột.
// Toàn bộ toán map chuột → offset/scale nằm ở đây để component gọn.
// Công thức pan/zoom bám theo ShapeStylePanel (updatePatternScale) và
// PatternDefs (patternTransform = translate(0.5-0.5*scale+offset) scale(scale)):
// offset đơn vị tỉ lệ theo chiều rộng/cao shape, clamp pan = ±(scale-1)/2, scale 1–3.

const MIN_SCALE = 1
const MAX_SCALE = 3
const WHEEL_ZOOM_SPEED = 0.0015

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max)
// Hình phóng scale lần thì chỉ dịch tối đa ±(scale-1)/2 (giữ mép hình không lộ nền)
const clampPan = (value: number, scale: number) => clamp(value, -(scale - 1) / 2, (scale - 1) / 2)

export default (
  elementInfo: Ref<PPTShapeElement>,
  contentRef: Ref<HTMLElement | null>,
) => {
  const mainStore = useMainStore()
  const slidesStore = useSlidesStore()
  const { canvasScale, adjustingPatternElementId } = storeToRefs(mainStore)
  const { addHistorySnapshot } = useHistorySnapshot()

  const isAdjusting = computed(() => adjustingPatternElementId.value === elementInfo.value.id)
  const isDragging = ref(false)

  const enterAdjustMode = () => {
    mainStore.setAdjustingPatternElementId(elementInfo.value.id)
  }
  const exitAdjustMode = () => {
    if (isAdjusting.value) mainStore.setAdjustingPatternElementId('')
  }

  // --- Kéo chuột: di chuyển hình trong shape (shape giữ nguyên kích thước/vị trí) ---
  let dragStartX = 0
  let dragStartY = 0
  let dragStartOffsetX = 0
  let dragStartOffsetY = 0
  let dragMoved = false

  const applyPatternProps = (props: { patternOffsetX?: number; patternOffsetY?: number; patternScale?: number }) => {
    slidesStore.updateElement({ id: elementInfo.value.id, props })
  }

  const onDragMove = (e: MouseEvent) => {
    const el = elementInfo.value
    const scale = el.patternScale ?? 1
    // Delta chuột (px màn hình) → px canvas → tỉ lệ theo kích thước shape
    const dx = (e.clientX - dragStartX) / canvasScale.value / el.width
    const dy = (e.clientY - dragStartY) / canvasScale.value / el.height
    // Pattern nằm trong hệ tọa độ shape chưa xoay → xoay ngược delta theo -rotate
    // (ma trận xoay ngược R(-θ): rx = dx·cosθ + dy·sinθ, ry = -dx·sinθ + dy·cosθ)
    const rad = (el.rotate || 0) * Math.PI / 180
    const cos = Math.cos(rad)
    const sin = Math.sin(rad)
    const rx = dx * cos + dy * sin
    const ry = -dx * sin + dy * cos
    // .element-content bị lật (flipH/flipV) nên đảo dấu cho hình đi theo hướng chuột
    const fx = el.flipH ? -rx : rx
    const fy = el.flipV ? -ry : ry
    const offsetX = clampPan(dragStartOffsetX + fx, scale)
    const offsetY = clampPan(dragStartOffsetY + fy, scale)
    if (offsetX !== (el.patternOffsetX ?? 0) || offsetY !== (el.patternOffsetY ?? 0)) dragMoved = true
    applyPatternProps({ patternOffsetX: offsetX, patternOffsetY: offsetY })
  }

  const onDragEnd = () => {
    removeDragListeners()
    isDragging.value = false
    // 1 lượt kéo = 1 snapshot duy nhất khi thả chuột (chỉ khi hình thật sự dịch chuyển);
    // trong lúc kéo chỉ cập nhật store trực tiếp, không snapshot từng bước.
    if (dragMoved) addHistorySnapshot()
    dragMoved = false
  }

  const addDragListeners = () => {
    window.addEventListener('mousemove', onDragMove)
    window.addEventListener('mouseup', onDragEnd)
  }
  const removeDragListeners = () => {
    window.removeEventListener('mousemove', onDragMove)
    window.removeEventListener('mouseup', onDragEnd)
  }

  const startPatternDrag = (e: MouseEvent) => {
    if (!isAdjusting.value) return
    e.preventDefault()
    const el = elementInfo.value
    dragStartX = e.clientX
    dragStartY = e.clientY
    dragStartOffsetX = el.patternOffsetX ?? 0
    dragStartOffsetY = el.patternOffsetY ?? 0
    dragMoved = false
    isDragging.value = true
    addDragListeners()
  }

  // --- Lăn chuột: phóng to / thu nhỏ hình ---
  const onWheel = (e: WheelEvent) => {
    // preventDefault để không cuộn/zoom trang (listener đăng ký passive: false)
    e.preventDefault()
    const el = elementInfo.value
    const oldScale = el.patternScale ?? 1
    // Lăn lên (deltaY < 0) → phóng to, lăn xuống → thu nhỏ, kẹp [1, 3]
    const newScale = clamp(oldScale * Math.exp(-e.deltaY * WHEEL_ZOOM_SPEED), MIN_SCALE, MAX_SCALE)
    if (newScale === oldScale) return
    // Đổi scale thì clamp luôn 2 offset vào khoảng mới trong cùng 1 lần cập nhật
    applyPatternProps({
      patternScale: newScale,
      patternOffsetX: clampPan(el.patternOffsetX ?? 0, newScale),
      patternOffsetY: clampPan(el.patternOffsetY ?? 0, newScale),
    })
    // addHistorySnapshot đã debounce 300ms bên trong → 1 đợt lăn = 1 snapshot
    // sau lần lăn cuối 300ms.
    addHistorySnapshot()
  }

  const addWheelListener = () => {
    contentRef.value?.addEventListener('wheel', onWheel, { passive: false })
  }
  const removeWheelListener = () => {
    contentRef.value?.removeEventListener('wheel', onWheel)
  }
  // Chỉ chặn wheel khi đang trong chế độ chỉnh hình
  watch(isAdjusting, (adjusting) => {
    if (adjusting) addWheelListener()
    else removeWheelListener()
  })

  // Esc thoát chế độ (chỉ lắng nghe khi đang trong chế độ)
  const onKeydown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') exitAdjustMode()
  }
  watch(isAdjusting, (adjusting) => {
    if (adjusting) document.addEventListener('keydown', onKeydown)
    else document.removeEventListener('keydown', onKeydown)
  })

  onBeforeUnmount(() => {
    exitAdjustMode()
    document.removeEventListener('keydown', onKeydown)
    removeDragListeners()
    removeWheelListener()
  })

  return {
    isAdjusting,
    isDragging,
    enterAdjustMode,
    exitAdjustMode,
    startPatternDrag,
  }
}
