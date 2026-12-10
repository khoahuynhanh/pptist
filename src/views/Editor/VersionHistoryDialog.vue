<template>
  <div class="version-history-dialog">
    <div class="header">
      <span class="title">Lịch sử phiên bản</span>
      <span class="subtitle">Khôi phục bản cũ khi xóa nhầm slide hoặc ghi đè nội dung</span>
    </div>

    <div class="toolbar">
      <Button type="primary" :disabled="saving" @click="saveCurrentVersion()">
        <i-icon-park-outline:save class="icon" /> {{ saving ? 'Đang lưu…' : 'Lưu phiên bản hiện tại' }}
      </Button>
      <span class="hint">Tối đa 20 phiên bản/bài · Tự lưu 15 phút/lần khi có thay đổi</span>
    </div>

    <div class="loading" v-if="loading">Đang tải...</div>
    <div class="empty" v-else-if="!versions.length">Chưa có phiên bản nào — bấm “Lưu phiên bản hiện tại” để tạo bản đầu tiên.</div>
    <div class="version-list" v-else>
      <div class="version-item" v-for="version in versions" :key="version.id">
        <div class="version-info">
          <div class="version-title">{{ version.title || 'Không tên' }}</div>
          <div class="version-meta">
            <span>{{ formatDate(version.createdAt) }}</span>
            <span>{{ version.slideCount }} slide</span>
            <span class="tag" :class="{ 'tag--auto': version.auto }">{{ version.auto ? 'Tự động' : 'Thủ công' }}</span>
          </div>
        </div>
        <div class="version-actions">
          <Button size="small" @click="askRestore(version)">Khôi phục</Button>
          <Button size="small" @click="askDelete(version)">Xóa</Button>
        </div>
      </div>
    </div>

    <div class="footer">
      <Button class="btn" @click="close()">Đóng</Button>
    </div>

    <ConfirmDialog
      v-if="confirmTarget"
      :title="confirmTarget.kind === 'restore' ? 'Khôi phục phiên bản' : 'Xóa phiên bản'"
      :message="confirmTarget.message"
      :confirmText="confirmTarget.kind === 'restore' ? 'Khôi phục' : 'Xóa'"
      @confirm="onConfirm()"
      @cancel="confirmTarget = null"
    />
  </div>
</template>

<script lang="ts" setup>
import { onMounted, ref } from 'vue'
import { useDecksStore, useMainStore, useSlidesStore } from '@/store'
import { saveDraftNow, type DeckVersion } from '@/utils/autosave'
import { deleteVersion, listVersions, saveVersion, type DeckSnapshotData } from '@/utils/versionHistory'
import useHistorySnapshot from '@/hooks/useHistorySnapshot'
import message from '@/utils/message'
import Button from '@/components/Button.vue'
import ConfirmDialog from '@/components/ConfirmDialog.vue'

const emit = defineEmits<{
  (event: 'close'): void
}>()

const mainStore = useMainStore()
const slidesStore = useSlidesStore()
const decksStore = useDecksStore()
const { addHistorySnapshot } = useHistorySnapshot()

const versions = ref<DeckVersion[]>([])
const loading = ref(true)
const saving = ref(false)
const confirmTarget = ref<{
  kind: 'restore' | 'delete'
  version: DeckVersion
  message: string
} | null>(null)

const close = () => {
  emit('close')
}

const formatDate = (ts: number) => {
  const d = new Date(ts)
  if (Number.isNaN(d.getTime())) return ''
  const dd = String(d.getDate()).padStart(2, '0')
  const mo = String(d.getMonth() + 1).padStart(2, '0')
  const yyyy = d.getFullYear()
  const hh = String(d.getHours()).padStart(2, '0')
  const mi = String(d.getMinutes()).padStart(2, '0')
  return `${dd}/${mo}/${yyyy} ${hh}:${mi}`
}

// Chụp trạng thái hiện tại của bài đang mở để lưu thành phiên bản.
const captureCurrent = (): DeckSnapshotData => ({
  slides: slidesStore.slides,
  title: slidesStore.title,
  theme: slidesStore.theme,
  masters: slidesStore.masters,
  defaultLayoutId: slidesStore.defaultLayoutId,
  viewportSize: slidesStore.viewportSize,
  viewportRatio: slidesStore.viewportRatio,
})

const loadVersions = async () => {
  const deckId = decksStore.activeDeckId
  if (!deckId) {
    versions.value = []
    loading.value = false
    return
  }
  loading.value = true
  versions.value = await listVersions(deckId)
  loading.value = false
}

