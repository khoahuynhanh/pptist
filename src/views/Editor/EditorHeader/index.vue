<template>
  <div class="editor-header">
    <div class="left">
      <Popover trigger="click" placement="bottom-start" v-model:value="mainMenuVisible">
        <template #content>
          <div class="import-section">
            <div class="import-label">Nhập file</div>
            <div class="import-grid">
              <FileInput class="import-block" accept="application/vnd.openxmlformats-officedocument.presentationml.presentation" @change="files => {
                importPPTXFile(files)
                mainMenuVisible = false
              }">
                <span class="icon"><i-custom:file-ppt /></span>
                <span class="label">PPTX</span>
              </FileInput>
              <div class="import-block import-block--disabled" aria-disabled="true" title="Tạm vô hiệu hóa">
                <span class="icon"><i-custom:file-jpg /></span>
                <span class="label">JSON</span>
                <span class="sub-label">(Chỉ để thử nghiệm)</span>
              </div>
              <div class="import-block import-block--disabled" aria-disabled="true" title="Tạm vô hiệu hóa">
                <span class="icon"><i-custom:file-pptist /></span>
                <span class="label">PPTIST</span>
                <span class="sub-label">(Định dạng riêng)</span>
              </div>
              <div class="import-block import-block--disabled" aria-disabled="true" title="Tạm vô hiệu hóa">
                <span class="icon"><i-custom:file-md /></span>
                <span class="label">Markdown</span>
                <span class="sub-label">(Dán văn bản)</span>
              </div>
              <div class="import-block import-block--disabled" aria-disabled="true" title="Tạm vô hiệu hóa">
                <span class="icon"><i-custom:file-word /></span>
                <span class="label">Word</span>
                <span class="sub-label">(.docx)</span>
              </div>
            </div>
          </div>
          <Divider :margin="10" />
          <PopoverMenuItem class="popover-menu-item" @click="setDialogForExport('pptx')"><i-icon-park-outline:download class="icon" /> Xuất file</PopoverMenuItem>
          <PopoverMenuItem class="popover-menu-item" @click="mainMenuVisible = false; designQADialogVisible = true"><i-icon-park-outline:check-one class="icon" /> Kiểm tra lỗi</PopoverMenuItem>
          <PopoverMenuItem class="popover-menu-item" @click="convertImagesToGray(); mainMenuVisible = false"><i-icon-park-outline:picture class="icon" /> Đổi hình → khối xám</PopoverMenuItem>
          <PopoverMenuItem class="popover-menu-item" @click="toggleCloudSave(); mainMenuVisible = false"><i-icon-park-outline:cloud-storage class="icon" /> <span v-if="cloudEnabled">✓ </span>Tự lưu lên Drive</PopoverMenuItem>
          <PopoverMenuItem class="popover-menu-item" @click="saveToDriveNow(); mainMenuVisible = false"><i-icon-park-outline:upload class="icon" /> Lưu lên Drive ngay</PopoverMenuItem>
          <PopoverMenuItem class="popover-menu-item" @click="mainMenuVisible = false; cloudDecksDialogVisible = true"><i-icon-park-outline:folder-open class="icon" /> Mở từ Drive</PopoverMenuItem>
          <PopoverMenuItem class="popover-menu-item" v-if="driveConnected" @click="disconnectDrive(); mainMenuVisible = false"><i-icon-park-outline:logout class="icon" /> Ngắt kết nối Google Drive</PopoverMenuItem>
          <Divider :margin="10" />
          <PopoverMenuItem class="popover-menu-item" @click="translateDeck('vi-ja')"><i-icon-park-outline:translate class="icon" /> Việt → Nhật</PopoverMenuItem>
          <PopoverMenuItem class="popover-menu-item" @click="translateDeck('ja-vi')"><i-icon-park-outline:translate class="icon" /> Nhật → Việt</PopoverMenuItem>
          <PopoverMenuItem class="popover-menu-item" @click="onImageToLayoutClick"><i-icon-park-outline:picture class="icon" /> Ảnh → Layout</PopoverMenuItem>
          <PopoverMenuItem class="popover-menu-item" @click="onTemplateRebuildClick"><i-icon-park-outline:picture class="icon" /> Ảnh → Mẫu sạch</PopoverMenuItem>
          <Divider :margin="10" />
          <PopoverMenuItem class="popover-menu-item" @click="resetSlides(); mainMenuVisible = false"><i-icon-park-outline:refresh class="icon" /> Đặt lại slide</PopoverMenuItem>
          <PopoverMenuItem class="popover-menu-item" @click="openMasterEdit(); mainMenuVisible = false"><i-icon-park-outline:copy class="icon" /> Slide Master</PopoverMenuItem>
          <PopoverMenuItem class="popover-menu-item" @click="mainMenuVisible = false; decksStore.createBlankDeck()"><i-icon-park-outline:plus class="icon" /> Bài mới</PopoverMenuItem>
          <PopoverMenuItem class="popover-menu-item" @click="openMarkupPanel(); mainMenuVisible = false"><i-icon-park-outline:mark class="icon" /> Gắn nhãn loại slide</PopoverMenuItem>
          <PopoverMenuItem class="popover-menu-item" @click="mainMenuVisible = false; hotkeyDrawerVisible = true"><i-icon-park-outline:command class="icon" /> Thao tác nhanh</PopoverMenuItem>
        </template>
        <div class="menu-item"><i-icon-park-outline:hamburger-button class="icon" /></div>
      </Popover>

      <!-- Hộp chọn file ẩn của "Ảnh → Layout": chỉ mở khi bấm menu mà
      không có ảnh nào đang được chọn trên slide (xem onImageToLayoutClick). -->
      <FileInput ref="imageFileInputRef" class="hidden-file-input" accept="image/*" :multiple="true" @change="files => imageToLayoutFiles(files)" />

      <!-- Hộp chọn file ẩn của "Ảnh → Mẫu sạch" (kiểu Genki): bấm menu là
      mở hộp chọn file, không có đường tách ảnh đang chọn. -->
      <FileInput ref="templateFileInputRef" class="hidden-file-input" accept="image/*" :multiple="true" @change="files => templateRebuildFiles(files)" />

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
        :visible="cloudDecksDialogVisible"
        :width="560"
        closeButton
        @update:visible="(visible) => cloudDecksDialogVisible = visible"
      >
        <CloudDecksDialog @close="cloudDecksDialogVisible = false" />
      </Modal>

      <Modal
        :visible="showKeyDialog"
        :width="560"
        closeButton
        @update:visible="(visible) => { if (!visible) onKeyDialogClosed() }"
      >
        <TranslateDialog @saved="onKeySaved" @cancel="onKeyDialogClosed" />
      </Modal>

      <Modal
        :visible="showImageKeyDialog"
        :width="560"
        closeButton
        @update:visible="(visible) => { if (!visible) onImageKeyDialogClosed() }"
      >
        <TranslateDialog
          title="Ảnh → Layout"
          subtitle="Cần key Gemini để đọc hình và dựng layout (dùng chung key với AIPPT). Nhập key một lần, các lần sau không hỏi lại."
          saveLabel="Lưu key & tiếp tục"
          @saved="onImageKeySaved"
          @cancel="onImageKeyDialogClosed"
        />
      </Modal>

      <Modal
        :visible="showTemplateKeyDialog"
        :width="560"
        closeButton
        @update:visible="(visible) => { if (!visible) onTemplateKeyDialogClosed() }"
      >
        <TranslateDialog
          title="Ảnh → Mẫu sạch"
          subtitle="Cần key Gemini để đọc hình và dựng slide theo mẫu Genki (dùng chung key với AIPPT). Nhập key một lần, các lần sau không hỏi lại."
          saveLabel="Lưu key & tiếp tục"
          @saved="handleTemplateKeySaved"
          @cancel="onTemplateKeyDialogClosed"
        />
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
      <div class="save-status" v-if="savedLabel">{{ savedLabel }}</div>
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
      <div class="menu-item" v-tooltip="'Cài đặt'" @click="settingsDrawerVisible = true">
        <i-icon-park-outline:setting class="icon" />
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

    <Drawer
      :width="320"
      v-model:visible="settingsDrawerVisible"
      placement="right"
    >
      <SettingsPanel />
      <template v-slot:title>Cài đặt</template>
    </Drawer>

    <FullscreenSpin :loading="exporting" tip="Đang nhập..." />
    <FullscreenSpin :loading="translating" :tip="progressText" />
    <FullscreenSpin :loading="building" :tip="imageToLayoutProgressText" />
    <FullscreenSpin :loading="templateBuilding" :tip="templateProgressText" />
  </div>
