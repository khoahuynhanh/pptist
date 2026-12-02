<template>
  <div class="editor-header">
    <div class="left">
      <Popover trigger="click" placement="bottom-start" v-model:value="mainMenuVisible">
        <template #content>
          <div class="main-menu">
            <div class="ai-menu" @click="openAIPPTDialog(); mainMenuVisible = false">
              <div class="icon"><i-custom:click /></div>
              <div class="aippt-content">
                <div class="aippt"><span>AIPPT</span></div>
                <div class="aippt-subtitle">Nhập một câu, AI tạo bài thuyết trình</div>
              </div>
            </div>
          </div>
          <Divider :margin="10" />
          <div class="import-section">
            <div class="import-label">Nhập file</div>
            <div class="import-grid">
              <FileInput class="import-block" accept="application/vnd.openxmlformats-officedocument.presentationml.presentation" @change="files => {
                importPPTXFile(files)
                mainMenuVisible = false
              }">
                <span class="icon"><i-custom:file-ppt /></span>
                <span class="label">PPTX</span>
                <span class="sub-label">(Chỉ để thử nghiệm)</span>
              </FileInput>
              <FileInput class="import-block" accept=".json" @change="files => {
                importJSON(files)
                mainMenuVisible = false
              }">
                <span class="icon"><i-custom:file-jpg /></span>
                <span class="label">JSON</span>
                <span class="sub-label">(Chỉ để thử nghiệm)</span>
              </FileInput>
              <FileInput class="import-block" accept=".pptist" @change="files => {
                importSpecificFile(files)
                mainMenuVisible = false
              }">
                <span class="icon"><i-custom:file-pptist /></span>
                <span class="label">PPTIST</span>
                <span class="sub-label">(Định dạng riêng)</span>
              </FileInput>
              <div class="import-block" @click="mainMenuVisible = false; markdownImportDialogVisible = true">
                <span class="icon"><i-custom:file-md /></span>
                <span class="label">Markdown</span>
                <span class="sub-label">(Dán văn bản)</span>
              </div>
              <FileInput class="import-block" accept="application/vnd.openxmlformats-officedocument.wordprocessingml.document,.docx" @change="files => {
                importWord(files)
                mainMenuVisible = false
              }">
                <span class="icon"><i-custom:file-word /></span>
                <span class="label">Word</span>
                <span class="sub-label">(.docx)</span>
              </FileInput>
            </div>
          </div>
          <Divider :margin="10" />
          <PopoverMenuItem class="popover-menu-item" @click="setDialogForExport('pptx')"><i-icon-park-outline:download class="icon" /> Xuất file</PopoverMenuItem>
          <PopoverMenuItem class="popover-menu-item" @click="mainMenuVisible = false; designQADialogVisible = true"><i-icon-park-outline:check-one class="icon" /> Kiểm tra lỗi</PopoverMenuItem>
          <PopoverMenuItem class="popover-menu-item" @click="convertImagesToGray(); mainMenuVisible = false"><i-icon-park-outline:picture class="icon" /> Đổi hình → khối xám</PopoverMenuItem>
          <Divider :margin="10" />
          <PopoverMenuItem class="popover-menu-item" @click="resetSlides(); mainMenuVisible = false"><i-icon-park-outline:refresh class="icon" /> Đặt lại slide</PopoverMenuItem>
          <PopoverMenuItem class="popover-menu-item" @click="openMasterEdit(); mainMenuVisible = false"><i-icon-park-outline:copy class="icon" /> Slide Master</PopoverMenuItem>
          <PopoverMenuItem class="popover-menu-item" @click="mainMenuVisible = false; newDeckConfirmVisible = true"><i-icon-park-outline:plus class="icon" /> Bài mới</PopoverMenuItem>
          <PopoverMenuItem class="popover-menu-item" @click="openMarkupPanel(); mainMenuVisible = false"><i-icon-park-outline:mark class="icon" /> Gắn nhãn loại slide</PopoverMenuItem>
          <PopoverMenuItem class="popover-menu-item" @click="mainMenuVisible = false; hotkeyDrawerVisible = true"><i-icon-park-outline:command class="icon" /> Thao tác nhanh</PopoverMenuItem>
          <PopoverMenuItem class="popover-menu-item" @click="goLink('https://github.com/pipipi-pikachu/PPTist/issues')"><i-icon-park-outline:comment class="icon" /> Góp ý</PopoverMenuItem>
          <PopoverMenuItem class="popover-menu-item" @click="goLink('https://github.com/pipipi-pikachu/PPTist/blob/master/doc/Q&A.md')"><i-icon-park-outline:helpcenter class="icon" /> Câu hỏi thường gặp</PopoverMenuItem>
          <Divider :margin="10" />
          <div class="autosave-status" v-if="savedLabel">{{ savedLabel }}</div>
          <div class="statement">Lưu ý: Trang này chỉ dùng để thử nghiệm/demo, không cung cấp dịch vụ nào</div>
        </template>
        <div class="menu-item"><i-icon-park-outline:hamburger-button class="icon" /></div>
      </Popover>

      <Modal
        :visible="markdownImportDialogVisible"
        :width="640"
        closeButton
        @update:visible="(visible) => markdownImportDialogVisible = visible"
      >
        <MarkdownImportDialog @close="markdownImportDialogVisible = false" />
      </Modal>

      <Modal
        :visible="designQADialogVisible"
        :width="640"
        closeButton
        @update:visible="(visible) => designQADialogVisible = visible"
      >
        <DesignQADialog @close="designQADialogVisible = false" />
      </Modal>

      <Modal
        :visible="newDeckConfirmVisible"
        :width="400"
        closeButton
        @update:visible="(visible) => newDeckConfirmVisible = visible"
      >
        <div class="new-deck-confirm">
          <div class="new-deck-title">Bài mới</div>
          <div class="new-deck-text">Tạo bài thuyết trình mới? Bản nháp đã tự lưu sẽ bị xóa và deck hiện tại sẽ trở về 1 slide trắng.</div>
          <div class="new-deck-actions">
            <Button @click="newDeckConfirmVisible = false">Hủy</Button>
            <Button type="primary" @click="confirmNewDeck()">Tạo bài mới</Button>
          </div>
        </div>
      </Modal>

      <div class="title">
        <Input 
          class="title-input" 
          ref="titleInputRef"
          v-model:value="titleValue" 
          @blur="handleUpdateTitle()" 
          v-if="editingTitle" 
        ></Input>
        <div 
          class="title-text"
          @click="startEditTitle()"
          :title="title"
          v-else
        >{{ title }}</div>
      </div>
    </div>

    <div class="right">
      <div class="group-menu-item">
        <div class="menu-item" v-tooltip="'Trình chiếu (F5)'" @click="enterScreening()">
          <i-icon-park-outline:ppt class="icon" />
        </div>
        <Popover trigger="click" center>
          <template #content>
            <PopoverMenuItem class="popover-menu-item" @click="enterScreeningFromStart()"><i-icon-park-outline:slide-two class="icon" /> Từ đầu</PopoverMenuItem>
            <PopoverMenuItem class="popover-menu-item" @click="enterScreening()"><i-icon-park-outline:ppt class="icon" /> Từ slide hiện tại</PopoverMenuItem>
          </template>
          <div class="arrow-btn"><i-icon-park-outline:down class="arrow" /></div>
        </Popover>
      </div>
      <div class="menu-item" v-tooltip="'AI tạo PPT'" @click="openAIPPTDialog(); mainMenuVisible = false">
        <span class="text ai">AI</span>
      </div>
      <div class="menu-item" v-tooltip="'Xuất'" @click="setDialogForExport('pptx')">
        <i-icon-park-outline:download class="icon" />
      </div>
    </div>

    <Drawer
      :width="320"
      v-model:visible="hotkeyDrawerVisible"
      placement="right"
    >
      <HotkeyDoc />
      <template v-slot:title>Thao tác nhanh</template>
    </Drawer>

    <FullscreenSpin :loading="exporting" tip="Đang nhập..." />
  </div>
