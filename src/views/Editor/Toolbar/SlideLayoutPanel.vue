<template>
  <div class="slide-layout-panel">
    <Draggable
      class="layer-list"
      v-if="layerList.length"
      :modelValue="layerList"
      :animation="200"
      :scroll="true"
      itemKey="id"
      @end="handleDragEnd"
    >
      <template #item="{ element }">
        <div
          class="layer-item"
          :class="{ 'active': handleElementId === element.id }"
          @click="selectElement(element.id)"
        >
          <span class="layer-icon">
            <i-icon-park-outline:font-size v-if="element.type === 'text'" />
            <i-icon-park-outline:picture v-else-if="element.type === 'image'" />
            <i-icon-park-outline:graphic-design v-else-if="element.type === 'shape'" />
            <i-icon-park-outline:connection v-else-if="element.type === 'line'" />
            <i-icon-park-outline:chart-proportion v-else-if="element.type === 'chart'" />
            <i-icon-park-outline:insert-table v-else-if="element.type === 'table'" />
            <i-icon-park-outline:video-two v-else-if="element.type === 'video'" />
            <i-icon-park-outline:volume-notice v-else-if="element.type === 'audio'" />
            <i-icon-park-outline:formula v-else-if="element.type === 'latex'" />
            <i-icon-park-outline:graphic-design v-else />
          </span>
          <span class="layer-label">{{ getLabel(element) }}</span>
          <span class="layer-actions">
            <i-icon-park-outline:up
              class="layer-btn"
              :class="{ 'disabled': isTop(element) }"
              v-tooltip="'Lên một lớp'"
              @click.stop="moveLayer(element, ElementOrderCommands.UP)"
            />
            <i-icon-park-outline:down
              class="layer-btn"
              :class="{ 'disabled': isBottom(element) }"
              v-tooltip="'Xuống một lớp'"
              @click.stop="moveLayer(element, ElementOrderCommands.DOWN)"
            />
          </span>
        </div>
      </template>
    </Draggable>
    <div class="empty" v-else>Chưa có phần tử</div>
  </div>
</template>

<script lang="ts" setup>
import { computed } from 'vue'
import { storeToRefs } from 'pinia'
import { useMainStore, useSlidesStore } from '@/store'
import type { PPTElement } from '@/types/slides'
import { ELEMENT_TYPE_ZH } from '@/configs/element'
import { ElementOrderCommands } from '@/types/edit'
import useOrderElement from '@/hooks/useOrderElement'
import useSelectElement from '@/hooks/useSelectElement'
import useHistorySnapshot from '@/hooks/useHistorySnapshot'
import Draggable from '@/components/Draggable.vue'

const slidesStore = useSlidesStore()
const { currentSlide } = storeToRefs(slidesStore)
const { handleElementId } = storeToRefs(useMainStore())

const { orderElement } = useOrderElement()
const { selectElement } = useSelectElement()
const { addHistorySnapshot } = useHistorySnapshot()

// Danh sách lớp: đảo ngược thứ tự elements, đối tượng nằm trên cùng
// (cuối mảng elements) đứng đầu danh sách, như Layers trong Photoshop.
const layerList = computed(() => [...currentSlide.value.elements].reverse())

const getLabel = (element: PPTElement) => {
  if (element.type === 'text') {
    const text = element.content.replace(/<[^>]*>/g, '').trim()
    return text ? text.slice(0, 14) : ELEMENT_TYPE_ZH.text
  }
  return ELEMENT_TYPE_ZH[element.type] || element.type
}

const isTop = (element: PPTElement) => {
  const elements = currentSlide.value.elements
  return elements[elements.length - 1]?.id === element.id
}
const isBottom = (element: PPTElement) => {
  return currentSlide.value.elements[0]?.id === element.id
}

const moveLayer = (element: PPTElement, command: ElementOrderCommands) => {
  orderElement(element, command)
}

// Kéo thả bằng chuột trái: nhấn giữ dòng rồi di chuyển để đổi thứ tự lớp.
// Danh sách hiển thị đảo ngược nên đổi thứ tự xong phải đảo lại trước khi lưu.
// Phần tử trong nhóm được kéo cả nhóm để không tách nhóm.
const handleDragEnd = (eventData: { newIndex: number, oldIndex: number }) => {
  const { newIndex, oldIndex } = eventData
  if (newIndex === undefined || oldIndex === undefined || newIndex === oldIndex) return

  const list: PPTElement[] = JSON.parse(JSON.stringify(layerList.value))
  const moved = list[oldIndex]
  if (!moved) return

  let block: PPTElement[] = [moved]
  let blockStart = oldIndex
  if (moved.groupId) {
    const indices = list.map((item, index) => item.groupId === moved.groupId ? index : -1).filter(index => index >= 0)
    blockStart = Math.min(...indices)
    block = list.slice(blockStart, Math.max(...indices) + 1)
  }
  list.splice(blockStart, block.length)
  const insertAt = Math.max(0, Math.min(newIndex, list.length))
  list.splice(insertAt, 0, ...block)

  slidesStore.updateSlide({ elements: [...list].reverse() })
  addHistorySnapshot()
}
</script>

<style lang="scss" scoped>
.slide-layout-panel {
  user-select: none;
  text-align: left;
}
.layer-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.layer-item {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 32px;
  padding: 4px 8px;
  border: 1px solid $borderColor;
  border-radius: $borderRadius;
  background-color: #fff;
  box-sizing: border-box;
  cursor: grab;

  &:active {
    cursor: grabbing;
  }
  &:hover {
    border-color: rgba($color: $themeColor, $alpha: .5);
  }
  &.active {
    border-color: $themeColor;
    background-color: $primarySoft;
    color: $themeColor;
  }
}
.layer-icon {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  font-size: 16px;
}
.layer-label {
  flex: 1;
  min-width: 0;
  font-size: 13px;
  line-height: 1.4;

  @include ellipsis-oneline();
}
.layer-actions {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 16px;
}
.layer-btn {
  cursor: pointer;

  &.disabled {
    opacity: .3;
    cursor: default;
  }
}
.empty {
  padding: 16px 0;
  text-align: center;
  font-size: 12px;
  color: $textColorSecondary;
}
</style>
