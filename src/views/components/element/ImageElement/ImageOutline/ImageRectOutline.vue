<template>
  <svg 
    class="image-rect-outline" 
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
        <rect x="0" y="0" :width="width" :height="height" :rx="radius" :ry="radius" />
      </StrokeClipPath>
    </defs>
    <rect 
      vector-effect="non-scaling-stroke" 
      stroke-linecap="butt" 
      stroke-miterlimit="8"
      fill="transparent"
      :rx="radius" 
      :ry="radius"
      :width="width"
      :height="height"
      :stroke="outlineColor"
      :stroke-width="renderStrokeWidth" 
      :stroke-dasharray="renderStrokeDashArray" 
      :clip-path="outlinePosition === 'center' ? undefined : `url(#${clipId})`"
    ></rect>
	</svg>
</template>

<script lang="ts" setup>
import { toRef, useId } from 'vue'
import type { PPTElementOutline } from '@/types/slides'
import useElementOutline from '@/views/components/element/hooks/useElementOutline'
import StrokeClipPath from '@/views/components/element/StrokeClipPath.vue'

const props = withDefaults(defineProps<{
  width: number
  height: number
  outline?: PPTElementOutline
  radius?: string
}>(), {
  radius: '0',
})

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