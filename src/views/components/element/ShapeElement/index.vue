<template>
  <div 
    class="editable-element-shape"
    :class="{
      'lock': elementInfo.lock,
      'format-painter': shapeFormatPainter,
    }"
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
        ref="patternContentRef"
        :class="{ 'adjusting-pattern': isAdjusting, 'dragging-pattern': isDragging }"
        :style="{
          opacity: elementInfo.opacity,
          filter: shadowStyle ? `drop-shadow(${shadowStyle})` : '',
          transform: flipStyle,
          color: text.defaultColor,
          fontFamily: text.defaultFontName,
        }"
        v-contextmenu="contextmenus"
        @mousedown="$event => handleMouseDown($event)"
        @mouseup="execFormatPainter()"
        @touchstart="$event => handleSelectElement($event)"
        @dblclick="$event => handleDblClick($event)"
      >
        <svg 
          overflow="visible" 
          :width="elementInfo.width"
          :height="elementInfo.height"
        >
          <defs>
            <PatternDefs
              v-if="elementInfo.pattern"
              :id="`editable-pattern-${elementInfo.id}`" 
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
              :id="`editable-gradient-${elementInfo.id}`" 
              :type="elementInfo.gradient.type"
              :colors="elementInfo.gradient.colors"
              :rotate="elementInfo.gradient.rotate"
            />
            <StrokeClipPath
              v-if="outlinePosition !== 'center'"
              :id="`stroke-clip-editable-${elementInfo.id}`"
              :position="outlinePosition"
            >
              <path :d="elementInfo.path" />
            </StrokeClipPath>
          </defs>
          <g 
            :transform="`scale(${elementInfo.width / elementInfo.viewBox[0]}, ${elementInfo.height / elementInfo.viewBox[1]}) translate(0,0) matrix(1,0,0,1,0,0)`"
          >
            <path 
              class="shape-path"
              vector-effect="non-scaling-stroke" 
              stroke-linecap="butt" 
              stroke-miterlimit="8"
              :d="elementInfo.path" 
              :fill="fill"
              :stroke="outlineColor"
              :stroke-width="renderStrokeWidth" 
              :stroke-dasharray="renderStrokeDashArray" 
              :clip-path="outlinePosition === 'center' ? undefined : `url(#stroke-clip-editable-${elementInfo.id})`"
            ></path>
          </g>
        </svg>

        <div class="shape-text" 
          ref="shapeTextRef"
          :class="[text.align, { 'editable': editable || text.content }]"
          :style="{
            lineHeight: text.lineHeight,
            letterSpacing: (text.wordSpace || 0) + 'px',
            padding: `${inset[0]}px ${inset[1]}px ${inset[2]}px ${inset[3]}px`,
            '--paragraphSpace': `${text.paragraphSpace === undefined ? 5 : text.paragraphSpace}px`,
            // Kẹp chữ ở mép shape khi không đang sửa: chữ đã co tới sàn 60%
            // mà vẫn tràn thì không chạy ra khỏi shape nữa. Lúc đang gõ thì
            // để tràn tự nhiên để user thấy hết chữ đang gõ.
            overflow: editable ? 'visible' : 'hidden',
          }"
        >
          <ProsemirrorEditor
            ref="prosemirrorEditorRef"
            v-if="editable || text.content"
            :elementId="elementInfo.id"
            :defaultColor="text.defaultColor"
            :defaultFontName="text.defaultFontName"
            :editable="!elementInfo.lock"
            :value="text.content"
            @update="({ value, ignore }) => updateText(value, ignore)"
            @focus="handleFocus"
            @blur="() => { runAutofit(); checkEmptyText() }"
            @mousedown="$event => isAdjusting ? handleMouseDown($event) : handleSelectElement($event, false)"
          />
        </div>
      </div>
    </div>
  </div>
</template>

<script lang="ts" setup>
import { computed, nextTick, onMounted, ref, toRef, watch, useTemplateRef } from 'vue'
import { storeToRefs } from 'pinia'
import { useMainStore, useSlidesStore } from '@/store'
import type { PPTShapeElement, ShapeText } from '@/types/slides'
import type { ContextmenuItem } from '@/components/Contextmenu/types'
import useElementOutline from '@/views/components/element/hooks/useElementOutline'
import useElementShadow from '@/views/components/element/hooks/useElementShadow'
import useElementFlip from '@/views/components/element/hooks/useElementFlip'
import useElementFill from '@/views/components/element/hooks/useElementFill'
import useHistorySnapshot from '@/hooks/useHistorySnapshot'
import useShapePatternAdjust from '@/hooks/useShapePatternAdjust'
import { autofitTextContent, notifyAutofitted, notifyAutofitMinScale, shouldAutofitOnLoad, markAutofittedOnLoad } from '@/utils/textAutofit'