</template>

<script lang="ts" setup>
import { computed, nextTick, ref, useTemplateRef } from 'vue'
import { storeToRefs } from 'pinia'
import { useMainStore, useSlidesStore } from '@/store'
import { clearDraft, lastSavedAt } from '@/utils/autosave'
import useScreening from '@/hooks/useScreening'
import useImport from '@/hooks/useImport'
import useSlideHandler from '@/hooks/useSlideHandler'
import useConvertImagesToGray from '@/hooks/useConvertImagesToGray'
import type { DialogForExportTypes } from '@/types/export'

import HotkeyDoc from './HotkeyDoc.vue'
import MarkdownImportDialog from '../MarkdownImportDialog.vue'
import DesignQADialog from '@/components/DesignQADialog.vue'
import FileInput from '@/components/FileInput.vue'
import FullscreenSpin from '@/components/FullscreenSpin.vue'
import Button from '@/components/Button.vue'
import Drawer from '@/components/Drawer.vue'
import Modal from '@/components/Modal.vue'
import Input from '@/components/Input.vue'
import Popover from '@/components/Popover.vue'
import PopoverMenuItem from '@/components/PopoverMenuItem.vue'
import Divider from '@/components/Divider.vue'

const mainStore = useMainStore()
const slidesStore = useSlidesStore()
const { title } = storeToRefs(slidesStore)
const { enterScreening, enterScreeningFromStart } = useScreening()
const { importSpecificFile, importPPTXFile, importJSON, importWord, exporting } = useImport()
const { resetSlides } = useSlideHandler()
const { convertImagesToGray } = useConvertImagesToGray()

