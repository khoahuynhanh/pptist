<template>
  <svg 
    class="image-ellipse-outline"
    v-if="outline"
    overflow="visible" 
    :width="width"
    :height="height"
  >
    <defs>
      <StrokeClipPath
        v-if="outlinePosition !== 'center'"
        :id="clipId"
        :position="outlinePosition"
      >
        <ellipse :cx="width / 2" :cy="height / 2" :rx="width / 2" :ry="height / 2" />
      </StrokeClipPath>
    </defs>
    <ellipse 
      vector-effect="non-scaling-stroke" 
      stroke-linecap="butt" 
      stroke-miterlimit="8"
      fill="transparent"
      :cx="width / 2" 
      :cy="height / 2"
      :rx="width / 2" 
      :ry="height / 2"
      :stroke="outlineColor"
      :stroke-width="renderStrokeWidth" 
      :stroke-dasharray="renderStrokeDashArray" 
      :clip-path="outlinePosition === 'center' ? undefined : `url(#${clipId})`"
    ></ellipse>
	</svg>
</template>

<script lang="ts" setup>
import { toRef, useId } from 'vue'
import type { PPTElementOutline } from '@/types/slides'
import useElementOutline from '@/views/components/element/hooks/useElementOutline'
import StrokeClipPath from '@/views/components/element/StrokeClipPath.vue'

const props = defineProps<{
  width: number
  height: number
  outline?: PPTElementOutline
}>()

const {
  outlineColor,
  outlinePosition,
  renderStrokeWidth,
  renderStrokeDashArray,
} = useElementOutline(toRef(props, 'outline'))

const clipId = `stroke-clip-${useId()}`
</script>

<style lang="scss" scoped>
svg {
  overflow: visible;
  position: absolute;
  z-index: 2;
  top: 0;
  left: 0;
}
</style>