</template>

<script lang="ts" setup>
import { computed, nextTick, ref, useTemplateRef } from 'vue'
import { storeToRefs } from 'pinia'
import { useMainStore, useSlidesStore, useDecksStore } from '@/store'
import { lastSavedAt } from '@/utils/autosave'
import message from '@/utils/message'
import { ensureDriveAuth, driveConnected, clearDriveConnection } from '@/services/googleDrive'
import {
  cloudSaveStatus,
  lastCloudSavedAt,
  isCloudSaveEnabled,
  setCloudSaveEnabled,
  saveDeckToDriveNow,
} from '@/services/driveCloudSave'
import useScreening from '@/hooks/useScreening'
import useImport from '@/hooks/useImport'
import useSlideHandler from '@/hooks/useSlideHandler'
import useConvertImagesToGray from '@/hooks/useConvertImagesToGray'
import useTranslate, { type TranslateDirection } from '@/hooks/useTranslate'
import useImageToLayout from '@/hooks/useImageToLayout'
import useTemplateRebuild from '@/hooks/useTemplateRebuild'
import type { DialogForExportTypes } from '@/types/export'

import HotkeyDoc from './HotkeyDoc.vue'
import SettingsPanel from '../SettingsPanel.vue'
import MarkdownImportDialog from '../MarkdownImportDialog.vue'
import CloudDecksDialog from '../CloudDecksDialog.vue'
import TranslateDialog from '../TranslateDialog.vue'
import DesignQADialog from '@/components/DesignQADialog.vue'
import FileInput from '@/components/FileInput.vue'
import FullscreenSpin from '@/components/FullscreenSpin.vue'
import Drawer from '@/components/Drawer.vue'
import Modal from '@/components/Modal.vue'
import Input from '@/components/Input.vue'
import Popover from '@/components/Popover.vue'
import PopoverMenuItem from '@/components/PopoverMenuItem.vue'
import Divider from '@/components/Divider.vue'

