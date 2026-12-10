<template>
  <div
    class="split-shape-lasso-canvas"
    ref="lassoCanvasRef"
    @mousedown.stop="onMousedown"
    @mousemove="onMousemove"
    @contextmenu.stop.prevent="cancel"
  >
    <svg overflow="visible">
      <path
        :d="path"
        fill="rgba(59, 130, 246, 0.10)"
        stroke="#3b82f6"
        stroke-width="2"
        stroke-dasharray="6 4"
      />
    </svg>
  </div>
</template>

<script lang="ts" setup>
import { computed, onMounted, onUnmounted, ref, useTemplateRef } from 'vue'
import { useMainStore } from '@/store'
import { KEYS } from '@/configs/hotkey'
import message from '@/utils/message'

const props = defineProps<{
  elementId: string
}>()

const emit = defineEmits<{
  (event: 'created', payload: { elementId: string, points: [number, number][] }): void
  (event: 'cancelled'): void
}>()

const mainStore = useMainStore()

const lassoCanvasRef = useTemplateRef<HTMLElement>('lassoCanvasRef')
const isDrawing = ref(false)
const offset = ref({
  x: 0,
  y: 0,
})
onMounted(() => {
  if (!lassoCanvasRef.value) return
  const { x, y } = lassoCanvasRef.value.getBoundingClientRect()
  offset.value = { x, y }
})

const points = ref<[number, number][]>([])

const path = computed(() => {
  if (!points.value.length) return ''
  let d = ''
  for (let i = 0; i < points.value.length; i++) {
    const [x, y] = points.value[i]
    if (i === 0) d += `M ${x} ${y} `
    else d += `L ${x} ${y} `
  }
  if (points.value.length >= 3) d += 'Z'
  return d
})

// Lấy mẫu thưa (cách nhau >= 4px màn hình) để đa giác không quá nhiều điểm.
const addPoint = (e: MouseEvent) => {
  const x = e.pageX - offset.value.x
  const y = e.pageY - offset.value.y
  const last = points.value[points.value.length - 1]
  if (last && Math.hypot(x - last[0], y - last[1]) < 4) return
  points.value.push([x, y])
}

const onMousedown = (e: MouseEvent) => {
  // Bấm lên canvas để lấy lại focus cho vùng soạn thảo, nếu không Ctrl+C/X
  // sau đó sẽ không chạy (hotkey toàn cục đòi editorAreaFocus).
  mainStore.setEditorareaFocus(true)
  isDrawing.value = true
  points.value = []
  addPoint(e)
  document.onmouseup = onMouseup
}

const onMousemove = (e: MouseEvent) => {
  if (!isDrawing.value) return
  addPoint(e)
}

const onMouseup = () => {
  if (!isDrawing.value) return
  finish()
}

const finish = () => {
  isDrawing.value = false
  document.onmouseup = null
  if (points.value.length < 3) {
    cancel()
    return
  }
  // Đổi sang tọa độ trang (như ShapeCreateCanvas) để component cha đổi tiếp
  // sang tọa độ slide.
  const pagePoints: [number, number][] = points.value.map(([x, y]) => [x + offset.value.x, y + offset.value.y])
  emit('created', { elementId: props.elementId, points: pagePoints })
}

const cancel = () => {
  isDrawing.value = false
  document.onmouseup = null
  emit('cancelled')
}

const keydownListener = (e: KeyboardEvent) => {
  if (e.key.toUpperCase() === KEYS.ESC) cancel()
}
onMounted(() => {
  message.success('Kéo chuột để vẽ vùng chọn trên hình đang chọn; thả chuột để khép vùng, nhấn ESC hoặc chuột phải để hủy', {
    duration: 0,
  })
  document.addEventListener('keydown', keydownListener)
})
onUnmounted(() => {
  document.removeEventListener('keydown', keydownListener)
  document.onmouseup = null
  message.closeAll()
})
</script>

<style lang="scss" scoped>
.split-shape-lasso-canvas {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  z-index: 2;
  cursor: crosshair;

  svg {
    width: 100%;
    height: 100%;
    overflow: visible;
  }
}
</style>
