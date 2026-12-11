<template>
  <div 
    class="editable-element-text" 
    :class="{ 'lock': elementInfo.lock }"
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
        ref="elementRef"
        :style="{
          width: elementInfo.vertical ? 'auto' : elementInfo.width + 'px',
          height: !elementInfo.vertical ? 'auto' : elementInfo.height + 'px',
          // Chiều cao/rộng đã chốt (fixedHeight) là mức TỐI THIỂU: nội dung
          // lớn hơn (tăng cỡ chữ, thêm dòng) thì khung tự giãn theo thay vì
          // cắt chữ. ResizeObserver bên dưới đồng bộ chiều cao thật về store.
          minWidth: elementInfo.vertical && elementInfo.fixedHeight ? elementInfo.width + 'px' : undefined,
          minHeight: !elementInfo.vertical && elementInfo.fixedHeight ? elementInfo.height + 'px' : undefined,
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
          // Không cắt chữ ở mép khung nữa: tăng cỡ chữ mà khung không giãn
          // kịp thì chữ tràn ra ngoài vẫn thấy, thay vì mất tiêu như trước.
          '--paragraphSpace': `${elementInfo.paragraphSpace === undefined ? 5 : elementInfo.paragraphSpace}px`,
        }"
        v-contextmenu="contextmenus"
        @mousedown="$event => handleSelectElement($event)"
        @touchstart="$event => handleSelectElement($event)"
      >
        <ElementOutline
          :width="elementInfo.width"
          :height="elementInfo.height"
          :outline="elementInfo.outline"
        />
        <ProsemirrorEditor
          class="text"
          ref="prosemirrorEditorRef"
          :elementId="elementInfo.id"
          :defaultColor="elementInfo.defaultColor"
          :defaultFontName="elementInfo.defaultFontName"
          :editable="!elementInfo.lock"
          :value="elementInfo.content"
          @update="({ value, ignore }) => updateContent(value, ignore)"
          @focus="handleFocus"
          @blur="() => { editing = false; runAutofit() }"
          @mousedown="$event => handleSelectElement($event, false)"
        />

        <!-- 当字号过大且行高较小时，会出现文字高度溢出的情况，导致拖拽区域无法被选中，因此添加了以下节点避免该情况 -->
        <!-- Hai dải này phủ 10px trên + 10px dưới hộp chữ nên double-click
             vào hộp chữ ngắn (chữ nhỏ, hộp chỉ cao ~18-20px) gần như luôn
             rơi trúng dải phủ thay vì rơi vào ProseMirror: hộp chỉ được
             chọn (viền đứt nét + tay nắm) mà không vào sửa chữ. Vì vậy
             dblclick trên dải phủ phải chuyển thành focus + chọn từ tại
             điểm click (xem handleDragHandlerDblClick). -->
        <div class="drag-handler top" @dblclick="$event => handleDragHandlerDblClick($event)"></div>
        <div class="drag-handler bottom" @dblclick="$event => handleDragHandlerDblClick($event)"></div>
      </div>
    </div>
  </div>
</template>

<script lang="ts" setup>
import { computed, nextTick, onMounted, onUnmounted, ref, watch, useTemplateRef, type CSSProperties } from 'vue'
import { storeToRefs } from 'pinia'
import { debounce } from 'lodash'
import { useMainStore, useSlidesStore } from '@/store'
import type { PPTTextElement } from '@/types/slides'
import type { ContextmenuItem } from '@/components/Contextmenu/types'
import useElementShadow from '@/views/components/element/hooks/useElementShadow'
import useHistorySnapshot from '@/hooks/useHistorySnapshot'
import { autofitTextContent, notifyAutofitted, notifyAutofitMinScale, shouldAutofitOnLoad, markAutofittedOnLoad } from '@/utils/textAutofit'

import ElementOutline from '@/views/components/element/ElementOutline.vue'
import ProsemirrorEditor from '@/views/components/element/ProsemirrorEditor.vue'

const props = defineProps<{
  elementInfo: PPTTextElement
  selectElement: (e: MouseEvent | TouchEvent, element: PPTTextElement, canMove?: boolean) => void
  contextmenus: () => ContextmenuItem[] | null
}>()

const mainStore = useMainStore()
const slidesStore = useSlidesStore()
const { handleElementId, isScaling } = storeToRefs(mainStore)
const { slideIndex } = storeToRefs(slidesStore)

const { addHistorySnapshot } = useHistorySnapshot()

const elementRef = useTemplateRef<HTMLElement>('elementRef')
const prosemirrorEditorRef = useTemplateRef<InstanceType<typeof ProsemirrorEditor>>('prosemirrorEditorRef')

