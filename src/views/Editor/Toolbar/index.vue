<template>
  <div class="toolbar">
    <Tabs 
      :tabs="currentTabs" 
      :value="toolbarState" 
      card 
      @update:value="key => setToolbarState(key as ToolbarStates)"
    />
    <div class="content">
      <div class="no-element-tip" v-if="needsElement && !activeElementIdList.length">Chọn phần tử</div>
      <component v-else :is="currentPanelComponent"></component>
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
import SlideLayoutPanel from './SlideLayoutPanel.vue'
import MultiPositionPanel from './MultiPositionPanel.vue'
import MultiStylePanel from './MultiStylePanel.vue'
import Tabs from '@/components/Tabs.vue'

const mainStore = useMainStore()
const { activeElementIdList, activeGroupElementId, toolbarState } = storeToRefs(mainStore)
const { setToolbarState } = mainStore

// Navi bên phải chỉ có 4 tab chung 1 hàng: Thiết kế, Kiểu, Vị trí, Layout.
// Tab Layout chỉ xuất hiện 1 lần (không trùng). Chuyển slide + Hiệu ứng chỉ
// mở bằng icon trên thanh trên. Kiểu / Vị trí cần chọn phần tử trước.
const allTabs = [
  { label: 'Thiết kế', key: ToolbarStates.SLIDE_DESIGN },
  { label: 'Kiểu', key: ToolbarStates.EL_STYLE },
  { label: 'Vị trí', key: ToolbarStates.EL_POSITION },
  { label: 'Layout', key: ToolbarStates.LAYOUT },
]

const currentTabs = computed(() => allTabs)

// Kiểu / Vị trí cần có phần tử đang chọn, chưa chọn thì hiện gợi ý thay vì panel.
const needsElement = computed(() => {
  return toolbarState.value === ToolbarStates.EL_STYLE
    || toolbarState.value === ToolbarStates.EL_POSITION
})

// Chọn hộp chữ/hình khi panel đang ở tab cấp slide (Thiết kế/Layout) thì tự
// chuyển sang tab Kiểu để đổi font/màu ngay — trước đây panel cứ ở yên tab
// Thiết kế, user phải tự bấm sang Kiểu. Đang ở tab Kiểu/Vị trí thì giữ
// nguyên, không giành lại tab user đang dùng.
watch(activeElementIdList, (newList, oldList) => {
  if (newList.length && !oldList.length
    && (toolbarState.value === ToolbarStates.SLIDE_DESIGN || toolbarState.value === ToolbarStates.LAYOUT)) {
    setToolbarState(ToolbarStates.EL_STYLE)
  }
})

const currentPanelComponent = computed(() => {
  // Chọn nhiều phần tử (không phải nhóm) thì Kiểu / Vị trí dùng panel chọn nhiều.
  const isMulti = activeElementIdList.value.length > 1 && !activeGroupElementId.value
  if (toolbarState.value === ToolbarStates.EL_STYLE) return isMulti ? MultiStylePanel : ElementStylePanel
  if (toolbarState.value === ToolbarStates.EL_POSITION) return isMulti ? MultiPositionPanel : ElementPositionPanel
  const panelMap: Partial<Record<ToolbarStates, unknown>> = {
    [ToolbarStates.EL_ANIMATION]: ElementAnimationPanel,
    [ToolbarStates.SLIDE_DESIGN]: SlideDesignPanel,
    [ToolbarStates.SLIDE_ANIMATION]: SlideAnimationPanel,
    [ToolbarStates.LAYOUT]: SlideLayoutPanel,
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
.no-element-tip {
  padding: 16px 0;
  text-align: center;
  font-size: 12px;
  color: $textColorSecondary;
}
</style>