const saveCurrentVersion = async () => {
  const deckId = decksStore.activeDeckId
  if (!deckId || saving.value) return
  saving.value = true
  const saved = await saveVersion(deckId, captureCurrent(), false)
  saving.value = false
  if (saved) {
    message.success('Đã lưu phiên bản')
    await loadVersions()
  }
  else message.error('Lưu phiên bản thất bại')
}

const askRestore = (version: DeckVersion) => {
  confirmTarget.value = {
    kind: 'restore',
    version,
    message: `Khôi phục phiên bản lúc ${formatDate(version.createdAt)} (${version.slideCount} slide)?\nBài hiện tại sẽ được lưu thành 1 phiên bản trước khi khôi phục, nên vẫn lấy lại được.`,
  }
}

const askDelete = (version: DeckVersion) => {
  confirmTarget.value = {
    kind: 'delete',
    version,
    message: `Xóa phiên bản lúc ${formatDate(version.createdAt)} (${version.slideCount} slide)?\nKhông lấy lại được sau khi xóa.`,
  }
}

const onConfirm = async () => {
  const target = confirmTarget.value
  confirmTarget.value = null
  if (!target) return
  if (target.kind === 'delete') {
    await deleteVersion(target.version.id)
    message.success('Đã xóa phiên bản')
    await loadVersions()
    return
  }
  await doRestore(target.version)
}

// Khôi phục: nạp snapshot của phiên bản vào bài đang mở (dùng chung luồng
// nạp deck của switchDeck), rồi ghi ngay draft để lần tự lưu debounce
// đang chờ của nội dung cũ không ghi đè lại sau khi khôi phục.
const doRestore = async (version: DeckVersion) => {
  const record = decksStore.activeDeck
  if (!record) return
  // Lưu bài hiện tại thành 1 phiên bản trước khi khôi phục để không mất.
  await saveVersion(record.id, captureCurrent(), false)
  decksStore.applyDeckToSlidesStore({
    ...record,
    title: version.title,
    slides: version.slides,
    theme: version.theme || record.theme,
    masters: version.masters?.length ? version.masters : record.masters,
    defaultLayoutId: version.defaultLayoutId || record.defaultLayoutId,
    viewportSize: version.viewportSize || record.viewportSize,
    viewportRatio: version.viewportRatio || record.viewportRatio,
    slideIndex: 0,
    editingMasterId: '',
    editingLayoutId: '',
  })
  mainStore.setActiveElementIdList([])
  mainStore.setMasterEditState(false)
  addHistorySnapshot()
  await saveDraftNow(
    record.id,
    slidesStore.slides,
    slidesStore.title,
    undefined,
    slidesStore.masterElements,
    slidesStore.masters,
    slidesStore.defaultLayoutId,
    slidesStore.theme,
    slidesStore.viewportSize,
    slidesStore.viewportRatio,
  )
  message.success(`Đã khôi phục phiên bản lúc ${formatDate(version.createdAt)}`)
  await loadVersions()
  close()
}

onMounted(loadVersions)
</script>

<style lang="scss" scoped>
.version-history-dialog {
  margin: -20px;
  padding: 30px;
}
.header {
  margin-bottom: 12px;
  text-align: left;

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
.toolbar {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 12px;
  text-align: left;

  .icon {
    margin-right: 4px;
  }
  .hint {
    font-size: 12px;
    color: #888;
    line-height: 1.5;
  }
}
.loading, .empty {
  padding: 20px 10px;
  text-align: center;
  color: #888;
  font-size: 12px;
}
.version-list {
  max-height: 320px;
  overflow: auto;
  border: 1px solid $borderColor;
  border-radius: $borderRadius;
}
.version-item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 10px;
  text-align: left;

  & + .version-item {
    border-top: 1px solid $borderColor;
  }

  .version-info {
    flex: 1;
    min-width: 0;
  }
  .version-title {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .version-meta {
    font-size: 12px;
    color: #888;
    margin-top: 2px;
    display: flex;
    gap: 10px;
    align-items: center;
  }
  .tag {
    padding: 1px 6px;
    border-radius: 4px;
    background-color: #eef2ff;
    color: #3730a3;
  }
  .tag--auto {
    background-color: #f1f5f9;
    color: #64748b;
  }
  .version-actions {
    display: flex;
    gap: 6px;
    flex-shrink: 0;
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
