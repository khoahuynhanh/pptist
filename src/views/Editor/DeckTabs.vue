<template>
  <div class="deck-tabs">
    <div class="tabs-scroll" ref="tabsScrollRef">
      <div
        v-for="tab in decksStore.openTabs"
        :key="tab.id"
        class="deck-tab"
        :class="{ active: tab.id === decksStore.activeDeckId }"
        :data-tab-id="tab.id"
        :title="tab.title"
        @click="switchTab(tab.id)"
      >
        <span class="dirty-dot" v-if="tab.dirty" title="Chưa lưu">•</span>
        <span class="tab-title" v-if="editingTabId !== tab.id" @dblclick.stop="startRename(tab)">{{ tab.title }}</span>
        <input
          v-else
          class="tab-rename-input"
          ref="renameInputRef"
          v-model="renameValue"
          @click.stop
          @keydown.enter="confirmRename(tab.id, tab.title)"
          @keydown.esc="cancelRename()"
          @blur="confirmRename(tab.id, tab.title)"
        />
        <span class="tab-close" title="Đóng tab" @click.stop="requestClose(tab)">×</span>
      </div>
      <button class="new-tab-btn" title="Mở bài mới" @click="createBlankDeck()">＋</button>
    </div>

    <Modal
      :visible="closeConfirmVisible"
      :width="440"
      closeButton
      @update:visible="(visible) => closeConfirmVisible = visible"
    >
      <div class="close-confirm">
        <div class="close-confirm-title">Đóng tab?</div>
        <div class="close-confirm-text">Bài “{{ pendingCloseTab?.title }}” còn thay đổi chưa lưu. Đóng tab sẽ mất các thay đổi này.</div>
        <div class="close-confirm-actions">
          <Button @click="closeConfirmVisible = false">Hủy</Button>
          <Button @click="closeWithoutSaving()">Đóng không lưu</Button>
          <Button type="primary" @click="saveAndClose()">Lưu rồi đóng</Button>
        </div>
      </div>
    </Modal>
  </div>
</template>

<script lang="ts" setup>
import { nextTick, onMounted, ref, useTemplateRef, watch } from 'vue'
import { useDecksStore } from '@/store'
import { isCloudSaveEnabled, saveDeckToDriveNow } from '@/services/driveCloudSave'
import message from '@/utils/message'
import Button from '@/components/Button.vue'
import Modal from '@/components/Modal.vue'

const decksStore = useDecksStore()

const tabsScrollRef = ref<HTMLDivElement | null>(null)
const renameInputRef = useTemplateRef<HTMLInputElement>('renameInputRef')

const editingTabId = ref('')
const renameValue = ref('')
const closeConfirmVisible = ref(false)
const pendingCloseTab = ref<{ id: string; title: string } | null>(null)

// Tab mới mở / tab đang mở đổi thì cuộn dải tab tới để thấy tab đó.
const scrollToActiveTab = () => {
  nextTick(() => {
    const el = tabsScrollRef.value?.querySelector(`[data-tab-id="${decksStore.activeDeckId}"]`)
    el?.scrollIntoView({ behavior: 'smooth', inline: 'nearest', block: 'nearest' })
  })
}
watch(() => decksStore.activeDeckId, scrollToActiveTab)
onMounted(scrollToActiveTab)

const switchTab = (id: string) => {
  if (id === decksStore.activeDeckId) return
  decksStore.switchDeck(id)
}

const createBlankDeck = () => {
  decksStore.createBlankDeck()
}

// Double-click tên tab để sửa nhanh: Enter/blur lưu, Esc hủy.
const startRename = (tab: { id: string; title: string }) => {
  editingTabId.value = tab.id
  renameValue.value = tab.title
  nextTick(() => {
    renameInputRef.value?.focus()
    renameInputRef.value?.select()
  })
}

