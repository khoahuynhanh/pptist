<template>
  <pattern :id="id" patternContentUnits="objectBoundingBox" patternUnits="objectBoundingBox" width="1" height="1" :patternTransform="patternTransform">
    <!-- Có tỉ lệ ảnh: TRUE COVER — ảnh rộng tileW / cao tileH (đơn vị tile,
         tile = khung shape), căn giữa, preserveAspectRatio="none" nhưng
         không méo: kích thước hiển thị (tileW·W) x (tileH·H) px có tỉ lệ
         đúng bằng a = iw/ih (một chiều vừa khít, chiều kia tràn ra 2 bên). -->
    <image v-if="hasAspect" :href="src" :x="(1 - tileSize.tileW) / 2" :y="(1 - tileSize.tileH) / 2" :width="tileSize.tileW" :height="tileSize.tileH" preserveAspectRatio="none" />
    <!-- Thiếu tỉ lệ ảnh (shape cũ gán ảnh trước khi có tính năng đo aspect):
         giữ nguyên render cũ "xMidYMid slice" để không đổi hành vi shape cũ. -->
    <image v-else :href="src" width="1" height="1" preserveAspectRatio="xMidYMid slice" />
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
}>(), {
  offsetX: 0,
  offsetY: 0,
  scale: 1,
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

// Công thức: translate(0.5 - 0.5*scale + offset, 0.5 - 0.5*scale + offset) scale(scale)
// Điểm tile p ánh xạ thành scale*p + (0.5 - 0.5*scale + offset):
// tâm tile (0.5) → 0.5 + offset (hình dịch đúng offset), scale=1 + offset 0 → đồng nhất.
const patternTransform = computed(() => {
  if (props.scale === 1 && props.offsetX === 0 && props.offsetY === 0) return undefined
  const tx = 0.5 - 0.5 * props.scale + props.offsetX
  const ty = 0.5 - 0.5 * props.scale + props.offsetY
  return `translate(${tx} ${ty}) scale(${props.scale})`
})
</script>
