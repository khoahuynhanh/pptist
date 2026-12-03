<template>
  <div class="cloud-decks-dialog">
    <div class="header">
      <span class="title">Mở từ Drive</span>
      <span class="subtitle">Chọn 1 bài đã lưu trên Google Drive để mở</span>
    </div>

    <div class="loading" v-if="loading">Đang tải...</div>
    <div class="empty" v-else-if="!decks.length">Chưa có bài nào trên Drive</div>
    <div class="file-list" v-else>
      <div class="file-item" v-for="deck in decks" :key="deck.id" @click="openDeck(deck)">
        <div class="file-name">{{ displayName(deck.name) }}</div>
        <div class="file-meta">
          <span>{{ formatDate(deck.modifiedTime) }}</span>
          <span class="opening" v-if="openingId === deck.id">Đang mở...</span>
        </div>
      </div>
    </div>

    <div class="footer">
      <Button class="btn" @click="close()">Đóng</Button>
    </div>

    <Modal
      :visible="confirmVisible"
      :width="400"
      closeButton
      @update:visible="(visible) => confirmVisible = visible"
    >
      <div class="confirm">
        <div class="confirm-title">Mở bản này?</div>
        <div class="confirm-text">Bài hiện tại sẽ được thay bằng bản trên Drive.</div>
        <div class="confirm-actions">
          <Button @click="confirmVisible = false">Hủy</Button>
          <Button type="primary" @click="confirmOpen()">Mở bản này</Button>
        </div>
      </div>
    </Modal>
  </div>
</template>

<script lang="ts" setup>
import { onMounted, ref } from 'vue'
import { storeToRefs } from 'pinia'
import { useSlidesStore } from '@/store'
import useImport from '@/hooks/useImport'
import { listCloudDecks, downloadCloudDeck } from '@/services/driveCloudSave'
import message from '@/utils/message'
import Button from '@/components/Button.vue'
import Modal from '@/components/Modal.vue'

const emit = defineEmits<{
  (event: 'close'): void
}>()

const slidesStore = useSlidesStore()
const { slides, title } = storeToRefs(slidesStore)
const { importSpecificFile } = useImport()

interface CloudDeck {
  id: string
  name: string
  modifiedTime: string
}

const decks = ref<CloudDeck[]>([])
const loading = ref(true)
const openingId = ref('')
const confirmVisible = ref(false)
const pendingDeck = ref<CloudDeck | null>(null)

const close = () => {
  emit('close')
}

const displayName = (name: string) => name.replace(/\.pptist$/i, '')

const formatDate = (iso: string) => {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const dd = String(d.getDate()).padStart(2, '0')
  const mo = String(d.getMonth() + 1).padStart(2, '0')
  const hh = String(d.getHours()).padStart(2, '0')
  const mi = String(d.getMinutes()).padStart(2, '0')
  return `${dd}/${mo} ${hh}:${mi}`
}

// Deck hiện tại có nội dung = hơn 1 slide, hoặc có tiêu đề, hoặc slide đầu có phần tử.
const hasCurrentContent = () => {
  if (slides.value.length > 1) return true
  if (title.value.trim()) return true
  const first = slides.value[0]
  return !!first && first.elements.length > 0
}

const loadDecks = async () => {
  loading.value = true
  try {
    decks.value = await listCloudDecks()
  }
  catch (e) {
    message.error(e instanceof Error ? e.message : 'Không tải được danh sách bài.')
    close()
  }
  finally {
    loading.value = false
  }
}

const doOpen = async (deck: CloudDeck) => {
  openingId.value = deck.id
  try {
    const blob = await downloadCloudDeck(deck.id, true)
    const file = new File([blob], deck.name)
    importSpecificFile([file], true)
    close()
    message.success('Đã mở bản từ Drive')
  }
  catch (e) {
    message.error(e instanceof Error ? e.message : 'Mở bản từ Drive thất bại')
  }
  finally {
    openingId.value = ''
  }
}

const openDeck = (deck: CloudDeck) => {
  if (openingId.value) return
  if (hasCurrentContent()) {
    pendingDeck.value = deck
    confirmVisible.value = true
    return
  }
  doOpen(deck)
}

const confirmOpen = () => {
  confirmVisible.value = false
  if (pendingDeck.value) {
    const deck = pendingDeck.value
    pendingDeck.value = null
    doOpen(deck)
  }
}

onMounted(loadDecks)
</script>

<style lang="scss" scoped>
.cloud-decks-dialog {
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
.loading, .empty {
  padding: 20px 10px;
  text-align: center;
  color: #888;
  font-size: 12px;
}
.file-list {
  max-height: 320px;
  overflow: auto;
  border: 1px solid $borderColor;
  border-radius: $borderRadius;
}
.file-item {
  padding: 8px 10px;
  cursor: pointer;

  & + .file-item {
    border-top: 1px solid $borderColor;
  }

  &:hover {
    background-color: #f5f5f5;
  }

  .file-name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .file-meta {
    font-size: 12px;
    color: #888;
    margin-top: 2px;
  }

  .opening {
    color: $themeColor;
    margin-left: 6px;
  }
}
.footer {
  margin-top: 16px;
  display: flex;
  justify-content: flex-end;

  .btn {
    width: 100px;
  }
}
.confirm {
  .confirm-title {
    font-size: 16px;
    font-weight: 700;
    margin-bottom: 10px;
  }
  .confirm-text {
    font-size: 13px;
    color: #666;
    line-height: 1.6;
    margin-bottom: 16px;
  }
  .confirm-actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
  }
}
</style>
