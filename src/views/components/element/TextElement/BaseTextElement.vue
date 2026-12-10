<template>
  <div 
    class="base-element-text"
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
        ref="contentRef"
        :style="{
          width: elementInfo.vertical && !elementInfo.fixedHeight ? 'auto' : elementInfo.width + 'px',
          height: !elementInfo.vertical && !elementInfo.fixedHeight ? 'auto' : elementInfo.height + 'px',
          backgroundColor: elementInfo.fill,
          opacity: elementInfo.opacity,
          textShadow: shadowStyle,
          lineHeight: elementInfo.lineHeight,
          letterSpacing: (elementInfo.wordSpace || 0) + 'px',
          color: elementInfo.defaultColor,
          fontFamily: elementInfo.defaultFontName,
          writingMode: elementInfo.vertical ? 'vertical-rl' : 'horizontal-tb',
          padding: `${inset[0]}px ${inset[1]}px ${inset[2]}px ${inset[3]}px`,
          display: elementInfo.fixedHeight ? 'flex' : undefined,
          flexDirection: elementInfo.fixedHeight ? 'column' : undefined,
          justifyContent: fixedContentJustify,
          // Kẹp chữ ở mép khung khi hộp cố định chiều cao, y đúng luật canvas
          // (canvas: overflow hidden khi fixedHeight và không đang sửa;
          // thumbnail không bao giờ sửa nên chỉ cần theo fixedHeight).
          overflow: elementInfo.fixedHeight ? 'hidden' : undefined,
          '--paragraphSpace': `${elementInfo.paragraphSpace === undefined ? 5 : elementInfo.paragraphSpace}px`,
        }"
      >
        <ElementOutline
          :width="elementInfo.width"
          :height="elementInfo.height"
          :outline="elementInfo.outline"
        />
        <div 
          class="text ProseMirror-static" 
          :class="{ 'thumbnail': target === 'thumbnail' }"
          v-html="displayContent"
        ></div>
      </div>
    </div>
  </div>
</template>

<script lang="ts" setup>
import { computed, nextTick, onMounted, ref, watch, useTemplateRef, type CSSProperties } from 'vue'
import type { PPTTextElement } from '@/types/slides'
import ElementOutline from '@/views/components/element/ElementOutline.vue'
import { autofitTextContent } from '@/utils/textAutofit'

import useElementShadow from '@/views/components/element/hooks/useElementShadow'

const props = defineProps<{
  elementInfo: PPTTextElement
  target?: string
}>()

const shadow = computed(() => props.elementInfo.shadow)
const { shadowStyle } = useElementShadow(shadow)
const inset = computed(() => props.elementInfo.inset || [10, 10, 10, 10])
const fixedContentJustify = computed<CSSProperties['justifyContent']>(() => {
  if (!props.elementInfo.fixedHeight) return undefined

  const vAlignMap: Record<NonNullable<PPTTextElement['vAlign']>, CSSProperties['justifyContent']> = {
    top: 'flex-start',
    middle: 'center',
    bottom: 'flex-end',
  }
  return vAlignMap[props.elementInfo.vAlign || 'top']
})

const contentRef = useTemplateRef<HTMLElement>('contentRef')

// Nội dung hiển thị (đã co chữ nếu tràn) — chỉ render cục bộ trong
// thumbnail, không ghi về store.
const displayContent = ref(props.elementInfo.content)

// Tự co chữ khi tràn khung, giống luật canvas (TextElement chạy runAutofit
// lúc nạp slide): thumbnail không chạy autofit nên chữ to hơn canvas và
// tràn ra ngoài. Chỉ áp cho hộp cố định chiều cao, không áp cho chữ dọc
// (canvas cũng bỏ qua chữ dọc).
const runAutofit = () => {
  if (!props.elementInfo.fixedHeight || props.elementInfo.vertical) return
  if (!contentRef.value) return

  const result = autofitTextContent(props.elementInfo.content, contentRef.value)
  displayContent.value = result.content
}

onMounted(() => {
  nextTick(() => {
    requestAnimationFrame(() => runAutofit())
  })
})

watch(() => props.elementInfo.content, (content) => {
  displayContent.value = content
  nextTick(() => {
    requestAnimationFrame(() => runAutofit())
  })
})
</script>

<style lang="scss" scoped>
.base-element-text {
  position: absolute;
}
.rotate-wrapper {
  width: 100%;
  height: 100%;
}
.element-content {
  position: relative;
  line-height: 1.5;
  word-break: break-word;
  font-family: $textElementFont;

  .text {
    position: relative;

    &.thumbnail {
      pointer-events: none;
      font-size: 48px;
    }
  }
}
</style>
