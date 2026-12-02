<template>
  <div class="thumbnail-slide"
    :style="{
      width: size + 'px',
      height: size * viewportRatio + 'px',
    }"
  >
    <div 
      class="elements"
      :style="{
        width: viewportSize + 'px',
        height: viewportSize * viewportRatio + 'px',
        transform: `scale(${scale})`,
      }"
      v-if="visible"
    >
      <div class="background" :style="backgroundStyle"></div>
      <ThumbnailElement
        v-for="(element, index) in resolvedMasterElements"
        :key="'master-' + element.id"
        :elementInfo="element"
        :elementIndex="index + 1"
      />
      <ThumbnailElement
        v-for="(element, index) in slide.elements"
        :key="element.id"
        :elementInfo="element"
        :elementIndex="index + 1"
      />
    </div>
    <div class="placeholder" v-else>Đang tải...</div>
  </div>
</template>

<script lang="ts" setup>
import { computed, provide } from 'vue'
import { storeToRefs } from 'pinia'
import { useSlidesStore } from '@/store'
import type { Slide } from '@/types/slides'
import { injectKeySlideScale } from '@/types/injectKey'
import { resolveLayoutElements } from '@/utils/master'
import useSlideBackgroundStyle from '@/hooks/useSlideBackgroundStyle'

import ThumbnailElement from './ThumbnailElement.vue'

const props = withDefaults(defineProps<{
  slide: Slide
  size: number
  visible?: boolean
  slideIndex?: number
  showMaster?: boolean
}>(), {
  visible: true,
  showMaster: false,
})

const { viewportRatio, viewportSize, masters, defaultLayoutId, slides } = storeToRefs(useSlidesStore())

const background = computed(() => props.slide.background)
const { backgroundStyle } = useSlideBackgroundStyle(background)

// Phần tử master đã gộp (cha + con) của layout slide này đang dùng, đã resolve
// token (số trang, tổng số, ngày) — chỉ render khi được yêu cầu kèm slideIndex
// (slide thật của deck); kho mẫu không truyền props nên giữ nguyên như cũ.
const resolvedMasterElements = computed(() => {
  if (!props.showMaster || props.slideIndex === undefined) return []
  if (props.slide.hideMaster) return []
  return resolveLayoutElements(masters.value, defaultLayoutId.value, props.slide, props.slideIndex, slides.value.length)
})

const scale = computed(() => props.size / viewportSize.value)
provide(injectKeySlideScale, scale)
</script>

<style lang="scss" scoped>
.thumbnail-slide {
  background-color: #fff;
  overflow: hidden;
  user-select: none;
}
.elements {
  transform-origin: 0 0;
}
.background {
  width: 100%;
  height: 100%;
  background-position: center;
  position: absolute;
}
.placeholder {
  width: 100%;
  height: 100%;
  display: flex;
  justify-content: center;
  align-items: center;
}
</style>