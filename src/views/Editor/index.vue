<template>
  <div class="pptist-editor">
    <EditorHeader class="layout-header" />
    <div class="layout-content">
      <div class="layout-content-left master-list" v-if="isEditingMaster">
        <div class="master-list-head">Slide Master</div>
        <div class="master-list-body">
          <div
            class="master-item"
            :class="{ active: master.id === editingMasterId }"
            v-for="master in masters"
            :key="master.id"
            @click="switchMaster(master.id)"
            v-contextmenu="() => masterContextmenus(master)"
          >
            <input
              :id="`master-name-input-${master.id}`"
              type="text"
              :value="master.name"
              v-if="editingMasterNameId === master.id"
              @blur="$event => saveMasterName($event, master)"
              @keydown.enter.stop="$event => saveMasterName($event, master)"
              @keydown.esc.stop="cancelMasterName()"
              @click.stop
            >
            <span class="master-item-name" v-else @dblclick="startRenameMaster(master)">{{ master.name }}</span>
            <span class="master-item-badge" v-if="master.id === defaultMasterId">Mặc định</span>
          </div>
        </div>
        <div class="master-list-add" @click="createMaster"><i-icon-park-outline:plus class="icon" /> Master mới</div>
      </div>
      <Thumbnails class="layout-content-left" v-else />
      <div class="layout-content-center">
        <CanvasTool class="center-top" />
        <div class="master-banner" v-if="isEditingMaster">
          <span class="master-banner-text">Đang sửa Slide Master: {{ editingMasterName }}</span>
          <Button size="small" @click="insertMasterField('page')">＋ Số trang</Button>
          <Button size="small" @click="insertMasterField('date')">＋ Ngày tháng</Button>
          <span class="master-banner-spacer"></span>
          <Button size="small" type="primary" @click="closeMasterEdit">Đóng Master</Button>
        </div>
        <Canvas class="center-body" :style="{ height: `calc(100% - ${remarkHeight + 40 + (isEditingMaster ? 40 : 0)}px)` }" />
        <Remark
          class="center-bottom" 
          v-model:height="remarkHeight" 
          :style="{ height: `${remarkHeight}px` }"
        />
      </div>
      <Toolbar class="layout-content-right" />
    </div>
  </div>

  <SelectPanel v-if="showSelectPanel" />
  <SearchPanel v-if="showSearchPanel" />
  <NotesPanel v-if="showNotesPanel" />
  <MarkupPanel v-if="showMarkupPanel" />
  <SymbolPanel v-if="showSymbolPanel" />
  <ImageLibPanel v-if="showImageLibPanel" />
  <ChartDataEditorDialog />
  <LatexEditorDialog />

  <Modal
    :visible="!!dialogForExport" 
    :width="680"
    @closed="closeExportDialog()"
  >
    <ExportDialog />
  </Modal>

  <Modal
    :visible="!!showAIPPTDialog" 
    :width="720"
    :closeOnClickMask="false"
    :closeOnEsc="false"
    closeButton
    :wrapStyle="{ opacity: showAIPPTDialog === 'running' ? 0 : 1 }"
    @closed="closeAIPPTDialog()"
    @update:visible="(visible) => { if (!visible) closeAIPPTDialog() }"
  >
    <AIPPTDialog />
  </Modal>
</template>

<script lang="ts" setup>
import { computed, nextTick, ref } from 'vue'
import { storeToRefs } from 'pinia'
import { nanoid } from 'nanoid'
import { useMainStore, useSlidesStore } from '@/store'
import { MASTER_DATE_TOKEN, MASTER_PAGE_TOKEN } from '@/utils/master'
import type { PPTTextElement } from '@/types/slides'
import type { ContextmenuItem } from '@/components/Contextmenu/types'
import message from '@/utils/message'
import useGlobalHotkey from '@/hooks/useGlobalHotkey'
import usePasteEvent from '@/hooks/usePasteEvent'
import useHistorySnapshot from '@/hooks/useHistorySnapshot'

