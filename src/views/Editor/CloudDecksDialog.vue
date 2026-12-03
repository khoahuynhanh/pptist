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
  </div>
</template>

<script lang="ts" setup>
import { onMounted, ref } from 'vue'
import useImport from '@/hooks/useImport'
import { listCloudDecks, downloadCloudDeck } from '@/services/driveCloudSave'
import message from '@/utils/message'
import Button from '@/components/Button.vue'

const emit = defineEmits<{
  (event: 'close'): void
}>()

const { importSpecificFile } = useImport()

interface CloudDeck {
  id: string
  name: string
  modifiedTime: string
}

const decks = ref<CloudDeck[]>([])
const loading = ref(true)
const openingId = ref('')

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

// Mở bản trên Drive: tải blob rồi nạp — importSpecificFile luôn mở tab mới,
// không hỏi đè, không thay bài đang mở.
const openDeck = async (deck: CloudDeck) => {
  if (openingId.value) return
  openingId.value = deck.id
  try {
    const blob = await downloadCloudDeck(deck.id, true)
    const file = new File([blob], deck.name)
    importSpecificFile([file], true)
    close()
    message.success('Đã mở bản từ Drive (tab mới)')
  }
  catch (e) {
    message.error(e instanceof Error ? e.message : 'Mở bản từ Drive thất bại')
  }
  finally {
    openingId.value = ''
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
</style>
