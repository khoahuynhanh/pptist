<template>
  <div
    class="split-region-display"
    :style="{ width: viewportSize + 'px', height: viewportSize * viewportRatio + 'px' }"
  >
    <svg :width="viewportSize" :height="viewportSize * viewportRatio" overflow="visible">
      <polygon
        :points="pointsAttr"
        fill="rgba(59, 130, 246, 0.10)"
        stroke="#3b82f6"
        stroke-width="2"
        stroke-dasharray="6 4"
      />
    </svg>
  </div>
</template>

<script lang="ts" setup>
import { computed } from 'vue'
import { storeToRefs } from 'pinia'
import { useMainStore, useSlidesStore } from '@/store'

const mainStore = useMainStore()
const { splitRegion } = storeToRefs(mainStore)
const { viewportSize, viewportRatio } = storeToRefs(useSlidesStore())

const pointsAttr = computed(() => (splitRegion.value?.points || []).map(([x, y]) => `${x},${y}`).join(' '))
</script>

<style lang="scss" scoped>
.split-region-display {
  position: absolute;
  left: 0;
  top: 0;
  pointer-events: none;
  z-index: 200;

  svg {
    display: block;
  }
}
</style>
