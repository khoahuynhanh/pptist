<template>
  <BrandIntro v-if="appMode === 'home'" @choose="appMode = $event" />
  <SlideLanding v-else-if="appMode === 'slide'" @home="appMode = 'home'" @open="appMode = 'slideapp'" />
  <SlideEditorNew v-else-if="appMode === 'slideapp'" @home="appMode = 'slide'" />
  <WordLanding v-else-if="appMode === 'word'" @home="appMode = 'home'" @open="appMode = 'wordapp'" />
  <WordEditorNew v-else-if="appMode === 'wordapp'" @home="appMode = 'word'" />
  <SheetLanding v-else-if="appMode === 'sheet'" @home="appMode = 'home'" @open="appMode = 'sheetapp'" />
  <SheetEditor v-else-if="appMode === 'sheetapp'" @home="appMode = 'sheet'" />
  <PdfLanding v-else-if="appMode === 'pdf'" @home="appMode = 'home'" @open="appMode = 'pdfapp'" />
  <PdfEditor v-else-if="appMode === 'pdfapp'" @home="appMode = 'pdf'" />
  <ToolsEditor v-else-if="appMode === 'tools'" @home="appMode = 'home'" />
  <BanTinAI v-else-if="appMode === 'bantin'" @home="appMode = 'home'" />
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
        <Button @click="keepLocalAfterConflict(); cloudNewerModalVisible = false">Giữ bản này</Button>
        <Button type="primary" @click="handleDownloadCloudDeck()">Tải bản Drive</Button>
      </div>
    </div>
  </Modal>
</template>

<script lang="ts" setup>
import { computed, onMounted, ref, watch } from 'vue'
import { storeToRefs } from 'pinia'
import { nanoid } from 'nanoid'
import { useScreenStore, useSnapshotStore, useSlidesStore, useDecksStore } from '@/store'
import type { DeckRecord } from '@/store/decks'
import { deleteDiscardedDB, deleteSnapshotsForClosedDecks } from '@/utils/database'
import {
  flushAllDrafts,
  lastSavedAt,
  loadAllDrafts,
  loadTabsManifest,
  migrateLegacyCurrentDraft,
  saveDraft,
  saveDraftNow,
  saveTabsManifest,
  setDraftSavedListener,
  type AutosaveDraft,
} from '@/utils/autosave'
import { migrateLegacyMaster, remapSlidesToLayouts } from '@/utils/master'
import { loadGlobalMasters } from '@/utils/globalMasters'
import { preloadNotoSansJP } from '@/utils/font'
import { isPC } from '@/utils/common'
import message from '@/utils/message'
import { buildSpecificFileJson, hashPlaintext } from '@/utils/specificFile'
import useImport from '@/hooks/useImport'
import {
  clearCloudConflict,
  cloudConflict,
  cloudSaveStatus,
  downloadCloudDeck,
  flushCloudSaveNow,
  getCloudFileId,
  getCloudFileMeta,
  isCloudSaveEnabled,
  keepLocalAfterConflict,
  noteCloudHash,
  scheduleCloudSave,
} from '@/services/driveCloudSave'

import Editor from './views/Editor/index.vue'
import Screen from './views/Screen/index.vue'
import Mobile from './views/Mobile/index.vue'
import FullscreenSpin from '@/components/FullscreenSpin.vue'
import Modal from '@/components/Modal.vue'
import Button from '@/components/Button.vue'
import BrandIntro from '@/components/BrandIntro.vue'
import WordEditorNew from '@/components/WordEditorNew.vue'
import SheetEditor from '@/components/SheetEditor.vue'
import PdfEditor from '@/components/PdfEditor.vue'
import PdfLanding from '@/components/PdfLanding.vue'
import SlideLanding from '@/components/SlideLanding.vue'
import SlideEditorNew from '@/components/SlideEditorNew.vue'
import WordLanding from '@/components/WordLanding.vue'
import SheetLanding from '@/components/SheetLanding.vue'
import ToolsEditor from '@/components/ToolsEditor.vue'
import BanTinAI from '@/components/BanTinAI.vue'

const _isPC = isPC()
const appMode = ref<'home' | 'slide' | 'word' | 'sheet' | 'pdf' | 'pdfapp' | 'slideapp' | 'wordapp' | 'sheetapp' | 'tools' | 'bantin'>('home')
window.addEventListener('office-go-home', () => { appMode.value = 'home' })

const slidesStore = useSlidesStore()
const snapshotStore = useSnapshotStore()
const decksStore = useDecksStore()
const screenStore = useScreenStore()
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

