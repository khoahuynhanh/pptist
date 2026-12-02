<template>
  <div class="layout-suggest-dialog">
    <div class="header">
      <span class="title">Gợi ý bố cục</span>
      <span class="subtitle">Chọn một bố cục để áp dụng cho slide hiện tại</span>
    </div>

    <div class="empty" v-if="!suggestions.length">
      Slide hiện tại chưa có chữ hoặc ảnh để sắp xếp bố cục.
    </div>

    <div class="suggestion-list" v-else>
      <div
        class="suggestion"
        :class="{ selected: selectedId === item.id }"
        v-for="item in suggestions"
        :key="item.id"
        @click="selectedId = item.id"
      >
        <div class="preview" :style="{ aspectRatio: `${slideWidth} / ${slideHeight}` }">
          <div
            class="preview-block"
            :class="placement.kind"
            v-for="placement in item.placements"
            :key="placement.elementId"
            :style="{
              left: (placement.left / slideWidth * 100) + '%',
              top: (placement.top / slideHeight * 100) + '%',
              width: (placement.width / slideWidth * 100) + '%',
              height: (placement.height / slideHeight * 100) + '%',
            }"
          />
        </div>
        <div class="info">
          <div class="name">{{ item.name }}</div>
          <div class="description">{{ item.description }}</div>
        </div>
      </div>
    </div>

    <div class="footer">
      <span class="note">Chỉ đổi vị trí và kích thước, không đổi nội dung.</span>
      <div class="btns">
        <Button class="btn" @click="close()">Đóng</Button>
        <Button class="btn" type="primary" :disabled="!selectedId" @click="applySelected()">Áp dụng</Button>
      </div>
    </div>
  </div>
</template>

<script lang="ts" setup>
import { computed, ref } from 'vue'
import { storeToRefs } from 'pinia'
import { useSlidesStore } from '@/store'
import { suggestLayouts, type LayoutSuggestion } from '@/utils/layoutSuggest'
import useHistorySnapshot from '@/hooks/useHistorySnapshot'
import Button from '@/components/Button.vue'
import message from '@/utils/message'

const emit = defineEmits<{
  (event: 'close'): void
}>()

const slidesStore = useSlidesStore()
const { currentSlide, viewportRatio, viewportSize } = storeToRefs(slidesStore)
const { addHistorySnapshot } = useHistorySnapshot()

const selectedId = ref<string | null>(null)

const slideWidth = computed(() => viewportSize.value)
const slideHeight = computed(() => Math.round(viewportSize.value * viewportRatio.value))

const suggestions = computed<LayoutSuggestion[]>(() => {
  if (!currentSlide.value) return []
  return suggestLayouts(currentSlide.value, { width: slideWidth.value, height: slideHeight.value })
})

const close = () => {
  emit('close')
}

const applySelected = () => {
  const suggestion = suggestions.value.find(item => item.id === selectedId.value)
  if (!suggestion) return

  // Ghi vị trí mới qua action của store, từng phần tử một,
  // rồi lưu một snapshot để Ctrl+Z hoàn tác được
  for (const placement of suggestion.placements) {
    slidesStore.updateElement({
      id: placement.elementId,
      props: {
        left: placement.left,
        top: placement.top,
        width: placement.width,
        height: placement.height,
      },
    })
  }
  addHistorySnapshot()
  message.success(`Đã áp dụng bố cục: ${suggestion.name}`)
  close()
}
</script>

<style lang="scss" scoped>
.layout-suggest-dialog {
  margin: -20px;
  padding: 30px;
}
.header {
  margin-bottom: 12px;

  .title {
    font-weight: 700;
    font-size: 20px;
    margin-right: 8px;
    vertical-align: text-bottom;
    line-height: 1.1;
  }
  .subtitle {
    color: #888;
    font-size: 12px;
  }
}
.empty {
  margin: 24px 0;
  font-size: 13px;
  color: #888;
  text-align: center;
}
.suggestion-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin-top: 16px;
}
.suggestion {
  display: flex;
  gap: 12px;
  align-items: center;
  padding: 10px;
  border: 1px solid $borderColor;
  border-radius: $borderRadius;
  cursor: pointer;

  &:hover {
    border-color: $themeColor;
  }
  &.selected {
    border-color: $themeColor;
    background-color: rgba($color: $themeColor, $alpha: .05);
  }
}
.preview {
  width: 150px;
  flex-shrink: 0;
  position: relative;
  background-color: #f7f7f7;
  border: 1px solid $borderColor;
  border-radius: 2px;
  overflow: hidden;
}
.preview-block {
  position: absolute;
  border-radius: 1px;

  &.title {
    background-color: #5b9bd5;
  }
  &.text {
    background-color: #c9c9c9;
  }
  &.image {
    background-color: #8fb8dd;
    border: 1px solid #5b9bd5;
  }
}
.info {
  .name {
    font-weight: 700;
    font-size: 14px;
    margin-bottom: 4px;
  }
  .description {
    font-size: 12px;
    color: #888;
    line-height: 1.5;
  }
}
.footer {
  margin-top: 16px;
  display: flex;
  justify-content: space-between;
  align-items: center;

  .note {
    font-size: 12px;
    color: #888;
  }
  .btns {
    display: flex;
    align-items: center;

    .btn {
      width: 100px;
      margin-left: 8px;
    }
  }
}
</style>
