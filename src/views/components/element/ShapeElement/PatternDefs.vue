<template>
  <pattern :id="id" patternContentUnits="objectBoundingBox" patternUnits="objectBoundingBox" width="1" height="1" :patternTransform="patternTransform">
    <image :href="src" width="1" height="1" preserveAspectRatio="xMidYMid slice" />
  </pattern>
</template>

<script lang="ts" setup>
import { computed } from 'vue'

const props = withDefaults(defineProps<{
  id: string
  src: string
  offsetX?: number
  offsetY?: number
  scale?: number
}>(), {
  offsetX: 0,
  offsetY: 0,
  scale: 1,
})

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