const mainStore = useMainStore()
const slidesStore = useSlidesStore()
const decksStore = useDecksStore()
const { title } = storeToRefs(slidesStore)
const { enterScreening, enterScreeningFromStart } = useScreening()
const { importPPTXFile, exporting } = useImport()
const { resetSlides } = useSlideHandler()
const { convertImagesToGray } = useConvertImagesToGray()
const {
  translating,
  progressText,
  showKeyDialog,
  requestTranslate,
  onKeySaved,
  onKeyDialogClosed,
} = useTranslate()
const {
  building,
  progressText: imageToLayoutProgressText,
  showKeyDialog: showImageKeyDialog,
  clickImageToLayout,
  requestImageToLayout,
  onKeySaved: onImageKeySaved,
  onKeyDialogClosed: onImageKeyDialogClosed,
} = useImageToLayout()
const {
  building: templateBuilding,
  progressText: templateProgressText,
  showKeyDialog: showTemplateKeyDialog,
  clickTemplateRebuild,
  requestTemplateRebuild,
  onKeySaved: onTemplateKeySaved,
  onKeyDialogClosed: onTemplateKeyDialogClosed,
} = useTemplateRebuild()

// Dịch cả bài một click: có key thì dịch ngay, chưa có key thì mở hộp
// thoại nhập key một lần rồi dịch tiếp (xem hooks/useTranslate).
const translateDeck = (direction: TranslateDirection) => {
  mainMenuVisible.value = false
  requestTranslate(direction)
}

// Ảnh → Layout: đang chọn ảnh trên slide thì tách luôn các ảnh đó tại chỗ
// (kiểu Canva Magic Layers), không hỏi file; không chọn ảnh nào thì mở
// hộp chọn file để chèn hình mới vào slide rồi tách (xem
// hooks/useImageToLayout).
const imageFileInputRef = useTemplateRef<InstanceType<typeof FileInput>>('imageFileInputRef')

const onImageToLayoutClick = () => {
  const result = clickImageToLayout()
  if (result === 'pick-files') imageFileInputRef.value?.open()
  mainMenuVisible.value = false
}

const imageToLayoutFiles = (files: FileList) => {
  requestImageToLayout(files)
}

// Ảnh → Mẫu sạch (kiểu Genki): bấm menu là mở hộp chọn file (không có
// đường tách ảnh đang chọn); chưa có key thì hỏi key một lần, lưu xong
// mở lại hộp chọn file (xem hooks/useTemplateRebuild).
const templateFileInputRef = useTemplateRef<InstanceType<typeof FileInput>>('templateFileInputRef')

const onTemplateRebuildClick = () => {
  const result = clickTemplateRebuild()
  if (result === 'pick-files') templateFileInputRef.value?.open()
  mainMenuVisible.value = false
}

const templateRebuildFiles = (files: FileList) => {
  requestTemplateRebuild(files)
}

const handleTemplateKeySaved = () => {
  if (onTemplateKeySaved()) templateFileInputRef.value?.open()
}

const mainMenuVisible = ref(false)
const hotkeyDrawerVisible = ref(false)
const settingsDrawerVisible = ref(false)
const markdownImportDialogVisible = ref(false)
const designQADialogVisible = ref(false)
const cloudDecksDialogVisible = ref(false)
const cloudEnabled = ref(isCloudSaveEnabled())
const editingTitle = ref(false)
const titleValue = ref('')
const titleInputRef = useTemplateRef<InstanceType<typeof Input>>('titleInputRef')

const startEditTitle = () => {
  titleValue.value = title.value
  editingTitle.value = true
  nextTick(() => titleInputRef.value?.focus())
}

