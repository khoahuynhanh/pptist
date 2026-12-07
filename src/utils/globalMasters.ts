// Thư viện Slide Master CHUNG cho mọi bài (dùng được cho tất cả các bài
// PPT mở trong PPTist, bền qua F5/đóng-mở app).
//
// Lưu trong cùng DB tự lưu 'PPTAutosaveDB' (store `globalMasters`, xem
// utils/autosave.ts version 2) — tên DB cố tình KHÔNG chứa 'PPTist' nên
// deleteDiscardedDB() không xóa nó. Mọi thay đổi thư viện ghi xuống
// IndexedDB ngay khi xảy ra, không chờ autosave của bài.
//
// Quy ước:
// - Mỗi mục thư viện key = id của master gốc. Master sửa trong bài thì bản
//   trong thư viện cập nhật theo id (so nội dung, giống hệt thì bỏ qua để
//   không ghi thừa và không làm mới updatedAt vô ích).
// - "Dùng cho bài này" sao chép sâu master sang bài đang mở với id MỚI cho
//   master và từng layout (cloneMasterWithNewIds) — bài giữ bản sao riêng,
//   sửa thư viện không đổi bài đã sao chép, và ngược lại.
// - "Xóa khỏi thư viện" chỉ xóa mục thư viện; các bài đã sao chép giữ nguyên.

import { ref } from 'vue'
import { nanoid } from 'nanoid'
import type { Master } from '@/types/slides'
import { autosaveDb } from '@/utils/autosave'

// Một mục trong thư viện chung.
export interface LibraryMaster {
  // Id gốc của master (dùng làm key để cập nhật khi master đổi trong bài).
  id: string
  name: string
  elements: Master['elements']
  layouts: Master['layouts']
  // Tên bài nơi master được thu thập/sửa lần cuối (chỉ để hiển thị).
  sourceDeck: string
  updatedAt: number
}

// Danh sách thư viện (reactive, UI đọc trực tiếp). Nạp 1 lần lúc khởi động
// app bằng loadGlobalMasters(); mọi lần ghi/xóa đều cập nhật ref này.
export const libraryMasters = ref<LibraryMaster[]>([])

const cloneJson = <T>(value: T): T => JSON.parse(JSON.stringify(value ?? null)) as T

const toEntry = (master: Master, sourceDeck: string, updatedAt: number): LibraryMaster => ({
  id: master.id,
  name: master.name,
  elements: cloneJson(master.elements || []),
  layouts: cloneJson(master.layouts || []),
  sourceDeck: sourceDeck || '',
  updatedAt,
})

// Chữ ký nội dung (tên + phần tử + layout) — giống hệt thì không ghi lại.
const contentKey = (entry: Pick<LibraryMaster, 'name' | 'elements' | 'layouts'>): string =>
  JSON.stringify([entry.name, entry.elements, entry.layouts])

// Nạp toàn bộ thư viện từ IndexedDB (mới nhất lên đầu).
export const loadGlobalMasters = async (): Promise<void> => {
  try {
    const rows = await autosaveDb.globalMasters.toArray()
    libraryMasters.value = rows.sort((a, b) => b.updatedAt - a.updatedAt)
  }
  catch (err) {
    console.error('[Thư viện Master] Không đọc được thư viện chung:', err)
    libraryMasters.value = []
  }
}

const upsertEntryInRef = (entry: LibraryMaster): void => {
  const index = libraryMasters.value.findIndex(item => item.id === entry.id)
  if (index === -1) libraryMasters.value = [entry, ...libraryMasters.value]
  else {
    const next = [...libraryMasters.value]
    next[index] = entry
    libraryMasters.value = next
  }
  libraryMasters.value = [...libraryMasters.value].sort((a, b) => b.updatedAt - a.updatedAt)
}

// Ghi/cập nhật 1 master vào thư viện (ghi ngay).
// Chỉ gọi khi người dùng bấm nút Save trong chế độ Slide Master — mọi
// đường tự thu thập (nạp bài, chuyển tab, hoàn tác, sửa master...) đều
// KHÔNG ghi vào thư viện nữa, nên đóng mà chưa Save thì không thêm gì.
// - ifNewerThan: chỉ ghi đè khi bản trong thư viện không mới hơn mốc này
//   (dùng lúc khởi động: draft cũ không được đè bản thư viện mới hơn nó).
// Trả về true nếu đã ghi thật, false nếu bỏ qua (nội dung giống hệt / lỗi)
// để nút Save phân biệt "Đã lưu" với "Không có gì mới để lưu".
export const syncMasterToLibrary = async (master: Master, sourceDeck: string, ifNewerThan?: number): Promise<boolean> => {
  if (!master || !master.id) return false
  try {
    const existing = await autosaveDb.globalMasters.get(master.id)
    if (existing && typeof ifNewerThan === 'number' && existing.updatedAt > ifNewerThan) return false
    const next = toEntry(master, sourceDeck, Date.now())
    if (existing && contentKey(existing) === contentKey(next)) return false
    await autosaveDb.globalMasters.put(next)
    upsertEntryInRef(next)
    return true
  }
  catch (err) {
    console.error('[Thư viện Master] Không ghi được vào thư viện chung:', err)
    return false
  }
}

// Ghi/cập nhật nhiều master vào thư viện (dùng khi nạp bài / nhập file).
export const syncMastersToLibrary = async (masters: Master[], sourceDeck: string, ifNewerThan?: number): Promise<void> => {
  if (!masters || !masters.length) return
  for (const master of masters) {
    await syncMasterToLibrary(master, sourceDeck, ifNewerThan)
  }
}

// Ghi debounce cho thao tác sửa phần tử master tần suất cao (gõ/kéo trong
// chế độ sửa master): gom thành 1 lần ghi sau khi ngừng sửa 600ms.
let pendingTimer: ReturnType<typeof setTimeout> | null = null
let pendingMaster: Master | null = null
let pendingSourceDeck = ''
export const scheduleMasterSync = (master: Master, sourceDeck: string): void => {
  if (!master || !master.id) return
  pendingMaster = cloneJson(master)
  pendingSourceDeck = sourceDeck
  if (pendingTimer) clearTimeout(pendingTimer)
  pendingTimer = setTimeout(() => {
    pendingTimer = null
    const target = pendingMaster
    pendingMaster = null
    if (target) void syncMasterToLibrary(target, pendingSourceDeck)
  }, 600)
}

// Xóa 1 mục khỏi thư viện chung (chỉ xóa thư viện, bài đã sao chép giữ nguyên).
export const removeLibraryMaster = async (id: string): Promise<void> => {
  if (!id) return
  try {
    await autosaveDb.globalMasters.delete(id)
    libraryMasters.value = libraryMasters.value.filter(item => item.id !== id)
  }
  catch (err) {
    console.error('[Thư viện Master] Không xóa được khỏi thư viện chung:', err)
  }
}

// Sao chép sâu 1 master (kể cả mục thư viện) với id MỚI cho master và từng
// layout con — dùng khi "Dùng cho bài này" để bản sao không đụng id với
// master gốc hay master sẵn có trong bài. Hàm thuần, kiểm bằng test Node.
export const cloneMasterWithNewIds = (master: Master): Master => {
  const cloned = cloneJson(master)
  cloned.id = nanoid(10)
  cloned.layouts = (cloned.layouts || []).map(layout => ({
    ...layout,
    id: nanoid(10),
  }))
  return cloned
}
