import { defineStore, getActivePinia } from 'pinia'
import type { IndexableTypeArray } from 'dexie'
import { db, type Snapshot } from '@/utils/database'
import { migrateLegacyMaster } from '@/utils/master'

import { useSlidesStore } from './slides'
import { useMainStore } from './main'

// Lịch sử hoàn tác tách theo từng bài (tab): cursor/length giữ riêng theo
// deckId. DB snapshot dùng tên ổn định (PPTHistoryDB, xem utils/database.ts)
// nên lịch sử giữ qua F5/đóng-mở app — activateDeck() nạp lại cursor/length
// từ số snapshot đã lưu của bài.
export interface ScreenState {
  snapshotCursors: Record<string, number>
  snapshotLengths: Record<string, number>
}

// Bài đang mở (đọc lười qua Pinia để tránh import vòng tròn với store/decks:
// snapshot.ts không import decks.ts, decks.ts import snapshot store).
const getActiveDeckId = (): string => {
  const pinia = getActivePinia()
  return (pinia?.state.value.decks?.activeDeckId as string) || ''
}

// Ghi snapshot nối tiếp nhau qua một chuỗi duy nhất: addSnapshot() ghi
// Dexie bất đồng bộ. Nếu 2 lần ghi chạy chồng nhau, lần sau đọc cursor cũ
// (đọc NGOÀI transaction) rồi xóa nhầm snapshot vừa ghi; và undo chạy trong
// lúc ghi dở sẽ đọc cursor cũ, khôi phục sai snapshot (nhảy slide, sót thay
// đổi — VD đổi màu đồng loạt 1 setSlides + 1 snapshot vẫn phải hoàn tác 3
// lần). Mọi lần ghi (addSnapshot/addSnapshotData) xếp hàng qua chuỗi này;
// undo/redo chờ chuỗi xong mới đọc cursor (awaitSnapshotWrites).
let snapshotWriteChain: Promise<void> = Promise.resolve()
const queueSnapshotWrite = <T>(run: () => Promise<T>): Promise<T> => {
  const chained = snapshotWriteChain.then(run)
  snapshotWriteChain = chained.then(() => undefined, () => undefined)
  return chained
}

export interface SnapshotData {
  index: number
  slides: Snapshot['slides']
  // 4 truong nay optional trong Snapshot (database.ts) vi snapshot cu co
  // the khong co — SnapshotData phai khop de Snapshot doc tu Dexie truyen
  // duoc vao isSameSnapshotContent (dong 155), neu khong vue-tsc loi
  // TS2345 va build deploy gay.
  theme?: Snapshot['theme']
  master?: Snapshot['master']
  masters?: Snapshot['masters']
  defaultLayoutId?: Snapshot['defaultLayoutId']
  title?: Snapshot['title']
  viewportSize?: Snapshot['viewportSize']
  viewportRatio?: Snapshot['viewportRatio']
}

const buildSnapshotDataFromSlidesStore = (): SnapshotData => {
  const slidesStore = useSlidesStore()
  return {
    index: slidesStore.slideIndex,
    slides: JSON.parse(JSON.stringify(slidesStore.slides)),
    theme: JSON.parse(JSON.stringify(slidesStore.theme)),
    master: JSON.parse(JSON.stringify(slidesStore.masterElements)),
    masters: JSON.parse(JSON.stringify(slidesStore.masters)),
    defaultLayoutId: slidesStore.defaultLayoutId,
    title: slidesStore.title,
    viewportSize: slidesStore.viewportSize,
    viewportRatio: slidesStore.viewportRatio,
  }
}

const isSameSnapshotContent = (a: SnapshotData, b: SnapshotData): boolean => {
  return a.title === b.title
    && a.viewportSize === b.viewportSize
    && a.viewportRatio === b.viewportRatio
    && a.defaultLayoutId === b.defaultLayoutId
    && JSON.stringify(a.slides) === JSON.stringify(b.slides)
    && JSON.stringify(a.theme) === JSON.stringify(b.theme)
    && JSON.stringify(a.master) === JSON.stringify(b.master)
    && JSON.stringify(a.masters) === JSON.stringify(b.masters)
}