const mainMenuVisible = ref(false)
const hotkeyDrawerVisible = ref(false)
const markdownImportDialogVisible = ref(false)
const designQADialogVisible = ref(false)
const newDeckConfirmVisible = ref(false)
const editingTitle = ref(false)
const titleValue = ref('')
const titleInputRef = useTemplateRef<InstanceType<typeof Input>>('titleInputRef')

const startEditTitle = () => {
  titleValue.value = title.value
  editingTitle.value = true
  nextTick(() => titleInputRef.value?.focus())
}

const handleUpdateTitle = () => {
  slidesStore.setTitle(titleValue.value)
  editingTitle.value = false
}

const goLink = (url: string) => {
  window.open(url)
  mainMenuVisible.value = false
}

const setDialogForExport = (type: DialogForExportTypes) => {
  mainStore.setDialogForExport(type)
  mainMenuVisible.value = false
}

const openMarkupPanel = () => {
  mainStore.setMarkupPanelState(true)
}

const openAIPPTDialog = () => {
  mainStore.setAIPPTDialogState(true)
}

// Mở chế độ sửa Slide Master: xóa lựa chọn hiện tại, nếu mục đang sửa
// trống/không còn tồn tại thì về layout mặc định, rồi bật cờ
const openMasterEdit = () => {
  mainStore.setActiveElementIdList([])
  const masters = slidesStore.masters || []
  const editingValid = masters.some(master => master.id === slidesStore.editingMasterId)
    && (slidesStore.editingLayoutId === null
      || masters.some(master => (master.layouts || []).some(layout => layout.id === slidesStore.editingLayoutId)))
  if (!editingValid) {
    const def = slidesStore.defaultLayout
    if (def) slidesStore.setEditingLayout(def.master.id, def.layout.id)
    else if (masters[0]) slidesStore.setEditingMaster(masters[0].id)
  }
  mainStore.setMasterEditState(true)
}

// "Đã lưu HH:MM" — cập nhật mỗi lần tự lưu xong (kể cả lúc vừa khôi phục draft).
const savedLabel = computed(() => {
  if (!lastSavedAt.value) return ''
  const date = new Date(lastSavedAt.value)
  const hh = String(date.getHours()).padStart(2, '0')
  const mm = String(date.getMinutes()).padStart(2, '0')
  return `Đã lưu ${hh}:${mm}`
})

const confirmNewDeck = async () => {
  newDeckConfirmVisible.value = false
  mainMenuVisible.value = false
  // Xóa draft trước (hủy luôn lần lưu đang chờ), rồi về deck 1 slide trắng.
  // Lần tự lưu sau đó sẽ ghi lại deck 1 slide trắng nên tải lại trang vẫn là 1 slide trắng.
  await clearDraft()
  slidesStore.setTitle('')
  slidesStore.resetToSingleBlankSlide()
}
</script>

