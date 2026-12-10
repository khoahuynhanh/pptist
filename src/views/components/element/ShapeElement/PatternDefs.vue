<template>
  <pattern :id="id" patternContentUnits="objectBoundingBox" patternUnits="objectBoundingBox" width="1" height="1">
    <!-- Ảnh đặt trực tiếp bằng rect trong đơn vị tile (patternContentUnits =
         objectBoundingBox nên x/y/width/height của <image> tính theo tile,
         tile = khung shape): rect = ảnh phủ tile (true cover) sau khi đã
         gồm scale + offset. KHÔNG dùng patternTransform: theo đặc tả SVG,
         patternTransform tính theo ĐƠN VỊ USER (px của slide, qua <g>
         scale(viewBox)), không phải đơn vị tile — đưa offset tile (~0,22)
         vào đó chỉ dịch ~0,2–2px nên hình đứng yên, còn scale() thì phóng
         về góc trên-trái của shape (gốc user). Đây là nguyên nhân gốc khiến
         đổi offset/scale mà hình không theo ở bản ?v=17. -->
    <image :href="src" :opacity="opacity" :x="imageRect.x" :y="imageRect.y" :width="imageRect.width" :height="imageRect.height" :preserveAspectRatio="hasAspect ? 'none' : 'xMidYMid slice'" />
  </pattern>
</template>

<script lang="ts" setup>
import { computed } from 'vue'
import { getPatternTileSize } from '@/utils/shapePatternCrop'

const props = withDefaults(defineProps<{
  id: string
  src: string
  offsetX?: number
  offsetY?: number
  scale?: number
  shapeWidth?: number
  shapeHeight?: number
  /** Tỉ lệ iw/ih của ảnh pattern; thiếu/không hợp lệ thì fallback slice cũ. */
  imageAspect?: number
  /** Độ đậm của ảnh (0–1); mặc định 1. */
  opacity?: number
}>(), {
  offsetX: 0,
  offsetY: 0,
  scale: 1,
  opacity: 1,
})

// True cover chỉ tính được khi có đủ kích thước shape + tỉ lệ ảnh hợp lệ.
const hasAspect = computed(() =>
  (props.shapeWidth ?? 0) > 0 &&
  (props.shapeHeight ?? 0) > 0 &&
  (props.imageAspect ?? 0) > 0 &&
  Number.isFinite(props.imageAspect),
)

const tileSize = computed(() => getPatternTileSize(
  props.shapeWidth ?? 0,
  props.shapeHeight ?? 0,
  props.imageAspect ?? 0,
))

// Rect của ảnh trong tile (đơn vị tile): ảnh phủ tile p -> s*p +
// (0.5 - 0.5*s + offset) — cùng công thức mà bù resize, giới hạn pan và
// xuất PPTX (getShapePatternVisibleCrop) vẫn dùng, nên 3 đường khớp nhau.
// Điểm neo: tile center (0.5) -> 0.5 + offset (hình dịch đúng offset),
// scale đổi thì phóng về TÂM tile (= tâm shape), không về góc.
// Thiếu tỉ lệ ảnh (shape cũ): tile = 1×1 nên rect = (0.5-0.5*s+ox,
// 0.5-0.5*s+oy, s, s) + slice = đúng render slice cũ ở s=1, offset=0.
const imageRect = computed(() => {
  const { tileW, tileH } = tileSize.value
  const s = props.scale ?? 1
  const ox = props.offsetX ?? 0
  const oy = props.offsetY ?? 0
  const x0 = (1 - tileW) / 2
  const y0 = (1 - tileH) / 2
  return {
    x: s * x0 + 0.5 - 0.5 * s + ox,
    y: s * y0 + 0.5 - 0.5 * s + oy,
    width: s * tileW,
    height: s * tileH,
  }
})
</script>
