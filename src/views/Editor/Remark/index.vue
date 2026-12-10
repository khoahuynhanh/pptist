<template>
  <div class="remark">
    <div 
      class="resize-handler"
      @mousedown="$event => resize($event)"
    ></div>
    <div class="remark-editor">
      <Editor
        :value="remark"
        ref="editorRef"
        @update="value => handleInput(value)"
      />
    </div>
    <!-- Cụm zoom cố định ở góc phải thanh dưới cùng: trước đây % zoom chỉ
         nằm trên thanh công cụ trên cùng, thu nhỏ cửa sổ là mất; nay luôn
         thấy ở đây gồm −, %, +, Vừa màn hình. -->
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

import Editor from './Editor.vue'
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