import GradientDefs from './GradientDefs.vue'
import PatternDefs from './PatternDefs.vue'
import StrokeClipPath from '@/views/components/element/StrokeClipPath.vue'
import ProsemirrorEditor from '@/views/components/element/ProsemirrorEditor.vue'

const props = defineProps<{
  elementInfo: PPTShapeElement
  selectElement: (e: MouseEvent | TouchEvent, element: PPTShapeElement, canMove?: boolean) => void
  contextmenus: () => ContextmenuItem[] | null
}>()

const mainStore = useMainStore()
const slidesStore = useSlidesStore()
const { theme, slideIndex } = storeToRefs(slidesStore)
const { handleElementId, shapeFormatPainter } = storeToRefs(mainStore)

const { addHistorySnapshot } = useHistorySnapshot()

const handleSelectElement = (e: MouseEvent | TouchEvent, canMove = true) => {
  if (props.elementInfo.lock) return
  e.stopPropagation()

  props.selectElement(e, props.elementInfo, canMove)
}

// Chỉnh hình trực tiếp trong shape (pattern fill) bằng kéo/lăn chuột
const patternContentRef = useTemplateRef<HTMLElement>('patternContentRef')
const { isAdjusting, isDragging, enterAdjustMode, exitAdjustMode, startPatternDrag } = useShapePatternAdjust(toRef(props, 'elementInfo'), patternContentRef)

// Trong chế độ chỉnh hình, mousedown trên shape kéo HÌNH bên trong thay vì
// kéo di chuyển element (không gọi handleSelectElement / selectElement).
const handleMouseDown = (e: MouseEvent) => {
  if (isAdjusting.value) {
    e.stopPropagation()
    startPatternDrag(e)
    return
  }
  handleSelectElement(e)
}

const execFormatPainter = () => {
  if (!shapeFormatPainter.value) return
  const { keep, ...newProps } = shapeFormatPainter.value

  slidesStore.updateElement({
    id: props.elementInfo.id, 
    props: newProps,
  })
  
  addHistorySnapshot()
  if (!keep) mainStore.setShapeFormatPainter(null)
}

const element = computed(() => props.elementInfo)
const { fill } = useElementFill(element, 'editable')

const outline = computed(() => props.elementInfo.outline)
const { outlineColor, outlinePosition, renderStrokeWidth, renderStrokeDashArray } = useElementOutline(outline)

const shadow = computed(() => props.elementInfo.shadow)
const { shadowStyle } = useElementShadow(shadow)

const flipH = computed(() => props.elementInfo.flipH)
const flipV = computed(() => props.elementInfo.flipV)
const { flipStyle } = useElementFlip(flipH, flipV)

const editable = ref(false)

watch(handleElementId, () => {
  if (handleElementId.value !== props.elementInfo.id) {
    if (editable.value) editable.value = false
    // Bấm ra ngoài shape / chọn element khác → thoát chế độ chỉnh hình
    exitAdjustMode()
  }
})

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

const updateText = (content: string, ignore = false) => {
  const _text = { ...text.value, content }
  slidesStore.updateElement({
    id: props.elementInfo.id, 
    props: { text: _text },
  })
  
  if (!ignore) addHistorySnapshot()
}

const shapeTextRef = useTemplateRef<HTMLElement>('shapeTextRef')

// Tự co chữ trong shape khi tràn khung — trước đây chỉ hộp chữ thường mới có
// autofit, chữ trong shape không co nên tràn ra ngoài shape. Chạy khi kết
// thúc sửa (blur) và lúc nạp slide, cùng sàn 60% như hộp chữ thường.
// Co chữ là một lần sửa nên đi qua updateText bình thường để có trong lịch
// sử hoàn tác; chỉ thu nhỏ, không bao giờ phóng to lại.
const getLiveContent = (): string => {
  // Đọc HTML trực tiếp từ DOM của ProseMirror để lấy nội dung mới nhất,
  // vì update (debounce 300ms) có thể chưa kịp đồng bộ về store lúc blur.
  const editor = shapeTextRef.value?.querySelector('.ProseMirror')
  if (editor) return editor.innerHTML
  return text.value.content
}

// Chữ thuần lúc bắt đầu sửa trong phiên này — để blur-autofit chỉ chạy
// khi user gõ thêm chữ thật; chỉ đổi cỡ/font/màu hay kéo co đều thì chữ
// thuần không đổi nên không co lại cỡ chữ user đã chọn.
const focusPureText = ref<string | null>(null)

// Chữ thuần (bỏ hết thẻ) để so sánh nội dung có đổi chữ thật hay không;
// chuẩn hoá khoảng trắng để serialize HTML khác nhau không tính là đổi.
const getPureText = (content: string): string => content.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()

