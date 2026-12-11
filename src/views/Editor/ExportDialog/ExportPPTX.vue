<template>
  <div class="export-pptx-dialog">
    <div class="thumbnails-view">
      <div class="thumbnails" ref="imageThumbnailsRef">
        <ThumbnailSlide 
          class="export-thumbnail" 
          v-for="slide in renderSlides" 
          :key="slide.id" 
          :slide="slide" 
          :size="1600" 
          :slideIndex="slides.indexOf(slide)"
          showMaster
        />
      </div>
    </div>
    <div class="configs">
      <div class="row">
        <div class="title">Phạm vi xuất:</div>
        <RadioGroup
          class="config-item"
          v-model:value="rangeType"
        >
          <RadioButton style="flex: 1 1 auto;" value="all">Tất cả</RadioButton>
          <RadioButton style="flex: 1 1 auto;" value="current">Trang hiện tại</RadioButton>
          <RadioButton style="flex: 1 1 auto;" value="custom">Tùy chỉnh</RadioButton>
        </RadioGroup>
      </div>
      <div class="row">
        <div class="title">Chế độ xuất:</div>
        <RadioGroup
          class="config-item"
          v-model:value="exportMode"
        >
          <RadioButton style="flex: 1 1 auto;" value="standard">Bản chuẩn</RadioButton>
          <RadioButton style="flex: 1 1 auto;" value="image">Bản chỉ ảnh</RadioButton>
        </RadioGroup>
      </div>
      <div class="row" style="margin-bottom: 32px" v-if="rangeType === 'custom'">
        <div class="title" :data-range="`(${range[0]} ~ ${range[1]})`">Phạm vi tùy chỉnh:</div>
        <Slider
          class="config-item"
          range
          :min="1"
          :max="slides.length"
          :step="1"
          v-model:value="range"
        />
      </div>
      
      <template v-if="exportMode === 'standard'">
        <div class="row">
          <div class="title">Tên file:</div>
          <div class="config-item">
            <Input v-model:value="fileName" placeholder="Tên file">
              <template #suffix>.pptx</template>
            </Input>
          </div>
        </div>
        <div class="row">
          <div class="title">Bỏ qua âm thanh/video:</div>
          <div class="config-item">
            <Switch v-model:value="ignoreMedia" v-tooltip="'Khi xuất, âm thanh/video được bỏ qua theo mặc định. Nếu slide của bạn có phần tử âm thanh/video và bạn muốn xuất chúng vào tệp PPTX, hãy tắt tùy chọn “Bỏ qua âm thanh/video”, nhưng lưu ý việc này sẽ làm tăng đáng kể thời gian xuất.'" />
          </div>
        </div>
        <div class="row">
          <div class="title">Ghi đè slide cái mặc định:</div>
          <div class="config-item">
            <Switch v-model:value="masterOverwrite" />
          </div>
        </div>

        <div class="tip" v-if="!ignoreMedia">
          Lưu ý: 1. Định dạng xuất được hỗ trợ: video avi, mp4, m4v, mov, wmv; audio mp3, m4a, mp4, wav, wma; 2. Video/audio khác định dạng sẽ xuất bằng ảnh bìa (video) hoặc ghi chú (audio); 3. Không xuất được tài nguyên khác miền.
        </div>
        <div class="tip" v-if="ignoreMedia && skippedMediaText" style="color: #e6a23c;">
          Sẽ bỏ qua {{ skippedMediaText }}
        </div>
      </template>
    </div>
    <div class="btns">
      <Button class="btn export" type="primary" :disabled="exporting" @click="execExport()"><i-icon-park-outline:download /> {{ exporting ? (exportProgress.total ? `Đang xuất... ${exportProgress.done}/${exportProgress.total} slide` : 'Đang xuất...') : 'Xuất PPTX' }}</Button>
      <Button class="btn close" @click="emit('close')">Đóng</Button>
    </div>

    <FullscreenSpin :loading="exporting" :tip="exportProgress.total ? `Đang xuất... ${exportProgress.done}/${exportProgress.total} slide` : 'Đang xuất...'" />
  </div>
</template>

