import Dexie, { type EntityTable } from 'dexie'
import { getActivePinia } from 'pinia'
import { ref } from 'vue'
import { nanoid } from 'nanoid'
import type { Master, PPTElement, Slide, SlideTheme } from '@/types/slides'
import type { LibraryMaster } from '@/utils/globalMasters'
import { migrateLegacyMaster, remapSlidesToLayouts } from '@/utils/master'

// Tự lưu dùng DB ổn định riêng, KHÔNG dùng DB theo phiên trong utils/database.ts
// (DB theo phiên bị ghi hủy khi đóng trang và bị deleteDiscardedDB() dọn).
// Tên DB cố tình KHÔNG chứa chuỗi 'PPTist' để deleteDiscardedDB() không xóa nó
// (hàm đó xóa mọi DB tên chứa 'PPTist' mà tách '_' không đủ 3 phần).
export const AUTOSAVE_DB_NAME = 'PPTAutosaveDB'

// Mỗi bài (tab) có 1 draft riêng, key = deck id. Draft cũ (trước nâng cấp
// nhiều tab) có id 'current' — được migrate 1 lần thành deck mới bằng
// migrateLegacyCurrentDraft(), xem dưới.
export interface AutosaveDraft {
  id: string
  deckId: string
  slides: Slide[]
  title: string
  updatedAt: number
  // Theme lúc lưu — draft cũ (trước khi có trường này) không có theme thì
  // phía nạp dùng theme mặc định hiện tại, không lỗi (xem App.vue).
  theme?: SlideTheme
  // Dạng cũ (1 master), giữ lại để đọc được draft lưu trước đợt nhiều master.
  master?: PPTElement[]
  // Dạng mới (nhiều master, cha-con).
  masters?: Master[]
  defaultLayoutId?: string
  // Dạng phẳng cũ (nhiều master, chưa có layout con).
  defaultMasterId?: string
  // Kích thước slide lúc lưu — draft cũ (trước khi có 2 trường này) không
  // có thì phía nạp dùng mặc định 1000/0,5625, không lỗi (xem App.vue).
  viewportSize?: number
  viewportRatio?: number
}

// 1 phiên bản trong Lịch sử phiên bản: snapshot đầy đủ của bài tại 1 thời
// điểm (slides/theme/masters), để khôi phục khi xóa nhầm/ghi đè. Lưu cùng
// DB IndexedDB với draft (localStorage chỉ ~5 MB, không chứa nổi bài có
// ảnh base64). Giữ tối đa 20 bản/bài, bản cũ nhất tự xóa.
export interface DeckVersion {
  id: string
  deckId: string
  title: string
  slides: Slide[]
  theme?: SlideTheme
  masters?: Master[]
  defaultLayoutId?: string
  viewportSize?: number
  viewportRatio?: number
  slideCount: number
  createdAt: number
  // true = tự lưu (định kỳ khi đang sửa), false = người dùng bấm lưu tay.
  auto: boolean
}

const LEGACY_DRAFT_ID = 'current' as const
const SAVE_DEBOUNCE_MS = 1000
// Bài lớn thì chờ lâu hơn mới ghi draft: mỗi lần ghi là deep-copy toàn bài
// + structured-clone khi đưa vào IndexedDB, bài ~13 MB tốn ~30 ms clone
// chưa kể ghi đĩa — debounce 1 s làm "Đã lưu" nhấp nháy liên tục lúc gõ.
const SAVE_DEBOUNCE_LARGE_MS = 3000
// Ngưỡng bài lớn: tổng độ dài chuỗi ảnh base64 trong bài (ảnh chiếm gần
// hết dung lượng bài). Ước lượng bằng cách cộng độ dài src — rẻ, không
// copy chuỗi.
const LARGE_DECK_SRC_CHARS = 5_000_000

const estimateSrcChars = (slides: Slide[]): number => {
  let total = 0
  for (const slide of slides) {
    for (const el of slide.elements || []) {
      const src = (el as { src?: unknown }).src
      if (typeof src === 'string') total += src.length
      const pattern = (el as { pattern?: unknown }).pattern
      if (typeof pattern === 'string') total += pattern.length
    }
  }
  return total
}

