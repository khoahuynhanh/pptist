import Dexie, { type EntityTable } from 'dexie'
import type { Master, PPTElement, Slide, SlideTheme } from '@/types/slides'
import { LOCALSTORAGE_KEY_DISCARDED_DB } from '@/configs/storage'

export interface writingBoardImg {
  id: string
  dataURL: string
}

export interface Snapshot {
  id: number
  // Bài (tab) sở hữu snapshot — hoàn tác tách theo từng bài trong phiên.
  // Mọi snapshot đều có deckId (ghi kèm lúc chụp) nên query theo index
  // `deckId` trong store/snapshot.ts là đủ, không cần lọc bằng JS.
  deckId?: string
  index: number
  slides: Slide[]
  // Theme lúc chụp snapshot — undo/redo khôi phục lại theme, nếu không
  // Ctrl+Z sau khi đổi theme chỉ trả lại slide mà theme vẫn là bản mới.
  // Snapshot cũ (trước khi có trường này) không có theme thì giữ theme
  // hiện tại, không crash.
  theme?: SlideTheme
  // Dạng cũ (1 master): phần tử của master đang sửa lúc chụp snapshot, giữ lại
  // để đọc được snapshot tạo trước đợt nhiều master.
  master?: PPTElement[]
  // Dạng mới (nhiều master, cha-con).
  masters?: Master[]
  defaultLayoutId?: string
  // Tiêu đề + khổ giấy lúc chụp — undo/redo khôi phục lại, nếu không đổi
  // tên/đổi khổ giấy không hoàn tác được. Snapshot cũ không có 3 trường này
  // thì giữ giá trị hiện tại, không crash.
  title?: string
  viewportSize?: number
  viewportRatio?: number
  // Dạng phẳng cũ (nhiều master, chưa có layout con).
  defaultMasterId?: string
}

const databaseNamePrefix = 'PPTist'

// Lịch sử hoàn tác dùng DB ổn định riêng, KHÔNG đặt tên theo phiên như
// trước — theo đúng cách autosave.ts dùng 'PPTAutosaveDB': tên cố tình
// KHÔNG chứa chuỗi 'PPTist' để deleteDiscardedDB() không xóa nó, nên lịch
// sử giữ qua F5/đóng-mở app. DB theo phiên cũ vẫn được deleteDiscardedDB()
// dọn theo quy tắc cũ.
export const HISTORY_DB_NAME = 'PPTHistoryDB'

// 删除失效/过期的数据库
// 应用关闭时（关闭或刷新浏览器），会将其数据库ID记录在 localStorage 中，表示该ID指向的数据库已失效
// 当应用初始化时，检查当前所有数据库，将被记录失效的数据库删除
// 另外，距离初始化时间超过12小时的数据库也将被删除（这是为了防止出现因意外未被正确删除的库）
export const deleteDiscardedDB = async () => {
  const now = new Date().getTime()

  const localStorageDiscardedDB = localStorage.getItem(LOCALSTORAGE_KEY_DISCARDED_DB)
  const localStorageDiscardedDBList: string[] = localStorageDiscardedDB ? JSON.parse(localStorageDiscardedDB) : []

  const databaseNames = await Dexie.getDatabaseNames()
  const discardedDBNames = databaseNames.filter(name => {
    if (name.indexOf(databaseNamePrefix) === -1) return false
    
    const [prefix, id, time] = name.split('_')
    if (prefix !== databaseNamePrefix || !id || !time) return true
    if (localStorageDiscardedDBList.includes(id)) return true
    if (now - (+time) >= 1000 * 60 * 60 * 12) return true

    return false
  })

  for (const name of discardedDBNames) Dexie.delete(name)
  localStorage.removeItem(LOCALSTORAGE_KEY_DISCARDED_DB)
}

const db = new Dexie(HISTORY_DB_NAME) as Dexie & {
  snapshots: EntityTable<Snapshot, 'id'>,
  writingBoardImgs: EntityTable<writingBoardImg, 'id'>,
}

db.version(1).stores({
  // Index `deckId`: mọi thao tác lịch sử (thêm snapshot, undo/redo, nạp
  // tab) đều chỉ cần snapshot của 1 bài — trước đây không có index nên
  // mỗi lần đều `toArray()` + giải mã TOÀN BỘ snapshot (bài ~13 MB × tối
  // đa 100 bước, đo được tới ~4,5 s). DB này tạo mới mỗi phiên nên thêm
  // index ở version(1) không cần migrate.
  snapshots: '++id, deckId',
  writingBoardImgs: 'id',
})

// Dọn snapshot của các bài đã đóng (không còn trong danh sách tab mở),
// tránh DB bền phình vô hạn vì tên DB giờ ổn định, không còn bị xóa mỗi phiên.
export const deleteSnapshotsForClosedDecks = async (openDeckIds: string[]) => {
  const keep = new Set(openDeckIds)
  const deckIds = (await db.snapshots.orderBy('deckId').uniqueKeys()) as string[]
  for (const deckId of deckIds) {
    if (!keep.has(deckId)) await db.snapshots.where('deckId').equals(deckId).delete()
  }
}

export { db }