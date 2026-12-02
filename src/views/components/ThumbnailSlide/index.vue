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
import { resolveMasterElements, getMasterForSlide } from '@/utils/master'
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

const { viewportRatio, viewportSize, masters, defaultMasterId, slides } = storeToRefs(useSlidesStore())

const background = computed(() => props.slide.background)
const { backgroundStyle } = useSlideBackgroundStyle(background)

// Phần tử master của đúng slide này (theo masterId của slide, nếu không có thì
// dùng master mặc định), đã resolve token (số trang, tổng số, ngày) — chỉ render
// khi được yêu cầu kèm slideIndex (slide thật của deck); kho mẫu không truyền
// props nên giữ nguyên như cũ.
const resolvedMasterElements = computed(() => {
  if (!props.showMaster || props.slideIndex === undefined) return []
  if (props.slide.hideMaster) return []
  const master = getMasterForSlide(masters.value, defaultMasterId.value, props.slide)
  if (!master || !master.elements || !master.elements.length) return []
  return resolveMasterElements(master.elements, props.slideIndex, slides.value.length)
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