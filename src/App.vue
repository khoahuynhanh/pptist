<template>
  <template v-if="slides.length">
    <Screen v-if="screening" />
    <Editor v-else-if="_isPC" />
    <Mobile v-else />
  </template>
  <FullscreenSpin tip="Đang khởi tạo dữ liệu, vui lòng đợi ..." v-else  loading :mask="false" />

  <Modal
    :visible="cloudNewerModalVisible"
    :width="400"
    closeButton
    @update:visible="(visible) => cloudNewerModalVisible = visible"
  >
    <div class="cloud-newer-confirm">
      <div class="cloud-newer-title">Bản trên Drive mới hơn</div>
      <div class="cloud-newer-text">Trên Drive có bản mới hơn (lưu lúc {{ cloudTimeText }}). Tải về?</div>
      <div class="cloud-newer-actions">
        <Button @click="cloudNewerModalVisible = false">Giữ bản này</Button>
        <Button type="primary" @click="handleDownloadCloudDeck()">Tải bản Drive</Button>
      </div>
    </div>
  </Modal>
</template>

<script lang="ts" setup>
import { computed, onMounted, ref } from 'vue'
import { storeToRefs } from 'pinia'
import { nanoid } from 'nanoid'
import { useScreenStore, useMainStore, useSnapshotStore, useSlidesStore } from '@/store'
import { LOCALSTORAGE_KEY_DISCARDED_DB } from '@/configs/storage'
import { deleteDiscardedDB } from '@/utils/database'
import { loadDraft, saveDraft, saveDraftNow, type AutosaveDraft } from '@/utils/autosave'
import { migrateLegacyMaster, remapSlidesToLayouts } from '@/utils/master'
import { isPC } from '@/utils/common'
import message from '@/utils/message'
import { buildSpecificFileContent } from '@/utils/specificFile'
import useImport from '@/hooks/useImport'
import {
  downloadCloudDeck,
  getCloudFileMeta,
  isCloudSaveEnabled,
  noteCloudContent,
  scheduleCloudSave,
} from '@/services/driveCloudSave'

import Editor from './views/Editor/index.vue'
import Screen from './views/Screen/index.vue'
import Mobile from './views/Mobile/index.vue'
import FullscreenSpin from '@/components/FullscreenSpin.vue'
import Modal from '@/components/Modal.vue'
import Button from '@/components/Button.vue'

const _isPC = isPC()

const mainStore = useMainStore()
const slidesStore = useSlidesStore()
const snapshotStore = useSnapshotStore()
const screenStore = useScreenStore()
const { databaseId } = storeToRefs(mainStore)
const { slides } = storeToRefs(slidesStore)
const { screening } = storeToRefs(screenStore)

const isAudienceMode = new URLSearchParams(window.location.search).get('mode') === 'audience'

// --- Lưu đám mây (Google Drive) ---
const { importSpecificFile } = useImport()
const cloudNewerModalVisible = ref(false)
const cloudModifiedTime = ref(0)

// Giờ bản Drive lưu, định dạng HH:MM ngày DD/MM (giờ địa phương).
const cloudTimeText = computed(() => {
  if (!cloudModifiedTime.value) return ''
  const date = new Date(cloudModifiedTime.value)
  const hh = String(date.getHours()).padStart(2, '0')
  const mm = String(date.getMinutes()).padStart(2, '0')
  const dd = String(date.getDate()).padStart(2, '0')
  const month = String(date.getMonth() + 1).padStart(2, '0')
  return `${hh}:${mm} ngày ${dd}/${month}`
})

const getCloudFileId = () => {
  try {
    return localStorage.getItem('pptist_drive_cloud_file_id') || ''
  }
  catch {
    return ''
  }
}

// Tải bản trên Drive về rồi nạp đè deck hiện tại. importSpecificFile đọc
// file bất đồng bộ (FileReader) nên đợi 1 nhịp rồi mới cho caller đọc
// slidesStore — tránh ghi local / ghi nhớ nội dung khi deck chưa nạp xong.
const downloadAndApplyCloudDeck = async (interactive: boolean) => {
  const fileId = getCloudFileId()
  if (!fileId) return false
  const blob = await downloadCloudDeck(fileId, interactive)
  const file = new File([blob], 'deck.pptist')
  importSpecificFile([file], true)
  await new Promise(resolve => setTimeout(resolve, 300))
  return true
}

// User bấm "Tải bản Drive" trong modal hỏi bản mới hơn.
const handleDownloadCloudDeck = async () => {
  cloudNewerModalVisible.value = false
  try {
    if (await downloadAndApplyCloudDeck(true)) {
      await saveDraftNow(slidesStore.slides, slidesStore.title, undefined, [], slidesStore.masters, slidesStore.defaultLayoutId, slidesStore.theme)
      noteCloudContent(buildSpecificFileContent(slidesStore.slides))
    }
  }
  catch {
    message.error('Không tải được bản trên Drive')
  }
}