export const autosaveDb = new Dexie(AUTOSAVE_DB_NAME) as Dexie & {
  draft: EntityTable<AutosaveDraft, 'id'>
  globalMasters: EntityTable<LibraryMaster, 'id'>
  versions: EntityTable<DeckVersion, 'id'>
}

autosaveDb.version(1).stores({
  draft: 'id',
})

// Version 2: thêm store `globalMasters` cho Thư viện Slide Master chung
// (xem utils/globalMasters.ts). Dexie tự nâng cấp DB cũ lên version 2,
// dữ liệu draft cũ giữ nguyên.
autosaveDb.version(2).stores({
  draft: 'id',
  globalMasters: 'id',
})

// Version 3: thêm store `versions` cho Lịch sử phiên bản (xem
// utils/versionHistory.ts). Dexie tự nâng cấp DB cũ, dữ liệu cũ giữ nguyên.
autosaveDb.version(3).stores({
  draft: 'id',
  globalMasters: 'id',
  versions: 'id, deckId, createdAt',
})

// --- Manifest các tab đang mở (localStorage, đồng bộ với danh sách deck) ---
export const TABS_MANIFEST_KEY = 'pptist_open_tabs_v1'

export interface TabsManifest {
  deckIds: string[]
  activeDeckId: string
}

export function saveTabsManifest(deckIds: string[], activeDeckId: string): void {
  try {
    window.localStorage.setItem(TABS_MANIFEST_KEY, JSON.stringify({ deckIds, activeDeckId }))
  }
  catch {
    // Bộ nhớ trình duyệt không ghi được thì bỏ qua.
  }
}