export const useSnapshotStore = defineStore('snapshot', {
  state: (): ScreenState => ({
    snapshotCursors: {}, // 历史快照指针，theo từng bài
    snapshotLengths: {}, // 历史快照长度，theo từng bài
  }),

  getters: {
    canUndo(state) {
      const deckId = getActiveDeckId()
      return (state.snapshotCursors[deckId] ?? -1) > 0
    },
    canRedo(state) {
      const deckId = getActiveDeckId()
      return (state.snapshotCursors[deckId] ?? -1) < (state.snapshotLengths[deckId] ?? 0) - 1
    },
  },

  actions: {
    setSnapshotCursor(cursor: number) {
      const deckId = getActiveDeckId()
      if (deckId) this.snapshotCursors[deckId] = cursor
    },
    setSnapshotLength(length: number) {
      const deckId = getActiveDeckId()
      if (deckId) this.snapshotLengths[deckId] = length
    },

    // Nạp lại cursor/length cho 1 bài từ Dexie (cursor = snapshot cuối của
    // bài đó). Bài chưa có snapshot nào thì tạo snapshot đầu — từ dữ liệu
    // truyền vào (switchDeck chụp từ record của bài mới), hoặc từ state
    // hiện tại của slidesStore khi không truyền (khởi động app: slidesStore
    // lúc này đã là bài đang mở).
    async activateDeck(deckId: string, firstSnapshot?: SnapshotData) {
      if (!deckId) return
      // Chỉ đếm snapshot của bài này qua index `deckId` — không tải body
      // snapshot (mỗi cái có thể ~13 MB với bài ảnh lớn).
      const count = await db.snapshots.where('deckId').equals(deckId).count()
      if (count) {
        this.snapshotCursors[deckId] = count - 1
        this.snapshotLengths[deckId] = count
        return
      }
      const data = firstSnapshot ?? buildSnapshotDataFromSlidesStore()
      await db.snapshots.add({ ...data, deckId })
      this.snapshotCursors[deckId] = 0
      this.snapshotLengths[deckId] = 1
    },

    async initSnapshotDatabase() {
      await this.activateDeck(getActiveDeckId())
    },

    // Ghi 1 snapshot cho 1 bài cụ thể (không nhất thiết là bài đang mở):
    // dùng khi chuyển tab — chụp nội dung bài cũ TRƯỚC khi nạp bài mới,
    // ghi nền bằng cursor riêng của bài cũ nên không đụng activateDeck
    // của bài mới đang chạy song song.
    async addSnapshotData(deckId: string, data: SnapshotData, previousSlideIndex?: number, onlyIfChanged = false) {
      // Chạy nối tiếp sau lần ghi trước (nếu có): cursor đọc ở đầu hàm lúc
      // này đã là mới nhất vì lần ghi trước đã commit xong, nên không xóa
      // nhầm snapshot vừa ghi.
      return queueSnapshotWrite(async () => {
      if (!deckId) return
      const cursor = this.snapshotCursors[deckId] ?? -1

      // 新建等防抖快照与排序快照按调用顺序写入，保留两个操作之间的状态。
      await db.transaction('rw', db.snapshots, async () => {
        // Chỉ lấy KHÓA CHÍNH (id) snapshot của bài này qua index `deckId` —
        // không tải body snapshot (mỗi cái có thể ~13 MB). Trước đây toArray() +
        // giải mã toàn bộ lịch sử mỗi lần chụp, đo được tới ~4,5 s.
        // CẨN THẬN: `.keys()` trên query theo index chỉ trả về GIÁ TRỊ INDEX
        // (chuỗi deckId), không phải khóa chính — phải dùng `.primaryKeys()`
        // mới ra id số để update/get/bulkDelete được (dùng `.keys()` thì
        // undo/redo lặng lẽ không làm gì vì get(deckId-string) ra undefined).
        const ownKeys = (await db.snapshots.where('deckId').equals(deckId).primaryKeys()) as number[]
        const previousSnapshotKey = ownKeys[cursor]

        if (onlyIfChanged && cursor >= 0 && previousSnapshotKey !== undefined) {
          const prevSnapshot = await db.snapshots.get(previousSnapshotKey)
          if (prevSnapshot && isSameSnapshotContent(prevSnapshot, data)) {
            await db.snapshots.update(previousSnapshotKey, { index: previousSlideIndex ?? data.index })
            return
          }
        }

        let needDeleteKeys: IndexableTypeArray = []

        // 记录需要删除的快照ID
        // 若当前快照指针不处在最后一位，那么再添加快照时，应该将当前指针位置后面的快照全部删除，对应的实际情况是：
        // 用户撤回多次后，再进行操作（添加快照），此时原先被撤销的快照都应该被删除
        if (cursor >= 0 && cursor < ownKeys.length - 1) {
          needDeleteKeys = ownKeys.slice(cursor + 1)
        }

        // 添加新快照
        await db.snapshots.add({ ...data, deckId })

        // 计算当前快照长度，用于设置快照指针的位置（此时指针应该处在最后一位，即：快照长度 - 1）
        let snapshotLength = ownKeys.length - needDeleteKeys.length + 1

        // 快照数量超过长度限制时，应该将头部多余的快照删除
        const snapshotLengthLimit = 100
        if (snapshotLength > snapshotLengthLimit) {
          needDeleteKeys.push(ownKeys[0])
          snapshotLength--
        }

        // 快照数大于1时，需要保证撤回操作后维持页面焦点不变：也就是将倒数第二个快照对应的索引设置为当前页的索引
        // https://github.com/pipipi-pikachu/PPTist/issues/27
        if (previousSnapshotKey !== undefined) {
          await db.snapshots.update(previousSnapshotKey as number, { index: previousSlideIndex ?? data.index })
        }

        await db.snapshots.bulkDelete(needDeleteKeys as number[])

        this.snapshotCursors[deckId] = snapshotLength - 1
        this.snapshotLengths[deckId] = snapshotLength
      })
      })
    },

    // Chờ mọi lần ghi snapshot đang chạy xong (undo/redo gọi trước khi đọc
    // cursor, qua flushHistorySnapshots): nếu không, undo đọc cursor cũ và
    // khôi phục sai snapshot.
    async awaitSnapshotWrites() {
      await snapshotWriteChain
    },

    async addSnapshot(previousSlideIndex?: number, onlyIfChanged = false) {
      // 在调用时保存内容，避免等待上一笔写入期间文稿已经被后续操作修改。
      const data = buildSnapshotDataFromSlidesStore()
      await this.addSnapshotData(getActiveDeckId(), data, previousSlideIndex, onlyIfChanged)
    },

    // Chụp bù 1 snapshot nếu nội dung đã đổi so với snapshot tại cursor
    // (vd lần sửa cuối trước khi đóng trang chưa kịp qua debounce) — gọi
    // lúc khởi động sau khi nạp bài đang mở, để lần Ctrl+Z đầu sau khi
    // mở lại không hoàn tác thừa 1 bước.
    async addSnapshotIfChanged() {
      const data = buildSnapshotDataFromSlidesStore()
      await this.addSnapshotData(getActiveDeckId(), data, undefined, true)
    },

    // Khôi phục masters từ snapshot vào store: snapshot mới có `masters`
    // (cha-con), snapshot phẳng cũ có `masters` không layouts + `defaultMasterId`,
    // snapshot rất cũ chỉ có `master` (mảng phần tử của 1 master) — tất cả
    // đều qua migrateLegacyMaster; snapshot không có gì thì giữ masters hiện
    // tại, không crash. Slide cũ có `masterId` trong snapshot được đổi sang
    // `layoutId` khi setSlides chạy sau đó (nhờ map migrate của setMasters).
    // Khôi phục masters TRƯỚC setSlides để slide chưa có layoutId được gán
    // đúng layout mặc định của snapshot đó.
    restoreMastersFromSnapshot(snapshot: Snapshot) {
      const slidesStore = useSlidesStore()
      const migrated = migrateLegacyMaster(snapshot)
      if (migrated.masters.length) {
        slidesStore.setMasters(migrated.masters, migrated.defaultLayoutId)
      }
      // editingMasterId/editingLayoutId trỏ tới master/layout không còn sau
      // khi khôi phục thì về layout mặc định.
      if (slidesStore.masters.length) {
        const editingMasterExists = slidesStore.masters.some(master => master.id === slidesStore.editingMasterId)
        const editingLayoutExists = !slidesStore.editingLayoutId ||
          slidesStore.masters.some(master => master.layouts.some(layout => layout.id === slidesStore.editingLayoutId))
        if (!editingMasterExists || !editingLayoutExists) {
          const def = slidesStore.defaultLayout
          if (def) slidesStore.setEditingLayout(def.master.id, def.layout.id)
          else if (slidesStore.defaultMaster) slidesStore.setEditingMaster(slidesStore.defaultMaster.id)
        }
      }
    },

    async unDo() {
      const deckId = getActiveDeckId()
      const cursor = this.snapshotCursors[deckId] ?? -1
      if (cursor <= 0) return

      const slidesStore = useSlidesStore()
      const mainStore = useMainStore()

      const snapshotCursor = cursor - 1
      // Chỉ lấy khóa chính rồi đọc đúng 1 snapshot cần khôi phục — không tải
      // toàn bộ lịch sử như trước. Phải là `.primaryKeys()`: `.keys()` trên
      // query theo index `deckId` chỉ trả về chuỗi deckId, get() ra undefined.
      const keys = (await db.snapshots.where('deckId').equals(deckId).primaryKeys()) as number[]
      const snapshot = await db.snapshots.get(keys[snapshotCursor])
      if (!snapshot) return
      const { index, slides } = snapshot

      const slideIndex = index > slides.length - 1 ? slides.length - 1 : index

      this.restoreMastersFromSnapshot(snapshot)
      if (snapshot.theme) slidesStore.setTheme(snapshot.theme)
      slidesStore.setSlides(slides)
      // Khôi phục tiêu đề + khổ giấy của snapshot này (snapshot cũ không có
      // 3 trường này thì giữ nguyên giá trị hiện tại, không crash).
      if (snapshot.title !== undefined) slidesStore.setTitle(snapshot.title)
      if (snapshot.viewportSize !== undefined) slidesStore.setViewportSize(snapshot.viewportSize)
      if (snapshot.viewportRatio !== undefined) slidesStore.setViewportRatio(snapshot.viewportRatio)
      slidesStore.updateSlideIndex(slideIndex)
      this.snapshotCursors[deckId] = snapshotCursor
      mainStore.setActiveElementIdList([])
    },

    async reDo() {
      const deckId = getActiveDeckId()
      const cursor = this.snapshotCursors[deckId] ?? -1
      const length = this.snapshotLengths[deckId] ?? 0
      if (cursor >= length - 1) return

      const slidesStore = useSlidesStore()
      const mainStore = useMainStore()

      const snapshotCursor = cursor + 1
      // Chỉ lấy khóa chính rồi đọc đúng 1 snapshot cần khôi phục — không tải
      // toàn bộ lịch sử như trước. Phải là `.primaryKeys()`: `.keys()` trên
      // query theo index `deckId` chỉ trả về chuỗi deckId, get() ra undefined.
      const keys = (await db.snapshots.where('deckId').equals(deckId).primaryKeys()) as number[]
      const snapshot = await db.snapshots.get(keys[snapshotCursor])
      if (!snapshot) return
      const { index, slides } = snapshot

      const slideIndex = index > slides.length - 1 ? slides.length - 1 : index

      this.restoreMastersFromSnapshot(snapshot)
      if (snapshot.theme) slidesStore.setTheme(snapshot.theme)
      slidesStore.setSlides(slides)
      // Khôi phục tiêu đề + khổ giấy của snapshot này (snapshot cũ không có
      // 3 trường này thì giữ nguyên giá trị hiện tại, không crash).
      if (snapshot.title !== undefined) slidesStore.setTitle(snapshot.title)
      if (snapshot.viewportSize !== undefined) slidesStore.setViewportSize(snapshot.viewportSize)
      if (snapshot.viewportRatio !== undefined) slidesStore.setViewportRatio(snapshot.viewportRatio)
      slidesStore.updateSlideIndex(slideIndex)
      this.snapshotCursors[deckId] = snapshotCursor
      mainStore.setActiveElementIdList([])
    },
  },
})
