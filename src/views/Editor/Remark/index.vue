<template>
  <div class="remark">
    <div 
      class="resize-handler"
      @mousedown="$event => resize($event)"
    ></div>
    <div class="remark-toolbar">
      <span class="remark-title">Ghi chú thuyết trình</span>
      <Button size="small" :disabled="isGeneratingRemark" @click="generateRemark()">
        {{ isGeneratingRemark ? 'Đang viết ghi chú…' : 'AI viết ghi chú' }}
      </Button>
    </div>
    <div class="remark-editor">
      <Editor
        style="flex: 1; min-height: 0; height: auto;"
        :value="remark"
        ref="editorRef"
        @update="value => handleInput(value)"
      />
    </div>
    <div class="zoom-control">
      <span class="zoom-btn" v-tooltip="'Thu nhỏ khung vẽ (Ctrl + -)'" @click="scaleCanvas('-')">
        <i-icon-park-outline:minus />
      </span>
      <Popover trigger="click" v-model:value="zoomMenuVisible" :offset="10">
        <template #content>
          <PopoverMenuItem
            v-for="item in zoomPresetList"
            :key="item"
            @click="applyZoomPreset(item)"
          >{{ item }}%</PopoverMenuItem>
          <PopoverMenuItem @click="resetCanvas(); zoomMenuVisible = false">Vừa màn hình</PopoverMenuItem>
        </template>
        <span class="zoom-text">{{ canvasScalePercentage }}</span>
      </Popover>
      <span class="zoom-btn" v-tooltip="'Phóng to khung vẽ (Ctrl + =)'" @click="scaleCanvas('+')">
        <i-icon-park-outline:plus />
      </span>
      <span class="zoom-btn" v-tooltip="'Vừa màn hình (Ctrl + 0)'" @click="resetCanvas()">
        <i-icon-park-outline:full-screen />
      </span>
    </div>
  </div>
</template>

<script lang="ts" setup>
import { computed, nextTick, ref, useTemplateRef, watch } from 'vue'
import { storeToRefs } from 'pinia'
import { useSlidesStore } from '@/store'
import useScaleCanvas from '@/hooks/useScaleCanvas'
import api, { getTextProviderName, mapGeminiTextError } from '@/services'
import message from '@/utils/message'
import { confirmDialog } from '@/utils/confirm'
import { htmlToText } from '@/utils/common'
import type { PPTShapeElement, PPTTextElement } from '@/types/slides'

import Editor from './Editor.vue'
import Button from '@/components/Button.vue'
import Popover from '@/components/Popover.vue'
import PopoverMenuItem from '@/components/PopoverMenuItem.vue'

const props = defineProps<{
  height: number
}>()

const emit = defineEmits<{
  (event: 'update:height', payload: number): void
}>()

const slidesStore = useSlidesStore()
const { currentSlide } = storeToRefs(slidesStore)

const {
  scaleCanvas,
  setCanvasScalePercentage,
  resetCanvas,
  canvasScalePercentage,
} = useScaleCanvas()

const zoomPresetList = [200, 150, 125, 100, 75, 50]
const zoomMenuVisible = ref(false)

const applyZoomPreset = (value: number) => {
  setCanvasScalePercentage(value)
  zoomMenuVisible.value = false
}

const editorRef = useTemplateRef<InstanceType<typeof Editor>>('editorRef')
watch(() => currentSlide.value.id, () => {
  nextTick(() => {
    editorRef.value!.updateTextContent()
  })
}, {
  immediate: true,
})

const remark = computed(() => currentSlide.value?.remark || '')

const isGeneratingRemark = ref(false)

// Lấy toàn bộ chữ trên slide hiện tại (ô chữ + chữ trong shape) làm
// nguyên liệu cho AI viết ghi chú thuyết trình.
const getSlideText = (): string => {
  const parts: string[] = []
  for (const el of currentSlide.value?.elements || []) {
    if (el.type === 'text' && (el as PPTTextElement).content) {
      parts.push(htmlToText((el as PPTTextElement).content))
    }
    else if (el.type === 'shape' && (el as PPTShapeElement).text?.content) {
      parts.push(htmlToText((el as PPTShapeElement).text!.content))
    }
  }
  return parts.map(text => text.trim()).filter(Boolean).join('\n')
}