// Lưu tay gặp xung đột (cloudConflict do assertCloudNotNewer đặt): mở lại
// modal "Bản trên Drive mới hơn" để user chọn giữ bản này / tải bản Drive.
watch(cloudConflict, (conflict) => {
  if (!conflict) return
  const cloudTime = Date.parse(conflict.modifiedTime)
  if (!Number.isNaN(cloudTime)) cloudModifiedTime.value = cloudTime
  cloudNewerModalVisible.value = true
})

// Dựng DeckRecord từ 1 draft autosave: migrate draft sang dạng master
// cha-con (draft cũ: masters phẳng / chỉ có `master` / `defaultMasterId`),
// kèm remap slide cũ có `masterId` sang `layoutId`. loadAllDrafts /
// migrateLegacyCurrentDraft đã migrate 1 lần; chạy lại ở đây để luồng khởi
// động tự chứa bước migrate (migrate có tính lũy đẳng).
const draftToRecord = (draft: AutosaveDraft): DeckRecord => {
  const migrated = migrateLegacyMaster(draft)
  const draftSlides = remapSlidesToLayouts(draft.slides, migrated.masterIdToLayoutId, migrated.defaultLayoutId)
  // Draft không có master/theme thì giữ master/theme mặc định sẵn có của store.
  const masters = migrated.masters.length
    ? migrated.masters
    : JSON.parse(JSON.stringify(slidesStore.masters))
  const defaultLayoutId = migrated.defaultLayoutId || slidesStore.defaultLayoutId
  const firstMaster = masters[0]
  return {
    id: draft.deckId || draft.id,
    title: draft.title || 'Bản trình bày chưa đặt tên',
    slides: draftSlides,
    theme: draft.theme
      ? JSON.parse(JSON.stringify(draft.theme))
      : JSON.parse(JSON.stringify(slidesStore.theme)),
    masters,
    defaultLayoutId,
    // Draft cũ (trước khi lưu kích thước) không có 2 trường này thì dùng
    // mặc định 1280/0,5625 (chuẩn 16:9 PowerPoint); draft mới giữ đúng kích
    // thước thật của bài.
    viewportSize: draft.viewportSize ?? 1280,
    viewportRatio: draft.viewportRatio ?? 0.5625,
    slideIndex: 0,
    editingMasterId: firstMaster?.id || '',
    editingLayoutId: defaultLayoutId || firstMaster?.layouts[0]?.id || '',
    dirty: false,
    lastSavedAt: draft.updatedAt ?? null,
    lastCloudSavedAt: null,
    cloudFileId: '',
    cloudFileName: '',
  }
}

// Tải bản trên Drive về rồi mở thành tab mới — importSpecificFile (useImport)
// luôn mở tab mới, KHÔNG nạp đè deck đang mở nữa. FileReader đọc bất đồng
// bộ nên đợi 1 nhịp rồi mới cho caller đọc slidesStore — tránh ghi local /
// ghi nhớ nội dung khi deck chưa nạp xong.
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
      // Tab mới đã trở thành bài đang mở — lưu draft + ghi nhớ nội dung cho
      // BÀI ĐANG MỞ lúc này (tab mới), không phải bài cũ.
      const activeId = decksStore.activeDeckId
      if (activeId) {
        await saveDraftNow(activeId, slidesStore.slides, slidesStore.title, undefined, [], slidesStore.masters, slidesStore.defaultLayoutId, slidesStore.theme, slidesStore.viewportSize, slidesStore.viewportRatio)
        noteCloudHash(hashPlaintext(buildSpecificFileJson(slidesStore.slides)))
        clearCloudConflict(activeId)
      }
    }
  }
  catch {
    message.error('Không tải được bản trên Drive')
  }
}

// Đồng bộ khi mở app: chỉ chạy cho BÀI ĐANG MỞ (file id theo bài), lỗi
// cloud không bao giờ làm hỏng khởi động app.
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
          noteCloudHash(hashPlaintext(buildSpecificFileJson(slidesStore.slides)))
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

