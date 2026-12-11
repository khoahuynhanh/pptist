<template>
  <div 
    class="base-element-shape"
    :style="{
      top: elementInfo.top + 'px',
      left: elementInfo.left + 'px',
      width: elementInfo.width + 'px',
      height: elementInfo.height + 'px',
    }"
  >
    <div
      class="rotate-wrapper"
      :style="{ transform: `rotate(${elementInfo.rotate}deg)` }"
    >
      <div 
        class="element-content"
        :style="{
          opacity: elementInfo.opacity,
          filter: shadowStyle ? `drop-shadow(${shadowStyle})` : '',
          transform: flipStyle,
          color: text.defaultColor,
          fontFamily: text.defaultFontName,
        }"
      >
        <svg 
          overflow="visible" 
          :width="elementInfo.width"
          :height="elementInfo.height"
        >
          <defs>
            <PatternDefs
              v-if="elementInfo.pattern"
              :id="`base-pattern-${elementInfo.id}`" 
              :src="elementInfo.pattern"
              :opacity="elementInfo.patternOpacity ?? 1"
              :offset-x="elementInfo.patternOffsetX ?? 0"
              :offset-y="elementInfo.patternOffsetY ?? 0"
              :scale="elementInfo.patternScale ?? 1"
              :shape-width="elementInfo.width"
              :shape-height="elementInfo.height"
              :image-aspect="elementInfo.patternImageAspect"
            />
            <GradientDefs
              v-else-if="elementInfo.gradient"
              :id="`base-gradient-${elementInfo.id}`" 
              :type="elementInfo.gradient.type"
              :colors="elementInfo.gradient.colors"
              :rotate="elementInfo.gradient.rotate"
            />
            <StrokeClipPath
              v-if="outlinePosition !== 'center'"
              :id="`stroke-clip-base-${elementInfo.id}`"
              :position="outlinePosition"
            >
              <path :d="elementInfo.path" />
            </StrokeClipPath>
          </defs>
          <g 
            :transform="`scale(${elementInfo.width / elementInfo.viewBox[0]}, ${elementInfo.height / elementInfo.viewBox[1]}) translate(0,0) matrix(1,0,0,1,0,0)`"
          >
            <path 
              vector-effect="non-scaling-stroke" 
              stroke-linecap="butt" 
              stroke-miterlimit="8"
              :d="elementInfo.path" 
              :fill="fill"
              :stroke="outlineColor"
              :stroke-width="renderStrokeWidth" 
              :stroke-dasharray="renderStrokeDashArray" 
              :clip-path="outlinePosition === 'center' ? undefined : `url(#stroke-clip-base-${elementInfo.id})`"
            ></path>
          </g>
        </svg>

        <div class="shape-text"
          ref="shapeTextRef"
          :class="text.align"
          :style="{
            lineHeight: text.lineHeight,
            letterSpacing: (text.wordSpace || 0) + 'px',
            padding: `${inset[0]}px ${inset[1]}px ${inset[2]}px ${inset[3]}px`,
            '--paragraphSpace': `${text.paragraphSpace === undefined ? 5 : text.paragraphSpace}px`,
          }"
        >
          <div class="ProseMirror-static text" v-html="displayContent"></div>
        </div>
      </div>
    </div>
  </div>
</template>

<script lang="ts" setup>
import { computed, nextTick, onMounted, ref, watch, useTemplateRef } from 'vue'
import { storeToRefs } from 'pinia'
import type { PPTShapeElement, ShapeText } from '@/types/slides'
import { useSlidesStore } from '@/store'
import useElementOutline from '@/views/components/element/hooks/useElementOutline'
import useElementShadow from '@/views/components/element/hooks/useElementShadow'
import useElementFlip from '@/views/components/element/hooks/useElementFlip'
import useElementFill from '@/views/components/element/hooks/useElementFill'
import { autofitTextContent } from '@/utils/textAutofit'

import GradientDefs from './GradientDefs.vue'
import PatternDefs from './PatternDefs.vue'
import StrokeClipPath from '@/views/components/element/StrokeClipPath.vue'

const props = defineProps<{
  elementInfo: PPTShapeElement
}>()


const { theme } = storeToRefs(useSlidesStore())

const element = computed(() => props.elementInfo)
const { fill } = useElementFill(element, 'base')

const outline = computed(() => props.elementInfo.outline)
const { outlineColor, outlinePosition, renderStrokeWidth, renderStrokeDashArray } = useElementOutline(outline)

const shadow = computed(() => props.elementInfo.shadow)
const { shadowStyle } = useElementShadow(shadow)

const flipH = computed(() => props.elementInfo.flipH)
const flipV = computed(() => props.elementInfo.flipV)
const { flipStyle } = useElementFlip(flipH, flipV)

const text = computed<ShapeText>(() => {
  const defaultText: ShapeText = {
    content: '',
    align: 'middle',
    defaultFontName: theme.value.fontName,
    defaultColor: theme.value.fontColor,
  }
  if (!props.elementInfo.text) return defaultText

  return props.elementInfo.text
})

const inset = computed(() => text.value.inset || [10, 10, 10, 10])

const shapeTextRef = useTemplateRef<HTMLElement>('shapeTextRef')

// Nội dung chữ trong shape hiển thị (đã co chữ nếu tràn) — chỉ render
// cục bộ trong thumbnail, không ghi về store. Giống luật canvas
// (ShapeElement chạy runAutofit lúc nạp slide).
const displayContent = ref(text.value.content)

const runAutofit = () => {
  if (!shapeTextRef.value) return

  const result = autofitTextContent(text.value.content, shapeTextRef.value)
  displayContent.value = result.content
}

onMounted(() => {
  nextTick(() => {
    requestAnimationFrame(() => runAutofit())
  })
})

watch(() => text.value.content, (content) => {
  displayContent.value = content
  nextTick(() => {
    requestAnimationFrame(() => runAutofit())
  })
})
</script>

<style lang="scss" scoped>
.base-element-shape {
  position: absolute;
}
.rotate-wrapper {
  width: 100%;
  height: 100%;
}
.element-content {
  width: 100%;
  height: 100%;
  position: relative;
  font-family: $textElementFont;

  svg {
    transform-origin: 0 0;
    overflow: visible;
    display: block;
  }
}
.shape-text {
  display: flex;
  flex-direction: column;
  line-height: 1.5;
  text-align: center;
  word-break: break-word;
  // Kẹp chữ ở mép shape, y đúng luật canvas (canvas: overflow hidden khi
  // không sửa); thumbnail không bao giờ sửa nên luôn kẹp.
  overflow: hidden;
  @include absolute-0();

  &.top {
    justify-content: flex-start;
  }
  &.middle {
    justify-content: center;
  }
  &.bottom {
    justify-content: flex-end;
  }
}
</style>