const textToRemarkHtml = (text: string): string => {
  const escape = (value: string) => value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
  return text
    .split('\n')
    .map(line => line.trim())
    .filter(Boolean)
    .map(line => `<p>${escape(line)}</p>`)
    .join('')
}

// AI viết ghi chú thuyết trình từ nội dung slide: ghi chú đã có thì hỏi
// trước khi thay thế, chưa có thì điền thẳng vào ô.
const generateRemark = async () => {
  if (isGeneratingRemark.value) return

  const slideText = getSlideText()
  if (!slideText) return message.error('Slide này chưa có nội dung chữ để viết ghi chú')

  if (remark.value.trim()) {
    const ok = await confirmDialog({
      title: 'Ghi chú đã có nội dung',
      message: 'Slide đã có ghi chú, có muốn AI viết lại và thay thế không?',
      confirmText: 'Viết lại',
      cancelText: 'Giữ nguyên',
    })
    if (!ok) return
  }

  isGeneratingRemark.value = true
  try {
    const stream = await api.AI_Remark({ content: slideText })
    const reader: ReadableStreamDefaultReader = stream.body.getReader()
    const decoder = new TextDecoder('utf-8')
    let resultText = ''
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      resultText += decoder.decode(value, { stream: true })
    }
    const html = textToRemarkHtml(resultText)
    if (!html) throw new Error(`${getTextProviderName()} không trả về ghi chú, vui lòng thử lại`)
    slidesStore.updateSlide({ remark: html })
    await nextTick()
    editorRef.value!.updateTextContent()
    message.success('Đã viết ghi chú thuyết trình bằng AI')
  }
  catch (err: any) {
    message.error(mapGeminiTextError(err))
  }
  finally {
    isGeneratingRemark.value = false
  }
}

const handleInput = (content: string) => {
  slidesStore.updateSlide({ remark: content })
}

const resize = (e: MouseEvent) => {
  let isMouseDown = true
  const startPageY = e.pageY
  const originHeight = props.height

  document.onmousemove = e => {
    if (!isMouseDown) return

    const currentPageY = e.pageY

    const moveY = currentPageY - startPageY
    let newHeight = -moveY + originHeight

    if (newHeight < 40) newHeight = 40
    if (newHeight > 360) newHeight = 360

    emit('update:height', newHeight)
  }

  document.onmouseup = () => {
    isMouseDown = false
    document.onmousemove = null
    document.onmouseup = null
  }
}
</script>

<style lang="scss" scoped>
.remark {
  position: relative;
  border-top: 1px solid $borderColor;
  display: flex;
  flex-direction: column;
}
.remark-toolbar {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 4px 8px;
  border-bottom: 1px solid $borderColor;
  background-color: #fff;
}
.remark-title {
  font-size: 12px;
  font-weight: 700;
  color: #0F172A;
}
// Chừa chỗ bên phải cho cụm zoom để chữ ghi chú không chui xuống dưới nút.
.remark-editor {
  padding-right: 236px;
}
.zoom-control {
  position: absolute;
  right: 8px;
  top: 50%;
  transform: translateY(-50%);
  height: 30px;
  display: flex;
  align-items: center;
  padding: 0 4px;
  background-color: #fff;
  border: 1px solid $borderColor;
  border-radius: $borderRadius;
  z-index: 3;
  user-select: none;

  .zoom-btn {
    height: 24px;
    min-width: 24px;
    display: flex;
    justify-content: center;
    align-items: center;
    font-size: 13px;
    border-radius: $borderRadius;
    cursor: pointer;
    padding: 0 2px;

    &:hover {
      background-color: rgba(37, 99, 235, .08);
      color: $themeColor;
    }
  }
  .zoom-text {
    display: inline-block;
    width: 44px;
    text-align: center;
    font-size: 12px;
    cursor: pointer;
  }
}
.resize-handler {
  height: 7px;
  position: absolute;
  top: -3px;
  left: 0;
  right: 0;
  cursor: n-resize;
  z-index: 2;
}
</style>