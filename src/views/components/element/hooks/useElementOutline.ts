import { computed, type Ref } from 'vue'
import type { PPTElementOutline, OutlinePosition } from '@/types/slides'

// 计算边框相关属性值，主要是对默认值的处理
export default (outline: Ref<PPTElementOutline | undefined>) => {
  const outlineWidth = computed(() => outline.value?.width ?? 0)
  const outlineStyle = computed(() => outline.value?.style || 'solid')
  const outlineColor = computed(() => outline.value?.color || '#d14424')
  const outlinePosition = computed<OutlinePosition>(() => outline.value?.position || 'center')

  // Viền trong/ngoài: vẽ stroke gấp đôi độ dày rồi cắt một nửa bằng clip-path
  // (xem StrokeClipPath.vue) nên độ dày nhìn thấy vẫn đúng bằng width đã chọn.
  // Viền giữa (mặc định) vẽ như cũ, không cắt gì.
  const renderStrokeWidth = computed(() => outlinePosition.value === 'center' ? outlineWidth.value : outlineWidth.value * 2)

  const calcDashArray = (size: number) => {
    if (outlineStyle.value === 'dashed') return size <= 6 ? `${size * 4.5} ${size * 2}` : `${size * 4} ${size * 1.5}`
    if (outlineStyle.value === 'dotted') return size <= 6 ? `${size * 1.8} ${size * 1.6}` : `${size * 1.5} ${size * 1.2}`
    return '0 0'
  }

  const strokeDashArray = computed(() => calcDashArray(outlineWidth.value))
  // Nét đứt/chấm tính theo độ dày vẽ thật để mật độ nét không đổi khi viền trong/ngoài.
  const renderStrokeDashArray = computed(() => calcDashArray(renderStrokeWidth.value))

  return {
    outlineWidth,
    outlineStyle,
    outlineColor,
    outlinePosition,
    renderStrokeWidth,
    strokeDashArray,
    renderStrokeDashArray,
  }
}