<script lang="ts" setup>
import { computed, ref, useTemplateRef } from 'vue'
import { storeToRefs } from 'pinia'
import { useSlidesStore } from '@/store'
import useExport from '@/hooks/useExport'

import ThumbnailSlide from '@/views/components/ThumbnailSlide/index.vue'
import FullscreenSpin from '@/components/FullscreenSpin.vue'
import Switch from '@/components/Switch.vue'
import Slider from '@/components/Slider.vue'
import Button from '@/components/Button.vue'
import RadioButton from '@/components/RadioButton.vue'
import RadioGroup from '@/components/RadioGroup.vue'
import Input from '@/components/Input.vue'

const emit = defineEmits<{
  (event: 'close'): void
}>()

const { slides, currentSlide, title } = storeToRefs(useSlidesStore())

const { exportPPTX, exportImagePPTX, exporting, exportProgress } = useExport()

const imageThumbnailsRef = useTemplateRef<HTMLElement>('imageThumbnailsRef')
const rangeType = ref<'all' | 'current' | 'custom'>('all')
const exportMode = ref<'standard' | 'image'>('standard')
const range = ref<[number, number]>([1, slides.value.length])
const masterOverwrite = ref(true)
const ignoreMedia = ref(false)
const fileName = ref(title.value)

const selectedSlides = computed(() => {
  if (rangeType.value === 'all') return slides.value
  if (rangeType.value === 'current') return [currentSlide.value]
  return slides.value.filter((item, index) => {
    const [min, max] = range.value
    return index >= min - 1 && index <= max - 1
  })
})

const skippedMedia = computed(() => {
  const videos: number[] = []
  const audios: number[] = []
  selectedSlides.value.forEach(slide => {
    const slideNo = slides.value.indexOf(slide) + 1
    for (const el of slide.elements || []) {
      if (el.type === 'video') videos.push(slideNo)
      else if (el.type === 'audio') audios.push(slideNo)
    }
  })
  return { videos, audios }
})

const skippedMediaText = computed(() => {
  const parts: string[] = []
  if (skippedMedia.value.videos.length) parts.push(`${skippedMedia.value.videos.length} video (slide ${skippedMedia.value.videos.join(', ')})`)
  if (skippedMedia.value.audios.length) parts.push(`${skippedMedia.value.audios.length} âm thanh (slide ${skippedMedia.value.audios.join(', ')})`)
  return parts.join(' và ')
})

const renderSlides = computed(() => {
  if (exportMode.value === 'standard') return []
  return selectedSlides.value
})

const execExport = async () => {
  if (exportMode.value === 'standard') {
    const ok = await exportPPTX(selectedSlides.value, masterOverwrite.value, ignoreMedia.value, fileName.value)
    if (ok) setTimeout(() => emit('close'), 1500)
  }
  else {
    const slideRefs = imageThumbnailsRef.value!.querySelectorAll('.export-thumbnail')
    const ok = await exportImagePPTX(slideRefs, fileName.value)
    if (ok) setTimeout(() => emit('close'), 1500)
  }
}
</script>

<style lang="scss" scoped>
.export-pptx-dialog {
  height: 100%;
  display: flex;
  justify-content: center;
  align-items: center;
  flex-direction: column;
  position: relative;
  overflow: hidden;
}
.thumbnails-view {
  @include absolute-0();

  &::after {
    content: '';
    background-color: #fff;
    @include absolute-0();
  }
}
.configs {
  width: 500px;
  height: calc(100% - 80px);
  display: flex;
  flex-direction: column;
  justify-content: center;
  z-index: 1;

  .row {
    display: flex;
    justify-content: center;
    align-items: center;
    margin-bottom: 25px;
  }

  .title {
    width: 150px;
    flex-shrink: 0;
    position: relative;

    &::after {
      content: attr(data-range);
      position: absolute;
      top: 20px;
      left: 0;
    }
  }
  .config-item {
    flex: 1;
  }

  .tip {
    font-size: 12px;
    color: #aaa;
    line-height: 1.8;
    margin-top: 10px;
  }
}
.btns {
  width: 420px;
  height: 80px;
  display: flex;
  justify-content: center;
  align-items: center;
  z-index: 1;

  .export {
    flex: 1;
  }
  .close {
    width: 100px;
    margin-left: 10px;
  }
}
</style>