const handleFocus = () => {
  focusPureText.value = getPureText(getLiveContent())
}

const runAutofit = (fromLoad = false): boolean => {
  if (props.elementInfo.lock) return false
  if (!shapeTextRef.value) return false
  // Đường blur: chỉ co khi user gõ thêm chữ thật trong phiên sửa này.
  // Chỉ đổi cỡ/font/màu hay kéo co đều (chữ thuần không đổi) thì bỏ qua,
  // và ghi nhớ luôn nội dung hiện tại là đã vừa ý để lần nạp slide sau
  // cũng không co lại cỡ chữ user đã chọn (lệnh panel focus lại editor
  // sau khi áp dụng nên lần blur sau đó sẽ ghi nhớ cỡ mới).
  if (!fromLoad && focusPureText.value !== null && getPureText(getLiveContent()) === focusPureText.value) {
    markAutofittedOnLoad(props.elementInfo.id, text.value.content)
    return false
  }
  if (!shouldAutofitOnLoad(props.elementInfo.id, text.value.content)) return false

  const result = autofitTextContent(getLiveContent(), shapeTextRef.value)
  if (!result.fitted) return false

  updateText(result.content)
  markAutofittedOnLoad(props.elementInfo.id, result.content)
  // Đã co tới sàn 60% mà vẫn tràn thì báo để user tăng cỡ shape/bớt chữ,
  // thay vì chỉ báo "đã co chữ" như bình thường.
  if (result.minScaleReached) notifyAutofitMinScale(slideIndex.value + 1)
  else notifyAutofitted(slideIndex.value + 1)
  return true
}

onMounted(() => {
  // Tự co chữ khi nạp slide (chỉ shape có chữ bị tràn)
  nextTick(() => {
    requestAnimationFrame(() => runAutofit(true))
  })
})

const checkEmptyText = () => {
  if (!props.elementInfo.text) return

  const pureText = props.elementInfo.text.content.replace(/<[^>]+>/g, '')
  if (!pureText) {
    slidesStore.removeElementProps({ id: props.elementInfo.id, propName: 'text' })
    addHistorySnapshot()
  }
}

const prosemirrorEditorRef = useTemplateRef<InstanceType<typeof ProsemirrorEditor>>('prosemirrorEditorRef')
const startEdit = () => {
  editable.value = true
  nextTick(() => prosemirrorEditorRef.value && prosemirrorEditorRef.value.focus())
}

// Shape vừa có hình vừa có chữ: chỉ mở sửa chữ khi double-click đúng vào
// khung chữ đang hiển thị, còn lại vào chế độ chỉnh hình.
const hasText = computed(() => {
  return (text.value.content || '').replace(/<[^>]+>/g, '').trim() !== ''
})

const isPointInTextBox = (e: MouseEvent) => {
  const editor = shapeTextRef.value?.querySelector('.ProseMirror')
  if (!editor) return false
  const rect = editor.getBoundingClientRect()
  const pad = 4
  return e.clientX >= rect.left - pad && e.clientX <= rect.right + pad &&
         e.clientY >= rect.top - pad && e.clientY <= rect.bottom + pad
}

const handleDblClick = (e: MouseEvent) => {
  // Shape khóa: giữ nguyên hành vi cũ
  if (props.elementInfo.lock) {
    startEdit()
    return
  }
  if (props.elementInfo.pattern) {
    // Double-click lần nữa vào shape → thoát chế độ chỉnh hình (toggle)
    if (isAdjusting.value) {
      exitAdjustMode()
      return
    }
    // Bấm đúng khung chữ thì sửa chữ; không đo được khung chữ (hoặc không
    // có chữ) thì vào chế độ chỉnh hình.
    if (hasText.value && isPointInTextBox(e)) {
      startEdit()
      return
    }
    // Thoát sửa chữ nếu đang mở rồi vào chế độ chỉnh hình
    editable.value = false
    enterAdjustMode()
    return
  }
  startEdit()
}
</script>

