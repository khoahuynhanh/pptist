<template>
  <div 
    class="screen-slide"
    :style="{
      width: viewportSize + 'px',
      height: viewportSize * viewportRatio + 'px',
      transform: `scale(${scale})`,
    }"
  >
    <div class="background" :style="{ ...backgroundStyle }"></div>
    <ThumbnailElement
      v-for="(element, index) in resolvedMasterElements"
      :key="'master-' + element.id"
      :elementInfo="element"
      :elementIndex="index + 1"
    />
    <ScreenElement
      v-for="(element, index) in slide.elements"
      :key="element.id"
      :elementInfo="element"
      :elementIndex="index + 1"
      :animationIndex="animationIndex"
      :turnSlideToId="turnSlideToId"
      :manualExitFullscreen="manualExitFullscreen"
    />
  </div>
</template>

<script lang="ts" setup>
import { computed, provide } from 'vue'
import { storeToRefs } from 'pinia'
import { useSlidesStore } from '@/store'
import type { Slide } from '@/types/slides'
import { injectKeySlideId } from '@/types/injectKey'
import { resolveMasterElements, getMasterForSlide } from '@/utils/master'
import useSlideBackgroundStyle from '@/hooks/useSlideBackgroundStyle'

import ScreenElement from './ScreenElement.vue'
import ThumbnailElement from '@/views/components/ThumbnailSlide/ThumbnailElement.vue'

const props = defineProps<{
  slide: Slide
  scale: number
  animationIndex: number
  turnSlideToId: (id: string) => void
  manualExitFullscreen: () => void
  slideIndex?: number
}>()

const { viewportRatio, viewportSize, masters, defaultMasterId, slides } = storeToRefs(useSlidesStore())

const background = computed(() => props.slide.background)
const { backgroundStyle } = useSlideBackgroundStyle(background)

// Lớp master của đúng slide đang chiếu (theo masterId của slide, nếu không có
// thì dùng master mặc định), chỉ đọc dưới nội dung slide, tôn trọng hideMaster
const resolvedMasterElements = computed(() => {
  if (props.slideIndex === undefined) return []
  if (props.slide.hideMaster) return []
  const master = getMasterForSlide(masters.value, defaultMasterId.value, props.slide)
  if (!master || !master.elements || !master.elements.length) return []
  return resolveMasterElements(master.elements, props.slideIndex, slides.value.length)
})

const slideId = computed(() => props.slide.id)
provide(injectKeySlideId, slideId)
</script>

<style lang="scss" scoped>
.screen-slide {
  position: absolute;
  top: 0;
  left: 0;
  transform-origin: 0 0;
  overflow: hidden;
}
.background {
  width: 100%;
  height: 100%;
  background-position: center;
  position: absolute;
}
</style>