const confirmRename = (id: string, oldTitle: string) => {
  if (editingTabId.value !== id) return
  editingTabId.value = ''
  const title = renameValue.value.trim()
  if (title && title !== oldTitle) decksStore.renameDeck(id, title)
}

const cancelRename = () => {
  editingTabId.value = ''
}

const requestClose = (tab: { id: string; title: string }) => {
  if (decksStore.isDeckDirty(tab.id) || decksStore.hasPendingSave(tab.id)) {
    pendingCloseTab.value = tab
    closeConfirmVisible.value = true
    return
  }
  decksStore.closeDeck(tab.id)
}

const closeWithoutSaving = () => {
  if (!pendingCloseTab.value) return
  const id = pendingCloseTab.value.id
  pendingCloseTab.value = null
  closeConfirmVisible.value = false
  decksStore.closeDeck(id)
}

// Lưu rồi đóng: flush lưu local cho bài này; nếu đang đóng tab ĐANG MỞ và
// lưu Drive đang bật thì lưu luôn lên Drive (im lặng, không popup) để bản
// trên Drive cũng mới nhất — đóng xong vẫn mở lại được từ Drive. Lưu thất
// bại (local hay Drive) thì dừng lại, báo lỗi, không đóng tab.
const saveAndClose = async () => {
  if (!pendingCloseTab.value) return
  const id = pendingCloseTab.value.id
  try {
    await decksStore.flushDeckSave(id)
    if (id === decksStore.activeDeckId && isCloudSaveEnabled()) {
      await saveDeckToDriveNow(false)
    }
  }
  catch {
    message.error('Lưu thất bại — tab chưa đóng')
    return
  }
  pendingCloseTab.value = null
  closeConfirmVisible.value = false
  decksStore.closeDeck(id)
}
</script>

<style lang="scss" scoped>
.deck-tabs {
  height: 36px;
  background-color: #f5f5f5;
  border-bottom: 1px solid $borderColor;
  user-select: none;
}
.tabs-scroll {
  height: 100%;
  display: flex;
  align-items: stretch;
  overflow-x: auto;
  overflow-y: hidden;
  white-space: nowrap;
  scrollbar-width: thin;
}
.deck-tab {
  flex-shrink: 0;
  min-width: 0;
  max-width: 200px;
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 0 6px 0 12px;
  font-size: 13px;
  color: #666;
  border-right: 1px solid $borderColor;
  cursor: pointer;

  &:hover {
    background-color: #ececec;
  }

  &.active {
    background-color: #fff;
    color: #333;
    font-weight: 700;
    border-top: 2px solid $themeColor;
  }

  .dirty-dot {
    color: $themeColor;
    font-size: 16px;
    line-height: 1;
    flex-shrink: 0;
  }
  .tab-title {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .tab-rename-input {
    min-width: 0;
    width: 120px;
    height: 24px;
    font-size: 13px;
    border: 1px solid $themeColor;
    border-radius: $borderRadius;
    padding: 0 4px;
    outline: none;
  }
  .tab-close {
    flex-shrink: 0;
    width: 18px;
    height: 18px;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 14px;
    line-height: 1;
    border-radius: 50%;
    color: #999;
    opacity: 0;

    &:hover {
      background-color: #e0e0e0;
      color: #333;
    }
  }

  &:hover .tab-close,
  &.active .tab-close {
    opacity: 1;
  }
}
.new-tab-btn {
  flex-shrink: 0;
  width: 36px;
  border: none;
  background: none;
  font-size: 16px;
  color: #666;
  cursor: pointer;

  &:hover {
    background-color: #ececec;
    color: #333;
  }
}
.close-confirm {
  .close-confirm-title {
    font-size: 16px;
    font-weight: 700;
    margin-bottom: 10px;
  }
  .close-confirm-text {
    font-size: 13px;
    color: #666;
    line-height: 1.6;
    margin-bottom: 16px;
  }
  .close-confirm-actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
  }
}
</style>