import EditorHeader from './EditorHeader/index.vue'
import Canvas from './Canvas/index.vue'
import CanvasTool from './CanvasTool/index.vue'
import Thumbnails from './Thumbnails/index.vue'
import Toolbar from './Toolbar/index.vue'
import Remark from './Remark/index.vue'
import ChartDataEditorDialog from './ChartDataEditorDialog.vue'
import LatexEditorDialog from './LatexEditorDialog.vue'
import ExportDialog from './ExportDialog/index.vue'
import SelectPanel from './SelectPanel.vue'
import SearchPanel from './SearchPanel.vue'
import NotesPanel from './NotesPanel.vue'
import SymbolPanel from './SymbolPanel.vue'
import MarkupPanel from './MarkupPanel.vue'
import ImageLibPanel from './ImageLibPanel.vue'
import AIPPTDialog from './AIPPTDialog.vue'
import Modal from '@/components/Modal.vue'
import Button from '@/components/Button.vue'

const mainStore = useMainStore()
const slidesStore = useSlidesStore()
const {
  dialogForExport,
  showSelectPanel,
  showSearchPanel,
  showNotesPanel,
  showSymbolPanel,
  showMarkupPanel,
  showImageLibPanel,
  showAIPPTDialog,
  isEditingMaster,
} = storeToRefs(mainStore)
const { viewportSize, viewportRatio, theme, masters, defaultMasterId, editingMasterId } = storeToRefs(slidesStore)
const { addHistorySnapshot } = useHistorySnapshot()

const closeExportDialog = () => mainStore.setDialogForExport('')
const closeAIPPTDialog = () => mainStore.setAIPPTDialogState(false)

// Thoát chế độ sửa master: xóa lựa chọn rồi tắt cờ
const closeMasterEdit = () => {
  mainStore.setActiveElementIdList([])
  mainStore.setMasterEditState(false)
}

// ---- Danh sách Slide Master (cột trái khi ở chế độ master) ----
type MasterItem = { id: string, name: string }

const editingMaster = computed(() => (masters.value || []).find(master => master.id === editingMasterId.value))
const editingMasterName = computed(() => editingMaster.value?.name || 'Slide Master')

// Chuyển sang sửa master khác: xóa lựa chọn phần tử của master cũ rồi đổi master đang sửa
const switchMaster = (id: string) => {
  if (id === editingMasterId.value) return
  mainStore.setActiveElementIdList([])
  slidesStore.setEditingMaster(id)
}

// Tạo master trống rồi chuyển sang sửa nó ngay
const createMaster = () => {
  const beforeIds = new Set((masters.value || []).map(master => master.id))
  slidesStore.addMaster()
  const created = (masters.value || []).find(master => !beforeIds.has(master.id))
  if (created) switchMaster(created.id)
  addHistorySnapshot()
}

const duplicateMasterItem = (master: MasterItem) => {
  const beforeIds = new Set((masters.value || []).map(item => item.id))
  slidesStore.duplicateMaster(master.id)
  const created = (masters.value || []).find(item => !beforeIds.has(item.id))
  if (created) switchMaster(created.id)
  addHistorySnapshot()
}

const deleteMasterItem = (master: MasterItem) => {
  // deleteMaster trả về false khi từ chối xóa master cuối cùng (void nếu xóa thành công)
  const result: unknown = slidesStore.deleteMaster(master.id)
  // Store từ chối xóa master cuối cùng thì báo cho người dùng
  if (result === false) {
    message.error('Không thể xóa master cuối cùng')
    return
  }
  // Nếu master đang sửa bị xóa thì store chuyển sang master còn lại;
  // phòng khi store chưa chuyển, tự đưa về master mặc định
  if (!(masters.value || []).some(item => item.id === editingMasterId.value)) {
    mainStore.setActiveElementIdList([])
    slidesStore.setEditingMaster(defaultMasterId.value)
  }
  addHistorySnapshot()
}

// Đổi tên master: bấm đúp vào tên để nhập trực tiếp (giống pattern đổi tên mục ở cột thumbnail)
const editingMasterNameId = ref('')

const startRenameMaster = (master: MasterItem) => {
  mainStore.setDisableHotkeysState(true)
  editingMasterNameId.value = master.id

  nextTick(() => {
    const inputRef = document.querySelector(`#master-name-input-${master.id}`) as HTMLInputElement
    inputRef?.focus()
    inputRef?.select()
  })
}

const saveMasterName = (e: FocusEvent | KeyboardEvent, master: MasterItem) => {
  const name = (e.target as HTMLInputElement).value.trim()
  if (name && name !== master.name) {
    slidesStore.renameMaster(master.id, name)
    addHistorySnapshot()
  }
  editingMasterNameId.value = ''
  mainStore.setDisableHotkeysState(false)
}

const cancelMasterName = () => {
  editingMasterNameId.value = ''
  mainStore.setDisableHotkeysState(false)
}