// Double-click lên drag-handler (dải phủ 10px trên/dưới hộp chữ, sinh ra
// để làm tay kéo khi chữ tràn khung): sự kiện không tới được ProseMirror
// nên hộp chữ ngắn không vào được sửa chữ — chỉ được chọn như click đơn.
// Chuyển dblclick thành focus + chọn từ tại điểm click; mousedown vẫn đi
// đường cũ nên kéo-thả hộp chữ không đổi. Hộp đã khóa thì giữ nguyên
// (không sửa được).
const handleDragHandlerDblClick = (e: MouseEvent) => {
  if (props.elementInfo.lock) return
  e.stopPropagation()
  prosemirrorEditorRef.value?.focusAtPoint(e.clientX, e.clientY)
}

// true khi user đang gõ trong hộp chữ (để không kẹp tràn lúc đang sửa)
const editing = ref(false)

// Chữ thuần lúc bắt đầu sửa trong phiên này — để blur-autofit chỉ chạy
// khi user gõ thêm chữ thật; chỉ đổi cỡ/font/màu hay kéo co đều thì chữ
// thuần không đổi nên không co lại cỡ chữ user đã chọn.
const focusPureText = ref<string | null>(null)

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

const handleSelectElement = (e: MouseEvent | TouchEvent, canMove = true) => {
  if (props.elementInfo.lock) return
  e.stopPropagation()

  props.selectElement(e, props.elementInfo, canMove)
}

// 监听文本元素的尺寸变化，当高度变化时，更新高度到vuex
// 如果高度变化时正处在缩放操作中，则等待缩放操作结束后再更新
const realHeightCache = ref(-1)
const realWidthCache = ref(-1)

watch(isScaling, () => {
  if (handleElementId.value !== props.elementInfo.id) return

  if (!isScaling.value) {
    if (!props.elementInfo.vertical && realHeightCache.value !== -1 &&
        (!props.elementInfo.fixedHeight || realHeightCache.value > props.elementInfo.height + 1)) {
      slidesStore.updateElement({
        id: props.elementInfo.id,
        props: { height: realHeightCache.value },
      })
      realHeightCache.value = -1
    }
    if (props.elementInfo.vertical && realWidthCache.value !== -1 &&
        (!props.elementInfo.fixedHeight || realWidthCache.value > props.elementInfo.width + 1)) {
      slidesStore.updateElement({
        id: props.elementInfo.id,
        props: { width: realWidthCache.value },
      })
      realWidthCache.value = -1
    }
  }
})

watch(() => props.elementInfo.inset, () => {
  nextTick(() => {
    if (!elementRef.value) return

    if (!props.elementInfo.fixedHeight && !props.elementInfo.vertical && props.elementInfo.height !== elementRef.value.offsetHeight) {
      slidesStore.updateElement({
        id: props.elementInfo.id,
        props: { height: elementRef.value.offsetHeight },
      })
    }
    if (!props.elementInfo.fixedHeight && props.elementInfo.vertical && props.elementInfo.width !== elementRef.value.offsetWidth) {
      slidesStore.updateElement({
        id: props.elementInfo.id,
        props: { width: elementRef.value.offsetWidth },
      })
    }
  })
})

const updateTextElementHeight = (entries: ResizeObserverEntry[]) => {
  const contentRect = entries[0].contentRect
  if (!elementRef.value) return

  const realHeight = contentRect.height + inset.value[0] + inset.value[2]
  const realWidth = contentRect.width + inset.value[1] + inset.value[3]

  if (!props.elementInfo.fixedHeight && !props.elementInfo.vertical && props.elementInfo.height !== realHeight) {
    if (!isScaling.value) {
      slidesStore.updateElement({
        id: props.elementInfo.id,
        props: { height: realHeight },
      })
    }
    else realHeightCache.value = realHeight
  }
  if (!props.elementInfo.fixedHeight && props.elementInfo.vertical && props.elementInfo.width !== realWidth) {
    if (!isScaling.value) {
      slidesStore.updateElement({
        id: props.elementInfo.id,
        props: { width: realWidth },
      })
    }
    else realWidthCache.value = realWidth
  }
  // Hộp cố định chiều cao: chỉ TỰ GIÃN khi nội dung lớn hơn khung (tăng cỡ
  // chữ, gõ thêm dòng), không tự co dưới mức user đã chốt/kéo.
  if (props.elementInfo.fixedHeight && !props.elementInfo.vertical && realHeight > props.elementInfo.height + 1) {
    if (!isScaling.value) {
      slidesStore.updateElement({
        id: props.elementInfo.id,
        props: { height: realHeight },
      })
    }
    else realHeightCache.value = realHeight
  }
  if (props.elementInfo.fixedHeight && props.elementInfo.vertical && realWidth > props.elementInfo.width + 1) {
    if (!isScaling.value) {
      slidesStore.updateElement({
        id: props.elementInfo.id,
        props: { width: realWidth },
      })
    }
    else realWidthCache.value = realWidth
  }
}
const resizeObserver = new ResizeObserver(updateTextElementHeight)