<style lang="scss" scoped>
.editor-header {
  background-color: #fff;
  user-select: none;
  border-bottom: 1px solid $borderColor;
  display: flex;
  justify-content: space-between;
  padding: 0 5px;
}
.left, .right {
  display: flex;
  justify-content: center;
  align-items: center;
}
.menu-item {
  height: 30px;
  display: flex;
  justify-content: center;
  align-items: center;
  font-size: 14px;
  padding: 0 10px;
  border-radius: $borderRadius;
  cursor: pointer;

  .icon {
    font-size: 18px;
    color: #666;
  }
  .text {
    width: 18px;
    text-align: center;
    font-size: 17px;
  }
  .ai {
    background: linear-gradient(270deg, #d897fd, #33bcfc);
    background-clip: text;
    color: transparent;
    font-weight: 700;
  }

  &:hover {
    background-color: #f1f1f1;
  }
}
.popover-menu-item {
  display: flex;
  padding: 8px 10px;

  .icon {
    font-size: 18px;
    margin-right: 10px;
  }
}
.statement {
  font-size: 12px;
  color: #999;
  padding: 8px 10px;
  font-style: italic;
}
.main-menu {
  width: 300px;
}
.ai-menu {
  background: linear-gradient(270deg, #f8edff, #d4f1ff);
  color: $themeColor;
  border-radius: $borderRadius;
  padding: 12px 16px;
  display: flex;
  align-items: center;
  cursor: pointer;

  .icon {
    font-size: 22px;
    margin-right: 16px;
  }
  .aippt-content {
    display: flex;
    flex-direction: column;
  }
  .aippt {
    font-weight: 700;
    font-size: 16px;

    span {
      background: linear-gradient(270deg, #d897fd, #33bcfc);
      background-clip: text;
      color: transparent;
    }
  }
  .aippt-subtitle {
    font-size: 12px;
    color: #777;
    margin-top: 5px;
  }
}

.import-section {
  padding: 5px 0;

  .import-label {
    font-size: 12px;
    color: #999;
    margin-bottom: 6px;
  }
  .import-grid {
    display: flex;
    gap: 8px;
    justify-content: space-between;
  }
  .import-block {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    padding: 12px 8px;
    border-radius: $borderRadius;
    border: 1px solid $borderColor;
    transition: background-color .2s;
    cursor: pointer;
  
    &:hover {
      background-color: #f1f1f1;
    }
    .icon {
      font-size: 24px;
      margin-bottom: 2px;
    }
    .label {
      font-size: 12px;
      text-align: center;
    }
    .sub-label {
      font-size: 10px;
      color: #999;
    }
  }
}

.group-menu-item {
  height: 30px;
  display: flex;
  margin: 0 8px;
  padding: 0 2px;
  border-radius: $borderRadius;

  &:hover {
    background-color: #f1f1f1;
  }

  .menu-item {
    padding: 0 3px;
  }
  .arrow-btn {
    display: flex;
    justify-content: center;
    align-items: center;
    cursor: pointer;
  }
}
.title {
  height: 30px;
  margin-left: 2px;
  font-size: 13px;

  .title-input {
    width: 200px;
    height: 100%;
    padding-left: 0;
    padding-right: 0;

    ::v-deep(input) {
      height: 28px;
      line-height: 28px;
    }
  }
  .title-text {
    min-width: 20px;
    max-width: 400px;
    line-height: 30px;
    padding: 0 6px;
    border-radius: $borderRadius;
    cursor: pointer;

    @include ellipsis-oneline();

    &:hover {
      background-color: #f1f1f1;
    }
  }
}
.github-link {
  display: inline-block;
  height: 30px;
}
.autosave-status {
  font-size: 12px;
  color: #999;
  padding: 8px 10px;
}
.new-deck-confirm {
  .new-deck-title {
    font-size: 16px;
    font-weight: 700;
    margin-bottom: 10px;
  }
  .new-deck-text {
    font-size: 13px;
    color: #666;
    line-height: 1.6;
    margin-bottom: 16px;
  }
  .new-deck-actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
  }
}
</style>