// Đồng bộ khi mở app: chỉ chạy khi đã bật lưu đám mây, lỗi cloud không bao
// giờ làm hỏng khởi động app.
const syncCloudOnStartup = async (draft: AutosaveDraft | undefined) => {
  try {
    if (!isCloudSaveEnabled()) return
    const meta = await getCloudFileMeta()
    if (!meta) return
    const cloudTime = Date.parse(meta.modifiedTime)
    if (Number.isNaN(cloudTime)) return
    const localTime = draft?.updatedAt ?? 0
    if (!draft) {
      // (a) Chưa có bản nháp local: tải im lặng bản trên Drive (nếu có).
      try {
        if (await downloadAndApplyCloudDeck(false)) {
          noteCloudContent(buildSpecificFileContent(slidesStore.slides))
        }
      }
      catch {
        // Tải thất bại thì bỏ qua im lặng, giữ slide trắng mặc định.
      }
    }
    else if (cloudTime > localTime + 1000) {
      // (b) Bản trên Drive mới hơn hẳn: hỏi 1 lần, để user chọn.
      cloudModifiedTime.value = cloudTime
      cloudNewerModalVisible.value = true
    }
    // (c) Local mới hơn hoặc bằng: không làm gì.
  }
  catch {
    // Lỗi cloud không làm hỏng khởi động app.
  }
}

if (import.meta.env.MODE !== 'development') {
  window.onbeforeunload = () => false
}

onMounted(async () => {
  if (isAudienceMode) {
    slidesStore.setSlides([{
      id: nanoid(10),
      elements: [],
    }])
    screenStore.setScreening(true)
  }
  else {
    // Tự lưu: đọc bản nháp trước (DB tự lưu tên 'PPTAutosaveDB' không chứa
    // chuỗi 'PPTist' nên deleteDiscardedDB() không xóa nó).
    // Có draft thì khôi phục draft (kể cả masters đã migrate từ dạng cũ);
    // chưa có draft thì mở deck mặc định là 1 slide trắng trống, không nạp
    // slide mẫu nữa (file mocks/slides.json vẫn giữ trong code).
    const draft = await loadDraft()
    if (draft) {
      // Migrate draft sang dạng master cha-con (draft cũ: masters phẳng /
      // chỉ có `master` / `defaultMasterId`), kèm remap slide cũ có `masterId`
      // sang `layoutId`. loadDraft đã migrate 1 lần; chạy lại ở đây để luồng
      // khởi động tự chứa bước migrate (migrate có tính lũy đẳng).
      const migrated = migrateLegacyMaster(draft)
      const draftSlides = remapSlidesToLayouts(draft.slides, migrated.masterIdToLayoutId, migrated.defaultLayoutId)
      slidesStore.setTitle(draft.title || '')
      // Khôi phục theme đã tự lưu; draft cũ không có trường theme thì giữ
      // theme mặc định của store, không lỗi.
      if (draft.theme) slidesStore.setTheme(draft.theme)
      // Khôi phục masters TRƯỚC setSlides để slide chưa có layoutId được gán
      // đúng layout mặc định của draft. Draft không có master thì giữ master
      // mặc định sẵn có của store (Master 1 trống + layout "Bố cục 1").
      if (migrated.masters.length) slidesStore.setMasters(migrated.masters, migrated.defaultLayoutId)
      slidesStore.setSlides(draftSlides)
    }
    else {
      slidesStore.resetToSingleBlankSlide()
    }

    await deleteDiscardedDB()
    snapshotStore.initSnapshotDatabase()

    // Ghi lại draft vừa đọc để đóng trang không sửa gì cũng không mất bài;
    // giữ nguyên giờ lưu gốc.
    if (draft) await saveDraftNow(draft.slides, draft.title, draft.updatedAt, draft.master || [], slidesStore.masters, slidesStore.defaultLayoutId, draft.theme ?? slidesStore.theme)

    // Đăng ký tự lưu SAU khi nạp xong, để lần nạp đầu không tự ghi đè.
    // Mọi thay đổi sau đó (sửa tay, AIPPT, nhập file, đổi template, hoàn tác...)
    // đều đi qua store nên đều được tự lưu.
    // Lưu ý: masterElements là getter (phần tử của thứ đang sửa — layout con
    // hoặc master cha), không nằm trong state nên đọc qua slidesStore, còn
    // masters/defaultLayoutId là state.
    slidesStore.$subscribe((_mutation, state) => {
      saveDraft(state.slides, state.title, slidesStore.masterElements, state.masters, state.defaultLayoutId, state.theme)
      scheduleCloudSave()
    })

    // Đồng bộ đám mây khi mở app (chạy nền, không chặn khởi động).
    syncCloudOnStartup(draft)
  }
})

// 应用注销时向 localStorage 中记录下本次 indexedDB 的数据库ID，用于之后清除数据库
window.addEventListener('beforeunload', () => {
  const discardedDB = localStorage.getItem(LOCALSTORAGE_KEY_DISCARDED_DB)
  const discardedDBList: string[] = discardedDB ? JSON.parse(discardedDB) : []

  discardedDBList.push(databaseId.value)

  const newDiscardedDB = JSON.stringify(discardedDBList)
  localStorage.setItem(LOCALSTORAGE_KEY_DISCARDED_DB, newDiscardedDB)
})
</script>

<style lang="scss">
#app {
  height: 100%;
}
</style>

<style lang="scss" scoped>
.cloud-newer-confirm {
  .cloud-newer-title {
    font-size: 16px;
    font-weight: 700;
    margin-bottom: 10px;
  }
  .cloud-newer-text {
    font-size: 13px;
    color: #666;
    line-height: 1.6;
    margin-bottom: 16px;
  }
  .cloud-newer-actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
  }
}
</style>