// Menu chuột phải trên 1 master (dùng đúng directive v-contextmenu như menu thumbnail slide)
const masterContextmenus = (master: MasterItem): ContextmenuItem[] => {
  const isDefault = master.id === defaultMasterId.value
  return [
    {
      text: 'Đặt làm mặc định',
      subText: isDefault ? '√' : '',
      disable: isDefault,
      handler: () => {
        slidesStore.setDefaultMaster(master.id)
        addHistorySnapshot()
      },
    },
    {
      text: 'Nhân bản',
      handler: () => duplicateMasterItem(master),
    },
    {
      text: 'Đổi tên',
      handler: () => startRenameMaster(master),
    },
    { divider: true },
    {
      text: 'Xóa',
      handler: () => deleteMasterItem(master),
    },
  ]
}

// Chèn một ô chữ chứa token số trang / ngày tháng vào master, rồi chọn luôn để kéo/thả
const insertMasterField = (kind: 'page' | 'date') => {
  const isPage = kind === 'page'
  const token = isPage ? MASTER_PAGE_TOKEN : MASTER_DATE_TOKEN
  const slideHeight = viewportSize.value * viewportRatio.value
  const element: PPTTextElement = {
    type: 'text',
    id: nanoid(10),
    left: isPage ? (viewportSize.value - 200) / 2 : viewportSize.value - 260,
    top: slideHeight - 50,
    width: 200,
    height: 40,
    rotate: 0,
    defaultFontName: theme.value.fontName,
    defaultColor: theme.value.fontColor,
    content: `<p style="text-align: ${isPage ? 'center' : 'right'};"><span style="font-size: 18px;">${token}</span></p>`,
    lineHeight: 1.2,
    textType: 'content',
  }
  slidesStore.addElement(element)
  mainStore.setActiveElementIdList([element.id])
  addHistorySnapshot()
}

const remarkHeight = ref(40)

useGlobalHotkey()
usePasteEvent()
</script>

<style lang="scss" scoped>
.pptist-editor {
  height: 100%;
}
.layout-header {
  height: 40px;
}
.layout-content {
  height: calc(100% - 40px);
  display: flex;
}
.layout-content-left {
  width: 160px;
  height: 100%;
  flex-shrink: 0;
}
.layout-content-center {
  width: calc(100% - 160px - 260px);

  .center-top {
    height: 40px;
  }
}
.master-banner {
  height: 40px;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 12px;
  background-color: #fff8e6;
  border-bottom: 1px solid #f0d9a0;
  font-size: 13px;
  color: #8a6d1b;
  user-select: none;

  .master-banner-text {
    font-weight: 700;
    margin-right: 4px;
  }
  .master-banner-spacer {
    flex: 1;
  }
}
.layout-content-right {
  width: 260px;
  height: 100%;
}
.master-list {
  border-right: solid 1px $borderColor;
  background-color: #fff;
  display: flex;
  flex-direction: column;
  user-select: none;
}
.master-list-head {
  height: 40px;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  padding: 0 12px;
  font-size: 13px;
  font-weight: 700;
  border-bottom: 1px solid $borderColor;
}
.master-list-body {
  flex: 1;
  overflow: auto;
  padding: 6px 8px;
}
.master-item {
  display: flex;
  align-items: center;
  gap: 6px;
  min-height: 34px;
  padding: 6px 8px;
  font-size: 13px;
  border-radius: $borderRadius;
  cursor: pointer;

  &:hover {
    background-color: $lightGray;
  }
  &.active {
    background-color: rgba($color: $themeColor, $alpha: .1);
    color: $themeColor;
    font-weight: 700;
  }
  .master-item-name {
    flex: 1;
    @include ellipsis-oneline();
  }
  input {
    flex: 1;
    min-width: 0;
    border: 0;
    outline: 0;
    padding: 0;
    font-size: 13px;
    background: transparent;
  }
  .master-item-badge {
    flex-shrink: 0;
    font-size: 11px;
    font-weight: 400;
    padding: 1px 6px;
    border-radius: 10px;
    background-color: $themeColor;
    color: #fff;
  }
}
.master-list-add {
  height: 40px;
  flex-shrink: 0;
  display: flex;
  justify-content: center;
  align-items: center;
  font-size: 12px;
  border-top: 1px solid $borderColor;
  cursor: pointer;

  &:hover {
    background-color: $lightGray;
  }
  .icon {
    margin-right: 3px;
    font-size: 12px;
  }
}
</style>
