<template>
  <div class="pptist-editor">
    <EditorHeader class="layout-header" />
    <DeckTabs class="layout-tabs" />
    <div class="layout-content">
      <Thumbnails
        class="layout-content-left"
        :style="{ width: leftPanelWidth + 'px' }"
        :panel-width="leftPanelWidth"
        @update:panel-width="value => leftPanelWidth = value"
      />
      <div class="layout-content-center" :style="{ width: `calc(100% - ${leftPanelWidth}px - 260px)` }">
        <CanvasTool class="center-top" />
        <div class="master-banner" v-if="isEditingMaster">
          <span class="master-banner-text">{{ editingTargetText }}</span>
          <Button size="small" @click="insertMasterField('page')">＋ Số trang</Button>
          <Button size="small" @click="insertMasterField('date')">＋ Ngày tháng</Button>
          <span class="master-banner-spacer"></span>
          <Button size="small" type="primary" @click="saveMasterToLibrary">Save</Button>
          <Button size="small" @click="closeMasterEdit">Đóng Master</Button>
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
  <ImageLibPanel v-show="showImageLibPanel" />
  <IconLibPanel v-if="showIconLibPanel" />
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
    @closed="closeAIPPTDialog()"
    @update:visible="(visible) => { if (!visible) closeAIPPTDialog() }"
  >
    <!-- Không ẩn dialog khi đang chạy (bỏ wrapStyle opacity 0): để dialog
         luôn hiện trong lúc tạo để nút đóng bấm được; đóng giữa chừng vẫn
         an toàn vì tiến trình chạy nền và tự đóng khi xong. -->
    <AIPPTDialog />
  </Modal>
</template>

<script lang="ts" setup>
import { computed, ref } from 'vue'
import { storeToRefs } from 'pinia'
import { nanoid } from 'nanoid'
import { useMainStore, useSlidesStore } from '@/store'
import { MASTER_DATE_TOKEN, MASTER_PAGE_TOKEN } from '@/utils/master'
import { syncMasterToLibrary } from '@/utils/globalMasters'
import message from '@/utils/message'
import type { PPTTextElement } from '@/types/slides'
import useGlobalHotkey from '@/hooks/useGlobalHotkey'
import usePasteEvent from '@/hooks/usePasteEvent'
import useHistorySnapshot from '@/hooks/useHistorySnapshot'

import EditorHeader from './EditorHeader/index.vue'
import DeckTabs from './DeckTabs.vue'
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
import IconLibPanel from './IconLibPanel.vue'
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
  showIconLibPanel,
  showAIPPTDialog,
  isEditingMaster,
} = storeToRefs(mainStore)
const { viewportSize, viewportRatio, theme, editingMaster, editingLayout } = storeToRefs(slidesStore)
const { addHistorySnapshot } = useHistorySnapshot()

const closeExportDialog = () => mainStore.setDialogForExport('')
const closeAIPPTDialog = () => mainStore.setAIPPTDialogState(false)

// Thoát chế độ sửa master: xóa lựa chọn rồi tắt cờ
const closeMasterEdit = () => {
  mainStore.setActiveElementIdList([])
  mainStore.setMasterEditState(false)
}

// Lưu master đang sửa vào "Thư viện chung": chỉ khi bấm Save thì master
// mới xuất hiện/cập nhật trong thư viện; đóng mà chưa Save thì không ghi
// gì. Đang sửa layout con thì lưu master cha của nó (kèm toàn bộ layout
// con); đang sửa master cha thì lưu chính nó. Ghi theo id nên bấm 2 lần
// liên tiếp không sinh trùng (nội dung giống hệt thì bỏ qua).
const saveMasterToLibrary = async () => {
  const master = editingLayout.value
    ? slidesStore.masters.find(m => (m.layouts || []).some(l => l.id === editingLayout.value!.id))
    : editingMaster.value
  if (!master) return
  const saved = await syncMasterToLibrary(master, slidesStore.title)
  if (saved) message.success('Đã lưu vào Thư viện chung')
  else message.success('Không có gì mới để lưu')
}

// Banner chế độ sửa master: ghi rõ đang sửa master cha hay layout con
// (danh sách cây master nằm ở cột trái trong Thumbnails/index.vue)
const editingTargetText = computed(() => {
  if (editingLayout.value) return `Đang sửa Layout: ${editingLayout.value.name}`
  return `Đang sửa Master: ${editingMaster.value?.name || 'Slide Master'}`
})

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

const remarkHeight = ref(120)

// Rộng panel slide trái (mặc định 160px, kéo mép phải đổi 140–320px).
const leftPanelWidth = ref(160)

useGlobalHotkey()
usePasteEvent()
</script>

<style lang="scss" scoped>
.pptist-editor {
  height: 100%;
}
.layout-header {
  height: 48px;
}
.layout-tabs {
  height: 36px;
}
.layout-content {
  height: calc(100% - 48px - 36px);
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
  background-color: $primarySoft;
  border-bottom: 1px solid $primarySoftBorder;
  font-size: 13px;
  color: #1E40AF;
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
</style>
