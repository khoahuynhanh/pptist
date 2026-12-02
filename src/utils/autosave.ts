import Dexie, { type EntityTable } from 'dexie'
import { ref } from 'vue'
import type { Master, PPTElement, Slide } from '@/types/slides'
import { migrateLegacyMaster } from '@/utils/master'

// Tự lưu dùng DB ổn định riêng, KHÔNG dùng DB theo phiên trong utils/database.ts
// (DB theo phiên bị ghi hủy khi đóng trang và bị deleteDiscardedDB() dọn).
// Tên DB cố tình KHÔNG chứa chuỗi 'PPTist' để deleteDiscardedDB() không xóa nó
// (hàm đó xóa mọi DB tên chứa 'PPTist' mà tách '_' không đủ 3 phần).
export const AUTOSAVE_DB_NAME = 'PPTAutosaveDB'

export interface AutosaveDraft {
  id: 'current'
  slides: Slide[]
  title: string
  updatedAt: number
  // Dạng cũ (1 master), giữ lại để đọc được draft lưu trước đợt nhiều master.
  master?: PPTElement[]
  // Dạng mới (nhiều master).
  masters?: Master[]
  defaultMasterId?: string
}

const DRAFT_ID = 'current' as const
const SAVE_DEBOUNCE_MS = 1000

const autosaveDb = new Dexie(AUTOSAVE_DB_NAME) as Dexie & {
  draft: EntityTable<AutosaveDraft, 'id'>
}

autosaveDb.version(1).stores({
  draft: 'id',
})

// Thời điểm lưu thành công gần nhất (ms), để header hiển thị "Đã lưu HH:MM".
export const lastSavedAt = ref<number | null>(null)

let saveTimer: ReturnType<typeof setTimeout> | null = null
let pending: { slides: Slide[]; title: string; master?: PPTElement[]; masters?: Master[]; defaultMasterId?: string } | null = null

const writeDraft = async (slides: Slide[], title: string, updatedAt = Date.now(), master?: PPTElement[], masters?: Master[], defaultMasterId?: string) => {
  const draft: AutosaveDraft = {
    id: DRAFT_ID,
    slides: JSON.parse(JSON.stringify(slides)),
    title,
    updatedAt,
    master: master ? JSON.parse(JSON.stringify(master)) : [],
    masters: masters ? JSON.parse(JSON.stringify(masters)) : [],
    defaultMasterId: defaultMasterId || '',
  }
  await autosaveDb.draft.put(draft)
  lastSavedAt.value = draft.updatedAt
}

// Ghi ngay, không debounce — dùng để ghi lại draft sau khi deleteDiscardedDB()
// đã dọn DB. Giữ nguyên updatedAt gốc để giờ hiển thị không bị đổi.
export const saveDraftNow = async (slides: Slide[], title: string, updatedAt?: number, master?: PPTElement[], masters?: Master[], defaultMasterId?: string) => {
  if (saveTimer) {
    clearTimeout(saveTimer)
    saveTimer = null
  }
  pending = null
  try {
    await writeDraft(slides, title, updatedAt, master, masters, defaultMasterId)
  }
  catch (err) {
    console.error('[Tự lưu] Không ghi được bản nháp:', err)
  }
}

// Tự lưu có debounce ~1s: gom các thay đổi liên tiếp thành một lần ghi.
export const saveDraft = (slides: Slide[], title: string, master?: PPTElement[], masters?: Master[], defaultMasterId?: string) => {
  pending = { slides, title, master, masters, defaultMasterId }
  if (saveTimer) clearTimeout(saveTimer)
  saveTimer = setTimeout(async () => {
    saveTimer = null
    const data = pending
    pending = null
    if (!data) return
    try {
      await writeDraft(data.slides, data.title, undefined, data.master, data.masters, data.defaultMasterId)
    }
    catch (err) {
      console.error('[Tự lưu] Không ghi được bản nháp:', err)
    }
  }, SAVE_DEBOUNCE_MS)
}

export const loadDraft = async (): Promise<AutosaveDraft | undefined> => {
  try {
    const draft = await autosaveDb.draft.get(DRAFT_ID)
    if (!draft || !Array.isArray(draft.slides) || !draft.slides.length) return undefined
    lastSavedAt.value = draft.updatedAt
    // Draft cũ chỉ có `master` (mảng phần tử của 1 master) mà không có
    // `masters` thì migrate sang danh sách 1 master, để App.vue khôi phục
    // được nội dung master cũ. Draft đã có `masters` thì giữ nguyên.
    if (!Array.isArray(draft.masters) || !draft.masters.length) {
      const migrated = migrateLegacyMaster(draft)
      draft.masters = migrated.masters
      draft.defaultMasterId = migrated.defaultMasterId
    }
    return draft
  }
  catch (err) {
    console.error('[Tự lưu] Không đọc được bản nháp:', err)
    return undefined
  }
}

export const clearDraft = async () => {
  // Hủy lần lưu đang chờ (nếu có) để bản cũ không bị ghi lại sau khi xóa.
  if (saveTimer) {
    clearTimeout(saveTimer)
    saveTimer = null
  }
  pending = null
  lastSavedAt.value = null
  try {
    await autosaveDb.draft.delete(DRAFT_ID)
  }
  catch (err) {
    console.error('[Tự lưu] Không xóa được bản nháp:', err)
  }
}