watch(appMode, mode => { if(mode==='slide' && localStorage.getItem('office-template')){ appMode.value='slideapp'; return }
  if (mode !== 'slide') return
  const key = localStorage.getItem('office-template')
  if (!key) return
  localStorage.removeItem('office-template')
  const data: Record<string, [string, string[]][]> = {
    report: [['BÁO CÁO KINH DOANH', ['Kết quả nổi bật', 'Doanh thu tăng 128%', 'Kế hoạch quý tới']], ['KẾT QUẢ', ['Doanh thu', 'Chi phí', 'Lợi nhuận']], ['KẾ HOẠCH', ['Mục tiêu', 'Hành động', 'Thời hạn']]],
    sales: [['SẢN PHẨM NỔI BẬT', ['Ưu đãi hôm nay', 'Giảm 30%', 'Đặt hàng ngay']], ['LỢI ÍCH', ['Chất lượng cao', 'Giá tốt', 'Bảo hành rõ ràng']], ['ĐẶT HÀNG', ['Hotline', 'Website', 'Địa chỉ']]],
    education: [['BÀI HỌC HÔM NAY', ['Mục tiêu bài học', 'Kiến thức chính', 'Bài tập']], ['NỘI DUNG', ['Khái niệm', 'Ví dụ', 'Thực hành']], ['TỔNG KẾT', ['Điều đã học', 'Câu hỏi', 'Bài về nhà']]],
    startup: [['DỰ ÁN KHỞI NGHIỆP', ['Vấn đề', 'Giải pháp', 'Thị trường']], ['GIẢI PHÁP', ['Sản phẩm', 'Khách hàng', 'Doanh thu']], ['KÊU GỌI ĐẦU TƯ', ['Nhu cầu vốn', 'Kế hoạch', 'Liên hệ']]],
  }
  const pages = data[key] || data.report
  slidesStore.setSlides(pages.map(([title, lines]) => ({
    id: nanoid(10),
    background: { type: 'solid', color: '#052e16' },
    elements: [
      { id: nanoid(10), type: 'text', left: 70, top: 60, width: 860, height: 90, rotate: 0, content: `<p style="font-size:44px"><strong>${title}</strong></p>`, defaultFontName: 'Arial', defaultColor: '#facc15' },
      { id: nanoid(10), type: 'text', left: 70, top: 190, width: 760, height: 300, rotate: 0, content: lines.map(l => `<p style="font-size:28px">• ${l}</p>`).join(''), defaultFontName: 'Arial', defaultColor: '#ffffff', lineHeight: 1.6 },
    ],
  })) as any)
})

onMounted(async () => {
  if (isAudienceMode) {
    slidesStore.setSlides([{
      id: nanoid(10),
      elements: [],
    }])
    screenStore.setScreening(true)
  }
  else {
    // Ghi draft xong cho bài nào thì đánh dấu bài đó đã lưu + hết dirty
    // (đăng ký 1 lần, trước mọi lần lưu).
    setDraftSavedListener((deckId, updatedAt) => decksStore.markDeckSaved(deckId, updatedAt))

    // Nạp Thư viện Slide Master chung từ IndexedDB (bền qua F5/đóng-mở app).
    void loadGlobalMasters()

    // Nạp trước các subset Noto Sans JP hay dùng (chạy nền, không chặn):
    // tới lúc user bấm chọn font thì file đã sẵn, không phải chờ tải.
    preloadNotoSansJP()

    // Tự lưu: đọc manifest tab + hết draft (DB tự lưu tên 'PPTAutosaveDB'
    // không chứa chuỗi 'PPTist' nên deleteDiscardedDB() không xóa nó).
    // Có manifest thì khôi phục đúng các tab đã mở (kể cả thứ tự + tab
    // đang mở); chưa có manifest mà còn draft cũ id 'current' thì migrate
    // draft đó thành 1 deck (không mất bài hiện tại của user).
    // Chưa có gì thì mở deck mặc định là 1 slide trắng trống, không nạp
    // slide mẫu nữa (file mocks/slides.json vẫn giữ trong code).
    const manifest = loadTabsManifest()
    let records: DeckRecord[] = []
    let activeDraft: AutosaveDraft | undefined
    const draftsById = new Map<string, AutosaveDraft>()

    if (manifest) {
      const drafts = await loadAllDrafts()
      for (const draft of drafts) draftsById.set(draft.deckId || draft.id, draft)
      for (const id of manifest.deckIds) {
        const draft = draftsById.get(id)
        if (draft) records.push(draftToRecord(draft))
      }
      activeDraft = draftsById.get(manifest.activeDeckId)
    }
    else {
      const legacy = await migrateLegacyCurrentDraft()
      if (legacy) {
        records.push(draftToRecord(legacy))
        draftsById.set(legacy.deckId || legacy.id, legacy)
      }
    }

    if (records.length) {
      decksStore.restoreDecks(records, manifest?.activeDeckId || records[0].id)
      // KHÔNG tự thu thập master vào Thư viện Master chung nữa: thư viện
      // chỉ ghi khi người dùng bấm nút Save trong chế độ Slide Master.
      // Ghi lại manifest đã lọc (draft trong manifest đã mất thì bỏ khỏi
      // danh sách để lần mở sau không khôi phục tab rỗng).
      saveTabsManifest(records.map(record => record.id), decksStore.activeDeckId)
      const activeRecord = decksStore.activeDeck
      if (activeRecord) {
        // activeDraft chỉ để so giờ với bản Drive — lấy đúng draft của bài
        // đang mở (bản trong manifest có thể trỏ bài khác).
        activeDraft = draftsById.get(activeRecord.id)
        lastSavedAt.value = activeRecord.lastSavedAt
      }

      await deleteDiscardedDB()
      await deleteSnapshotsForClosedDecks(records.map(record => record.id))
      // Nạp bài đang mở vào slidesStore + khởi tạo hoàn tác của bài đó.
      // (switchDeck nạp đồng bộ, rồi activateDeck + refresh trạng thái
      // Drive trong đuôi bất đồng bộ của nó.)
      await decksStore.switchDeck(decksStore.activeDeckId)
      await snapshotStore.addSnapshotIfChanged()
    }
    else {
      await deleteDiscardedDB()
      const blankId = decksStore.createBlankDeck()
      // Không còn tab nào mở: xóa hết snapshot của các bài đã đóng.
      await deleteSnapshotsForClosedDecks([blankId])
      await decksStore.switchDeck(blankId)
      await snapshotStore.addSnapshotIfChanged()
    }

    // Ghi lại draft vừa đọc để đóng trang không sửa gì cũng không mất bài;
    // giữ nguyên giờ lưu gốc.
    if (activeDraft) {
      const activeRecord = decksStore.activeDeck
      if (activeRecord) {
        await saveDraftNow(activeRecord.id, slidesStore.slides, slidesStore.title, activeDraft.updatedAt, [], slidesStore.masters, slidesStore.defaultLayoutId, slidesStore.theme, slidesStore.viewportSize, slidesStore.viewportRatio)
      }
    }

    // Đăng ký tự lưu SAU khi nạp xong, để lần nạp đầu không tự ghi đè.
    // Mọi thay đổi sau đó (sửa tay, AIPPT, nhập file, đổi template, hoàn tác...)
    // đều đi qua store nên đều được tự lưu — theo BÀI ĐANG MỞ.
    // Lưu ý: masterElements là getter (phần tử của thứ đang sửa — layout con
    // hoặc master cha), không nằm trong state nên đọc qua slidesStore, còn
    // masters/defaultLayoutId là state.
    slidesStore.$subscribe((_mutation, state) => {
      const activeId = decksStore.activeDeckId
      if (!activeId) return
      // Chỉ đồng bộ trường rẻ vào record (tiêu đề/vị trí slide...); KHÔNG
      // deep-copy toàn bài ở đây — bản sao nặng chỉ làm lúc chuyển tab
      // (switchDeck gọi serializeActiveDeck) và lúc ghi autosave (debounce).
      decksStore.syncActiveDeckMeta()
      decksStore.setDeckDirty(activeId, true)
      saveDraft(activeId, state.slides, state.title, slidesStore.masterElements, state.masters, state.defaultLayoutId, state.theme, slidesStore.viewportSize, slidesStore.viewportRatio)
      scheduleCloudSave()
    })

    // Đồng bộ đám mây khi mở app (chạy nền, không chặn khởi động).
    syncCloudOnStartup(activeDraft)
  }
})