<style lang="scss" scoped>
.editable-element-shape {
  position: absolute;
  pointer-events: none;
  background-size: contain;

  &.lock .element-content {
    cursor: default;
  }
  &.format-painter .element-content {
    cursor: url(data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMzQiIGhlaWdodD0iMTYiIGZpbGw9Im5vbmUiIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyI+PHBhdGggZD0iTTIuNzUgMTMuNzY0VjEuNDIxYS4zLjMgMCAwMS40NDgtLjI2bDEwLjkxIDYuMTk3YS4zLjMgMCAwMS0uMTE2LjU1OWwtNC4xOTYuNDQyIDIuNTgyIDQuNDcyYS4zLjMgMCAwMS0uMTEuNDFsLTMuMTg0IDEuODM4YS4zLjMgMCAwMS0uNDEtLjExbC0yLjU4MS00LjQ3Mi0yLjgxIDMuNDU2YS4zLjMgMCAwMS0uNTMzLS4xODl6IiBmaWxsPSIjZmZmIiBzdHJva2U9IiMzMzMiIHN0cm9rZS13aWR0aD0iMS41IiBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS1saW5lam9pbj0icm91bmQiLz48cGF0aCBkPSJNMjYgMTQuNWw0LjUtNC41LTYtNmMtMiAyLTMgMi01LjUgMi41LjQgMy4yIDQuODMzIDYuNjY3IDcgOHptNC41ODgtNC40OTRhLjMuMyAwIDAwLjQyNCAwbC42OC0uNjhhMS41IDEuNSAwIDAwMC0yLjEyMUwzMC4zNCA1Ljg1MmwyLjAyNi0xLjU4MmExLjYyOSAxLjYyOSAwIDEwLTIuMjgtMi4yOTZsLTEuNjAzIDIuMDIxLTEuMzU3LTEuMzU2YTEuNSAxLjUgMCAwMC0yLjEyIDBsLS42ODEuNjhhLjMuMyAwIDAwMCAuNDI0bDYuMjYzIDYuMjYzeiIgZmlsbD0iI2ZmZiIvPjxwYXRoIGQ9Ik0yNC41NDMgMy45NjFzLTEuMDMgMS4yMDItMi40OTQgMS44OTFjLTEuMDA2LjQ3NC0yLjE4MS41ODUtMi43MzQuNjI3LS4yLjAxNC0uMzQ0LjIwOS0uMjc3LjM5OC4yOTMuODIgMS4xMTIgMi44MDEgMi42NTggNC4zNDcgMi4xMjYgMi4xMjYgMy42NTkgMi45NjggNC4xNDIgMy4yMDIuMS4wNDguMjE1LjAzLjI5OS0uMDQxLjM4NS0uMzI2IDEuNS0xLjI3NyAyLjIxLTEuOTg2Ljg5MS0uODkgMi4xODYtMi40NDggMi4xODYtMi40NDhtLjQ4LjA1NWEuMy4zIDAgMDEtLjQyNSAwbC02LjI2My02LjI2M2EuMy4zIDAgMDEwLS40MjRsLjY4LS42OGExLjUgMS41IDAgMDEyLjEyMiAwbDEuMzU2IDEuMzU2IDEuNjA0LTIuMDIxYTEuNjI5IDEuNjI5IDAgMTEyLjI3OSAyLjI5NkwzMC4zNCA1Ljg1MmwxLjM1MyAxLjM1M2ExLjUgMS41IDAgMDEwIDIuMTIxbC0uNjguNjh6IiBzdHJva2U9IiMzMzMiIHN0cm9rZS13aWR0aD0iMS41IiBzdHJva2UtbGluZWNhcD0icm91bmQiLz48L3N2Zz4=) 2 5, default !important;
  }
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
  cursor: move;

  // Đang chỉnh hình trong shape: viền + con trỏ phải khác hẳn lúc chọn
  // thường, nếu không user không biết mình đang trong hay ngoài chế độ.
  // NGUYÊN NHÂN GỐC bản cũ không thấy: viền chọn thường (BorderLine ở
  // ShapeElementOperate) CŨNG là nét đứt 1px $themeColor — comment cũ ghi
  // nhầm là "nét liền" — nên viền chỉnh hình cũ (2px dashed $themeColor,
  // offset 2px) chìm hẳn vào viền chọn, nhìn như chỉ đang chọn thường.
  // Bản mới: cam đậm #d97706 (khác hẳn xanh $themeColor), đứt nét to hơn,
  // cách xa viền chọn 5px. Con trỏ grab/grabbing ép bằng !important cho
  // cả phần tử con bên trong shape (khung chữ, ProseMirror/contenteditable,
  // svg) — nếu không, rê chuột lên vùng chữ sẽ hiện con trỏ soạn thảo hay
  // mũi tên thay vì bàn tay.
  &.adjusting-pattern {
    outline: 2px dashed #d97706;
    outline-offset: 5px;
  }
  &.adjusting-pattern,
  &.adjusting-pattern * {
    cursor: grab !important;
  }
  &.adjusting-pattern.dragging-pattern,
  &.adjusting-pattern.dragging-pattern * {
    cursor: grabbing !important;
  }

  svg {
    transform-origin: 0 0;
    overflow: visible;
    display: block;
  }

  .shape-path {
    pointer-events: all;
  }
}
.shape-text {
  display: flex;
  flex-direction: column;
  line-height: 1.5;
  text-align: center;
  word-break: break-word;
  pointer-events: none;
  @include absolute-0();

  &.editable {
    pointer-events: all;
  }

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
