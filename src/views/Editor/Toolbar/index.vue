<template>
  <div class="toolbar">
    <Tabs 
      :tabs="currentTabs" 
      :value="toolbarState" 
      card 
      @update:value="key => setToolbarState(key as ToolbarStates)"
    />
    <div class="content">
      <div class="moved-panel-header" v-if="movedPanel">
        <i-icon-park-outline:slide-two class="icon" v-if="movedPanel.icon === 'slide'" />
        <i-icon-park-outline:effects class="icon" v-else />
        <span>{{ movedPanel.label }}</span>
      </div>
      <component :is="currentPanelComponent"></component>
    </div>
  </div>
</template>

<script lang="ts" setup>
import { computed, watch } from 'vue'
import { storeToRefs } from 'pinia'
import { useMainStore } from '@/store'
import { ToolbarStates } from '@/types/toolbar'

import ElementStylePanel from './ElementStylePanel/index.vue'
import ElementPositionPanel from './ElementPositionPanel.vue'
import ElementAnimationPanel from './ElementAnimationPanel.vue'
import SlideDesignPanel from './SlideDesignPanel/index.vue'
import SlideAnimationPanel from './SlideAnimationPanel.vue'
import MultiPositionPanel from './MultiPositionPanel.vue'
import MultiStylePanel from './MultiStylePanel.vue'
import Tabs from '@/components/Tabs.vue'

const mainStore = useMainStore()
const { activeElementIdList, activeElementList, activeGroupElementId, toolbarState } = storeToRefs(mainStore)

const elementTabs = [
  { label: 'Kiểu', key: ToolbarStates.EL_STYLE },
  { label: 'Vị trí', key: ToolbarStates.EL_POSITION },
  { label: 'Hiệu ứng', key: ToolbarStates.EL_ANIMATION },
]
// Chỉ giữ tab Thiết kế ở panel phải; Chuyển slide và Hiệu ứng ít dùng
// đã chuyển lên header trên cùng thành icon (xem EditorHeader).
const slideTabs = [
  { label: 'Thiết kế', key: ToolbarStates.SLIDE_DESIGN },
]
const multiSelectTabs = [
  { label: 'Kiểu (chọn nhiều)', key: ToolbarStates.MULTI_STYLE },
  { label: 'Vị trí (chọn nhiều)', key: ToolbarStates.MULTI_POSITION },
]

const setToolbarState = (value: ToolbarStates) => {
  mainStore.setToolbarState(value)
}

const currentTabs = computed(() => {
  if (!activeElementIdList.value.length) return slideTabs
  else if (activeElementIdList.value.length > 1) {
    if (!activeGroupElementId.value) return multiSelectTabs

    const activeGroupElement = activeElementList.value.find(item => item.id === activeGroupElementId.value)
    if (activeGroupElement) return elementTabs
    return multiSelectTabs
  }
  return elementTabs
})

watch(currentTabs, () => {
  const currentTabsValue: ToolbarStates[] = currentTabs.value.map(tab => tab.key)
  // Cho phép 2 panel đã chuyển lên header vẫn mở khi không còn trong danh sách tab.
  const allowed: ToolbarStates[] = [...currentTabsValue, ToolbarStates.SLIDE_ANIMATION, ToolbarStates.EL_ANIMATION]
  if (!allowed.includes(toolbarState.value)) {
    mainStore.setToolbarState(currentTabsValue[0])
  }
})

// Tiêu đề gọn cho 2 panel đã chuyển lên header (khi không chọn phần tử):
// chỉ icon + text ngắn, để người dùng biết panel nào đang mở.
const movedPanel = computed(() => {
  if (activeElementIdList.value.length) return null
  if (toolbarState.value === ToolbarStates.SLIDE_ANIMATION) return { label: 'Chuyển slide', icon: 'slide' }
  if (toolbarState.value === ToolbarStates.EL_ANIMATION) return { label: 'Hiệu ứng', icon: 'effects' }
  return null
})

const currentPanelComponent = computed(() => {
  const panelMap = {
    [ToolbarStates.EL_STYLE]: ElementStylePanel,
    [ToolbarStates.EL_POSITION]: ElementPositionPanel,
    [ToolbarStates.EL_ANIMATION]: ElementAnimationPanel,
    [ToolbarStates.SLIDE_DESIGN]: SlideDesignPanel,
    [ToolbarStates.SLIDE_ANIMATION]: SlideAnimationPanel,
    [ToolbarStates.MULTI_STYLE]: MultiStylePanel,
    [ToolbarStates.MULTI_POSITION]: MultiPositionPanel,
  }
  return panelMap[toolbarState.value] || null
})
</script>

<style lang="scss" scoped>
.toolbar {
  border-left: solid 1px $borderColor;
  background-color: #fff;
  display: flex;
  flex-direction: column;
}
.content {
  padding: 16px;
  font-size: 13px;

  @include overflow-overlay();
}
// Tiêu đề gọn cho panel mở từ icon header: icon + text ngắn, canh trái.
.moved-panel-header {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
  font-weight: 700;
  font-size: 13px;
  text-align: left;

  .icon {
    font-size: 18px;
    color: $themeColor;
    flex-shrink: 0;
  }
}
</style>