window.addEventListener('beforeunload', (event) => {
  // Còn thay đổi chưa lưu thì ghi ngay lần autosave đang chờ, rồi hiện cảnh
  // báo rời trang đúng chuẩn để trình duyệt giữ trang lại cho lần ghi kịp
  // xong (IndexedDB là bất đồng bộ — chỉ gọi flush thôi chưa đủ vì trang
  // có thể bị dỡ trước khi ghi xong). Không còn gì chưa lưu thì đóng/tải
  // lại bình thường, không hiện cảnh báo.
  const activeId = decksStore.activeDeckId
  if (activeId && (decksStore.isDeckDirty(activeId) || decksStore.hasPendingSave(activeId) || cloudSaveStatus.value === 'error')) {
    void flushAllDrafts()
    void flushCloudSaveNow()
    event.preventDefault()
    event.returnValue = ''
  }
})
</script>

<style lang="scss">
#app {
  height: 100%;
}
/* mobile-office */
@media (max-width: 768px){
  .word-panel,.pdf-panel,.sheet-panel{display:none!important}
  .word-pages,.pdf-pages{width:76px!important}
  .ribbon{overflow-x:auto}
  .tools-main h1{font-size:30px!important}
  .card.wide{grid-column:span 1!important}
}
@media print{ header,.pdf-ribbon,.pdf-pages,.pdf-panel,.word-panel,.sheet-panel{display:none!important} }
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
/* mobile-office */
@media (max-width: 768px){
  .word-panel,.pdf-panel,.sheet-panel{display:none!important}
  .word-pages,.pdf-pages{width:76px!important}
  .ribbon{overflow-x:auto}
  .tools-main h1{font-size:30px!important}
  .card.wide{grid-column:span 1!important}
}
@media print{ header,.pdf-ribbon,.pdf-pages,.pdf-panel,.word-panel,.sheet-panel{display:none!important} }
</style>