export function loadTabsManifest(): TabsManifest | null {
  try {
    const raw = window.localStorage.getItem(TABS_MANIFEST_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as TabsManifest
    if (!parsed || !Array.isArray(parsed.deckIds)) return null
    return {
      deckIds: parsed.deckIds.filter((id): id is string => typeof id === 'string'),
      activeDeckId: typeof parsed.activeDeckId === 'string' ? parsed.activeDeckId : '',
    }
  }
  catch {
    return null
  }
}

// Thời điểm lưu thành công gần nhất (ms) của BÀI ĐANG MỞ, để header hiển thị
// "Đã lưu HH:MM". Bài đang mở đổi thì decks.switchDeck cập nhật lại ref này
// từ record mới; ghi draft xong cho bài đang mở cũng cập nhật tại đây.
export const lastSavedAt = ref<number | null>(null)

// Id bài đang mở (đọc lười qua Pinia để tránh import vòng tròn với store/decks).
// Trả null khi decks store chưa đăng ký (trước khi app khởi tạo xong).
const getActiveDeckId = (): string | null => {
  const pinia = getActivePinia()
  const decks = pinia?.state.value.decks as { activeDeckId?: string } | undefined
  if (!decks) return null
  return decks.activeDeckId || ''
}

// Bên nhận "ghi draft xong" — decks store đăng ký 1 lần lúc mở app
// (App.vue) để đánh dấu bài đó đã lưu + hết dirty. Tách qua callback thay
// vì import decks store trực tiếp để tránh import vòng tròn autosave <-> decks.
export type DraftSavedListener = (deckId: string, updatedAt: number) => void
let draftSavedListener: DraftSavedListener | null = null
export function setDraftSavedListener(fn: DraftSavedListener | null): void {
  draftSavedListener = fn
}

// Chờ ghi (debounce) và timer theo từng bài — 2 bài sửa liên tiếp không ghi
// đè timer nhau.
interface PendingData {
  slides: Slide[]
  title: string
  theme?: SlideTheme
  master?: PPTElement[]
  masters?: Master[]
  defaultLayoutId?: string
  viewportSize?: number
  viewportRatio?: number
}
const pendingByDeck = new Map<string, PendingData>()
const timersByDeck = new Map<string, ReturnType<typeof setTimeout>>()

const writeDraft = async (deckId: string, slides: Slide[], title: string, updatedAt = Date.now(), master?: PPTElement[], masters?: Master[], defaultLayoutId?: string, theme?: SlideTheme, viewportSize?: number, viewportRatio?: number) => {
  const draft: AutosaveDraft = {
    id: deckId,
    deckId,
    slides: JSON.parse(JSON.stringify(slides)),
    title,
    updatedAt,
    theme: theme ? JSON.parse(JSON.stringify(theme)) : undefined,
    master: master ? JSON.parse(JSON.stringify(master)) : [],
    masters: masters ? JSON.parse(JSON.stringify(masters)) : [],
    defaultLayoutId: defaultLayoutId || '',
    viewportSize,
    viewportRatio,
  }
  await autosaveDb.draft.put(draft)
  const activeId = getActiveDeckId()
  if (activeId === null || activeId === deckId) lastSavedAt.value = draft.updatedAt
  draftSavedListener?.(deckId, draft.updatedAt)
}

// Ghi ngay, không debounce — dùng để ghi lại draft sau khi deleteDiscardedDB()
// đã dọn DB, và để flush trước khi chuyển/đóng tab. Giữ nguyên updatedAt gốc
// để giờ hiển thị không bị đổi.
export const saveDraftNow = async (deckId: string, slides: Slide[], title: string, updatedAt?: number, master?: PPTElement[], masters?: Master[], defaultLayoutId?: string, theme?: SlideTheme, viewportSize?: number, viewportRatio?: number) => {
  const timer = timersByDeck.get(deckId)
  if (timer) {
    clearTimeout(timer)
    timersByDeck.delete(deckId)
  }
  pendingByDeck.delete(deckId)
  try {
    await writeDraft(deckId, slides, title, updatedAt, master, masters, defaultLayoutId, theme, viewportSize, viewportRatio)
  }
  catch (err) {
    console.error('[Tự lưu] Không ghi được bản nháp:', err)
  }
}

// Tự lưu có debounce: gom các thay đổi liên tiếp thành một lần ghi. Bài
// lớn (nhiều ảnh base64) thì debounce dài hơn để không ghi liên tục.
export const saveDraft = (deckId: string, slides: Slide[], title: string, master?: PPTElement[], masters?: Master[], defaultLayoutId?: string, theme?: SlideTheme, viewportSize?: number, viewportRatio?: number) => {
  pendingByDeck.set(deckId, { slides, title, theme, master, masters, defaultLayoutId, viewportSize, viewportRatio })
  const oldTimer = timersByDeck.get(deckId)
  if (oldTimer) clearTimeout(oldTimer)
  const delay = estimateSrcChars(slides) > LARGE_DECK_SRC_CHARS ? SAVE_DEBOUNCE_LARGE_MS : SAVE_DEBOUNCE_MS
  const timer = setTimeout(async () => {
    timersByDeck.delete(deckId)
    const data = pendingByDeck.get(deckId)
    pendingByDeck.delete(deckId)
    if (!data) return
    try {
      await writeDraft(deckId, data.slides, data.title, undefined, data.master, data.masters, data.defaultLayoutId, data.theme, data.viewportSize, data.viewportRatio)
    }
    catch (err) {
      console.error('[Tự lưu] Không ghi được bản nháp:', err)
    }
  }, delay)
  timersByDeck.set(deckId, timer)
}

// Còn lần saveDraft debounce chưa ghi xong cho bài này không.
export function hasPendingDraft(deckId: string): boolean {
  return pendingByDeck.has(deckId) || timersByDeck.has(deckId)
}

// Ghi ngay lần debounce đang chờ của bài này (nếu có); không có gì chờ thì
// trả về ngay. Dùng trước khi chuyển/đóng tab.
export async function flushDraft(deckId: string): Promise<void> {
  const timer = timersByDeck.get(deckId)
  if (timer) {
    clearTimeout(timer)
    timersByDeck.delete(deckId)
  }
  const data = pendingByDeck.get(deckId)
  if (!data) return
  pendingByDeck.delete(deckId)
  try {
    await writeDraft(deckId, data.slides, data.title, undefined, data.master, data.masters, data.defaultLayoutId, data.theme, data.viewportSize, data.viewportRatio)
  }
  catch (err) {
    console.error('[Tự lưu] Không ghi được bản nháp:', err)
  }
}

// Còn lần saveDraft debounce chưa ghi xong cho bất kỳ bài nào không.
export function hasAnyPendingDraft(): boolean {
  return pendingByDeck.size > 0 || timersByDeck.size > 0
}

// Ghi ngay mọi lần debounce đang chờ của mọi bài (nếu có). Dùng khi rời trang.
export async function flushAllDrafts(): Promise<void> {
  const ids = [...pendingByDeck.keys()]
  await Promise.all(ids.map(id => flushDraft(id)))
}

// Draft cũ (chỉ có `master`, hoặc `masters` phẳng + `defaultMasterId`)
// thì migrate sang dạng cha-con; slide cũ có `masterId` thì remap sang
// `layoutId`. Draft đã đúng dạng cha-con thì migrate giữ nguyên.
const migrateDraft = (draft: AutosaveDraft): AutosaveDraft => {
  const migrated = migrateLegacyMaster(draft)
  draft.masters = migrated.masters
  draft.defaultLayoutId = migrated.defaultLayoutId
  draft.slides = remapSlidesToLayouts(draft.slides, migrated.masterIdToLayoutId, migrated.defaultLayoutId)
  return draft
}

export const loadDraft = async (deckId: string): Promise<AutosaveDraft | undefined> => {
  try {
    const draft = await autosaveDb.draft.get(deckId)
    if (!draft || !Array.isArray(draft.slides) || !draft.slides.length) return undefined
    const activeId = getActiveDeckId()
    if (activeId === null || activeId === deckId) lastSavedAt.value = draft.updatedAt
    return migrateDraft(draft)
  }
  catch (err) {
    console.error('[Tự lưu] Không đọc được bản nháp:', err)
    return undefined
  }
}

// Đọc hết draft của mọi bài (trừ draft legacy 'current' — xử lý riêng bằng
// migrateLegacyCurrentDraft). Dùng lúc khởi động để khôi phục nhiều tab.
export const loadAllDrafts = async (): Promise<AutosaveDraft[]> => {
  try {
    const rows = await autosaveDb.draft.toArray()
    const drafts: AutosaveDraft[] = []
    for (const row of rows) {
      if (!row || row.id === LEGACY_DRAFT_ID) continue
      if (!Array.isArray(row.slides) || !row.slides.length) continue
      drafts.push(migrateDraft(row))
    }
    return drafts
  }
  catch (err) {
    console.error('[Tự lưu] Không đọc được các bản nháp:', err)
    return []
  }
}

// Migrate 1 lần duy nhất sau nâng cấp: draft cũ id 'current' thành 1 deck
// mới (id nanoid, giữ nguyên title/nội dung), rồi xóa key 'current'.
// Trả undefined khi không có draft cũ. Không làm mất bài hiện tại của user.
export const migrateLegacyCurrentDraft = async (): Promise<AutosaveDraft | undefined> => {
  try {
    const legacy = await autosaveDb.draft.get(LEGACY_DRAFT_ID)
    if (!legacy) return undefined
    if (!Array.isArray(legacy.slides) || !legacy.slides.length) {
      await autosaveDb.draft.delete(LEGACY_DRAFT_ID)
      return undefined
    }
    const newId = nanoid(10)
    const migrated: AutosaveDraft = {
      ...migrateDraft({ ...legacy, id: newId, deckId: newId }),
      id: newId,
      deckId: newId,
    }
    await autosaveDb.draft.put(migrated)
    await autosaveDb.draft.delete(LEGACY_DRAFT_ID)
    return migrated
  }
  catch (err) {
    console.error('[Tự lưu] Không migrate được bản nháp cũ:', err)
    return undefined
  }
}

export const clearDraft = async (deckId?: string) => {
  // Không truyền deckId thì xóa draft của bài đang mở (tương thích caller cũ).
  const id = deckId || getActiveDeckId() || ''
  if (!id) return
  // Hủy lần lưu đang chờ (nếu có) để bản cũ không bị ghi lại sau khi xóa.
  const timer = timersByDeck.get(id)
  if (timer) {
    clearTimeout(timer)
    timersByDeck.delete(id)
  }
  pendingByDeck.delete(id)
  const activeId = getActiveDeckId()
  if (activeId === null || activeId === id) lastSavedAt.value = null
  try {
    await autosaveDb.draft.delete(id)
  }
  catch (err) {
    console.error('[Tự lưu] Không xóa được bản nháp:', err)
  }
}