const handleUpdateTitle = () => {
  const newTitle = titleValue.value.trim()
  slidesStore.setTitle(titleValue.value)
  // Đồng bộ tên tab đang mở (decks store cũng tự serialize qua $subscribe,
  // gọi thêm cho chắc — chỉ khi tên khác tên tab hiện tại).
  if (newTitle && decksStore.activeDeck && newTitle !== decksStore.activeDeck.title) {
    decksStore.renameDeck(decksStore.activeDeckId, newTitle)
  }
  editingTitle.value = false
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
// Khi tự lưu Drive đang bật thì thêm hậu tố trạng thái Drive.
const savedLabel = computed(() => {
  if (!lastSavedAt.value) return ''
  const date = new Date(lastSavedAt.value)
  const hh = String(date.getHours()).padStart(2, '0')
  const mm = String(date.getMinutes()).padStart(2, '0')
  let label = `Đã lưu ${hh}:${mm}`
  if (cloudEnabled.value) {
    if (cloudSaveStatus.value === 'saving') label += ' · Đang lưu Drive…'
    else if (cloudSaveStatus.value === 'saved' && lastCloudSavedAt.value) {
      const cloudDate = new Date(lastCloudSavedAt.value)
      label += ` · Drive ${String(cloudDate.getHours()).padStart(2, '0')}:${String(cloudDate.getMinutes()).padStart(2, '0')}`
    }
    else if (cloudSaveStatus.value === 'error' || cloudSaveStatus.value === 'idle') label += ' · Drive chưa lưu'
  }
  return label
})

// Bật/tắt tự lưu lên Drive. Lúc bật: xin quyền Drive trước, rồi lưu ngay 1 lần.
const toggleCloudSave = async () => {
  if (cloudEnabled.value) {
    setCloudSaveEnabled(false)
    cloudEnabled.value = false
    message.success('Đã tắt tự lưu lên Drive')
    return
  }
  try {
    const ok = await ensureDriveAuth(true)
    if (!ok) {
      message.error('Không cấp được quyền truy cập Drive.')
      return
    }
    setCloudSaveEnabled(true)
    cloudEnabled.value = true
    try {
      await saveDeckToDriveNow(true)
    }
    catch (e) {
      message.error(e instanceof Error ? e.message : 'Lưu lên Drive thất bại')
    }
    message.success('Đã bật tự lưu lên Drive')
  }
  catch (e) {
    message.error(e instanceof Error ? e.message : 'Không kết nối được Google Drive.')
  }
}

const saveToDriveNow = async () => {
  try {
    await saveDeckToDriveNow(true)
    message.success('Đã lưu lên Drive')
  }
  catch (e) {
    message.error(e instanceof Error ? e.message : 'Lưu lên Drive thất bại')
  }
}

// Ngắt kết nối Google Drive (dùng chung clearDriveConnection với panel kho
// mẫu nên panel cũng tự hiện "Chưa kết nối").
const disconnectDrive = () => {
  clearDriveConnection()
  message.info('Đã ngắt kết nối Google Drive.')
}
</script>

<style lang="scss" scoped>
.editor-header {
  background-color: #fff;
  user-select: none;
  border-bottom: 1px solid $borderColor;
  display: flex;
  justify-content: space-between;
  padding: 0 12px;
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
    color: $textColorSecondary;
  }
  .text {
    width: 18px;
    text-align: center;
    font-size: 17px;
  }
  .ai {
    background: linear-gradient(270deg, #2563EB, #38BDF8);
    background-clip: text;
    color: transparent;
    font-weight: 700;
  }

  &:hover {
    background-color: rgba(37, 99, 235, .08);

    .icon {
      color: $themeColor;
    }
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
.hidden-file-input {
  display: none;
}
.statement {
  font-size: 12px;
  color: $textColorSecondary;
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
      background: linear-gradient(270deg, #2563EB, #38BDF8);
      background-clip: text;
      color: transparent;
    }
  }
  .aippt-subtitle {
    font-size: 12px;
    color: $textColorSecondary;
    margin-top: 5px;
  }
}

.import-section {
  padding: 5px 0;

  .import-label {
    font-size: 12px;
    color: $textColorSecondary;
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
      background-color: rgba(37, 99, 235, .08);
    }
    &.import-block--disabled {
      opacity: 0.4;
      cursor: not-allowed;
      pointer-events: none;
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
      color: $textColorLight;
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
    background-color: rgba(37, 99, 235, .08);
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
      background-color: rgba(37, 99, 235, .08);
    }
  }
}
.github-link {
  display: inline-block;
  height: 30px;
}
.save-status {
  font-size: 12px;
  color: $textColorSecondary;
  margin-left: 8px;
  line-height: 30px;
  white-space: nowrap;
}
</style>