onMounted(() => {
  if (elementRef.value) resizeObserver.observe(elementRef.value)
  // Tự co chữ khi nạp slide (chỉ hộp chữ cố định chiều cao bị tràn)
  nextTick(() => {
    requestAnimationFrame(() => runAutofit(true))
  })
})
onUnmounted(() => {
  if (elementRef.value) resizeObserver.unobserve(elementRef.value)
})

const updateContent = (content: string, ignore = false) => {
  slidesStore.updateElement({
    id: props.elementInfo.id,
    props: { content },
  })
  
  if (!ignore) addHistorySnapshot()
}

// Tự co chữ khi tràn khung (tính năng #6).
// Chỉ áp cho hộp chữ thường có chiều cao cố định, không áp cho hộp chữ dọc
// (tràn theo chiều ngang) hay hộp đã khóa. Không chạy trong lúc đang gõ,
// chỉ chạy khi kết thúc sửa (blur) và lúc nạp slide.
// Co chữ là một lần sửa nên đi qua updateContent bình thường để có trong
// lịch sử hoàn tác; chỉ thu nhỏ, không bao giờ phóng to lại.
const getLiveContent = (): string => {
  // Đọc HTML trực tiếp từ DOM của ProseMirror để lấy nội dung mới nhất,
  // vì update (debounce 300ms) có thể chưa kịp đồng bộ về store lúc blur.
  const editor = elementRef.value?.querySelector('.ProseMirror')
  if (editor) return editor.innerHTML
  return props.elementInfo.content
}

// Chữ thuần (bỏ hết thẻ) để so sánh nội dung có đổi chữ thật hay không;
// chuẩn hoá khoảng trắng để serialize HTML khác nhau không tính là đổi.
const getPureText = (content: string): string => content.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()

const handleFocus = () => {
  editing.value = true
  focusPureText.value = getPureText(getLiveContent())
}

const runAutofit = (fromLoad = false): boolean => {
  if (!props.elementInfo.fixedHeight || props.elementInfo.vertical || props.elementInfo.lock) return false
  if (!elementRef.value) return false
  // Đường blur: chỉ co khi user gõ thêm chữ thật trong phiên sửa này.
  // Chỉ đổi cỡ/font/màu hay kéo co đều (chữ thuần không đổi) thì bỏ qua,
  // và ghi nhớ luôn nội dung hiện tại là đã vừa ý để lần nạp slide sau
  // cũng không co lại cỡ chữ user đã chọn (lệnh panel focus lại editor
  // sau khi áp dụng nên lần blur sau đó sẽ ghi nhớ cỡ mới).
  if (!fromLoad && focusPureText.value !== null && getPureText(getLiveContent()) === focusPureText.value) {
    markAutofittedOnLoad(props.elementInfo.id, props.elementInfo.content)
    return false
  }
  if (!shouldAutofitOnLoad(props.elementInfo.id, props.elementInfo.content)) return false

  const result = autofitTextContent(getLiveContent(), elementRef.value)
  if (!result.fitted) return false

  updateContent(result.content)
  markAutofittedOnLoad(props.elementInfo.id, result.content)
  // Đã co tới sàn 60% mà vẫn tràn thì báo để user tăng khung/bớt chữ,
  // thay vì chỉ báo "đã co chữ" như bình thường.
  if (result.minScaleReached) notifyAutofitMinScale(slideIndex.value + 1)
  else notifyAutofitted(slideIndex.value + 1)
  return true
}

const checkEmptyText = debounce(function() {
  const pureText = props.elementInfo.content.replace(/<[^>]+>/g, '')
  if (!pureText) slidesStore.deleteElement(props.elementInfo.id)
}, 300, { trailing: true })

const isHandleElement = computed(() => handleElementId.value === props.elementInfo.id)
watch(isHandleElement, () => {
  if (!isHandleElement.value && !editing.value) checkEmptyText()
})
</script>

<style lang="scss" scoped>
.editable-element-text {
  position: absolute;

  &.lock .element-content {
    cursor: default;
  }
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
  cursor: move;

  .text {
    position: relative;
  }

  ::v-deep(a) {
    cursor: text;
  }
}
.drag-handler {
  height: 10px;
  position: absolute;
  left: 0;
  right: 0;

  &.top {
    top: 0;
  }
  &.bottom {
    bottom: 0;
  }
}
</style>
