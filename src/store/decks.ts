import { defineStore } from 'pinia'
import { nanoid } from 'nanoid'
import type { Layout, Master, Slide, SlideTheme } from '@/types/slides'
import { useSlidesStore } from './slides'
import { useMainStore } from './main'
import { useSnapshotStore, type SnapshotData } from './snapshot'
import {
  flushDraft,
  hasPendingDraft,
  lastSavedAt,
  saveTabsManifest,
} from '@/utils/autosave'
import { refreshCloudStatusForDeck } from '@/services/driveCloudSave'

// Quản lý nhiều bài (tab) mở cùng lúc. slidesStore vẫn là "bài đang mở"
// duy nhất mà toàn bộ component/hook đọc — store này chỉ giữ các record
// (bản sao state của từng bài) và nạp/serialize khi chuyển tab.
export interface DeckRecord {
  id: string
  title: string
  slides: Slide[]
  theme: SlideTheme
  masters: Master[]
  defaultLayoutId: string
  viewportSize: number
  viewportRatio: number
  slideIndex: number
  editingMasterId: string
  editingLayoutId: string
  dirty: boolean
  lastSavedAt: number | null
  lastCloudSavedAt: number | null
  cloudFileId: string
  cloudFileName: string
}

export interface DeckInput {
  title?: string
  slides: Slide[]
  theme?: Partial<SlideTheme>
  masters?: Master[]
  defaultLayoutId?: string
  viewportSize?: number
  viewportRatio?: number
}

// Theme mặc định của deck trắng — giữ đồng bộ với state factory trong
// store/slides.ts (không đọc từ slidesStore để bài trắng mới không bị lây
// theme của bài đang mở).
const DEFAULT_THEME: SlideTheme = {
  themeColors: ['#5b9bd5', '#ed7d31', '#a5a5a5', '#ffc000', '#4472c4', '#70ad47'],
  fontColor: '#333',
  fontName: '',
  backgroundColor: '#fff',
  shadow: {
    h: 3,
    v: 3,
    blur: 2,
    color: '#808080',
  },
  outline: {
    width: 2,
    color: '#525252',
    style: 'solid',
  },
}
const DEFAULT_VIEWPORT_SIZE = 1280
const DEFAULT_VIEWPORT_RATIO = 0.5625
const UNTITLED_TITLE = 'Bản trình bày chưa đặt tên'

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value))

// Master mặc định của deck mới (1 master trống + 1 layout trống), giống
// state factory của slides store.
const newDefaultMaster = (): Master => {
  const masterId = nanoid(10)
  const layoutId = nanoid(10)
  return {
    id: masterId,
    name: 'Master 1',
    elements: [],
    layouts: [{ id: layoutId, name: 'Bố cục 1', elements: [] }],
  }
}

// Slide trắng: nền trắng, không phần tử, layout mặc định — đúng logic
// resetToSingleBlankSlide() của slides store.
const newBlankSlide = (layoutId: string): Slide => ({
  id: nanoid(10),
  elements: [],
  background: {
    type: 'solid',
    color: '#fff',
  },
  ...(layoutId ? { layoutId } : {}),
})

const findLayout = (masters: Master[], layoutId: string): { master: Master; layout: Layout } | null => {
  for (const master of masters) {
    const layout = (master.layouts || []).find(item => item.id === layoutId)
    if (layout) return { master, layout }
  }
  return null
}

// Phần tử của "thứ đang sửa" trong 1 record (để làm trường `master` của
// snapshot đầu tiên khi mở tab mới).
const recordMasterElements = (record: DeckRecord) => {
  const master = record.masters.find(item => item.id === record.editingMasterId)
    || record.masters.find(item => item.layouts.some(layout => layout.id === record.defaultLayoutId))
    || record.masters[0]
  if (!master) return []
  if (record.editingLayoutId) {
    const layout = master.layouts.find(item => item.id === record.editingLayoutId)
      || findLayout(record.masters, record.editingLayoutId)?.layout
    if (layout) return layout.elements
  }
  return master.elements
}

const snapshotDataFromRecord = (record: DeckRecord): SnapshotData => ({
  index: record.slideIndex,
  slides: clone(record.slides),
  theme: clone(record.theme),
  master: clone(recordMasterElements(record)),
  masters: clone(record.masters),
  defaultLayoutId: record.defaultLayoutId,
  title: record.title,
  viewportSize: record.viewportSize,
  viewportRatio: record.viewportRatio,
})

// Bài đã nạp vào slidesStore. Khác activeDeckId khi restoreDecks vừa đặt
// tab đang mở mà chưa nạp (khởi động app) — switchDeck dùng cờ này để biết
// có cần nạp lại không.
let loadedDeckId = ''

export const useDecksStore = defineStore('decks', {
  state: () => ({ decks: [] as DeckRecord[], activeDeckId: '' as string }),

  getters: {
    activeDeck(state): DeckRecord | undefined {
      return state.decks.find(deck => deck.id === state.activeDeckId)
    },
    openTabs(state): { id: string; title: string; dirty: boolean }[] {
      return state.decks.map(deck => ({ id: deck.id, title: deck.title, dirty: deck.dirty }))
    },
  },

  actions: {
    persistTabs(): void {
      saveTabsManifest(this.decks.map(deck => deck.id), this.activeDeckId)
    },

    // Nạp 1 record vào slidesStore (dùng chung cho switchDeck và App.vue
    // lúc khởi động). Thứ tự đúng như luồng nạp draft cũ trong App.vue:
    // title → theme → masters → slides → viewport → slideIndex → vị trí
    // đang sửa (chỉ khi id còn tồn tại, không thì giữ mặc định mà
    // setMasters đã đặt).
    applyDeckToSlidesStore(record: DeckRecord): void {
      const slidesStore = useSlidesStore()
      slidesStore.setTitle(record.title)
      if (record.theme) slidesStore.setTheme(clone(record.theme))
      if (record.masters.length) slidesStore.setMasters(clone(record.masters), record.defaultLayoutId)
      slidesStore.setSlides(clone(record.slides))
      slidesStore.setViewportSize(record.viewportSize)
      slidesStore.setViewportRatio(record.viewportRatio)
      const index = Math.min(record.slideIndex, Math.max(record.slides.length - 1, 0))
      slidesStore.updateSlideIndex(index)
      const layoutFound = record.editingLayoutId ? findLayout(slidesStore.masters, record.editingLayoutId) : null
      if (layoutFound) slidesStore.setEditingLayout(layoutFound.master.id, layoutFound.layout.id)
      else if (record.editingMasterId && slidesStore.masters.some(master => master.id === record.editingMasterId)) {
        slidesStore.setEditingMaster(record.editingMasterId)
      }
    },

    // Chép state hiện tại của slidesStore (bài đang mở) vào record của nó.
    serializeActiveDeck(): void {
      const record = this.activeDeck
      if (!record) return
      const slidesStore = useSlidesStore()
      record.title = slidesStore.title
      record.theme = clone(slidesStore.theme)
      record.slides = clone(slidesStore.slides)
      record.masters = clone(slidesStore.masters)
      record.defaultLayoutId = slidesStore.defaultLayoutId
      record.viewportSize = slidesStore.viewportSize
      record.viewportRatio = slidesStore.viewportRatio
      record.slideIndex = slidesStore.slideIndex
      record.editingMasterId = slidesStore.editingMasterId
      record.editingLayoutId = slidesStore.editingLayoutId || ''
    },

    // Đồng bộ CHỈ các trường rẻ (scalar) của bài đang mở vào record — dùng
    // trong $subscribe mỗi lần store đổi. Trước đây $subscribe gọi
    // serializeActiveDeck() nên mỗi lần gõ/đổi thuộc tính đều deep-copy
    // toàn bộ slides+theme+masters (~13 MB với bài ảnh lớn, đo ~33 ms).
    // Bản sao nặng (slides/theme/masters) chỉ cần lúc chuyển tab — switchDeck
    // đã gọi serializeActiveDeck() cho bài cũ trước khi nạp bài mới — còn
    // tự lưu/Drive đều đọc state live của slidesStore nên không cần record.
    syncActiveDeckMeta(): void {
      const record = this.activeDeck
      if (!record) return
      const slidesStore = useSlidesStore()
      record.title = slidesStore.title
      record.defaultLayoutId = slidesStore.defaultLayoutId
      record.viewportSize = slidesStore.viewportSize
      record.viewportRatio = slidesStore.viewportRatio
      record.slideIndex = slidesStore.slideIndex
      record.editingMasterId = slidesStore.editingMasterId
      record.editingLayoutId = slidesStore.editingLayoutId || ''
    },

    createDeck(input?: DeckInput): string {
      const masters = input?.masters?.length ? clone(input.masters) : [newDefaultMaster()]
      let defaultLayoutId = input?.defaultLayoutId || ''
      if (!findLayout(masters, defaultLayoutId)) {
        defaultLayoutId = masters[0]?.layouts[0]?.id || ''
      }
      const slides = input?.slides?.length
        ? clone(input.slides)
        : [newBlankSlide(defaultLayoutId)]
      const record: DeckRecord = {
        id: nanoid(10),
        title: input?.title ? input.title : UNTITLED_TITLE,
        slides,
        theme: input?.theme ? { ...clone(DEFAULT_THEME), ...clone(input.theme) } : clone(DEFAULT_THEME),
        masters,
        defaultLayoutId,
        viewportSize: input?.viewportSize ?? DEFAULT_VIEWPORT_SIZE,
        viewportRatio: input?.viewportRatio ?? DEFAULT_VIEWPORT_RATIO,
        slideIndex: 0,
        editingMasterId: masters[0]?.id || '',
        editingLayoutId: defaultLayoutId,
        dirty: false,
        lastSavedAt: null,
        lastCloudSavedAt: null,
        cloudFileId: '',
        cloudFileName: '',
      }
      this.decks.push(record)
      void this.switchDeck(record.id)
      return record.id
    },

    createBlankDeck(): string {
      return this.createDeck()
    },

    // Chuyển tab. QUAN TRỌNG: phần nạp bài mới chạy ĐỒNG BỘ, trước mọi
    // await — createDeck() được gọi từ useImport rồi code phía sau nó thao
    // tác ngay slidesStore (updateSlideIndex, ensureBlankLayout...), nên
    // slidesStore phải đã là bài mới khi createDeck trả về. Các việc bất
    // đồng bộ (ghi snapshot bài cũ, flush autosave, activateDeck bài mới,
    // refresh trạng thái Drive) đều chỉ chạm state riêng theo bài nên chạy
    // nền an toàn; snapshot bài cũ được chụp nội dung NGAY (đồng bộ) trước
    // khi nạp bài mới. Snapshot debounce của useHistorySnapshot nếu kịp chạy
    // sau khi chuyển tab thì đọc slidesStore lúc đó (= bài mới) nhưng chỉ
    // ghi khi nội dung khác snapshot tại cursor (onlyIfChanged) nên không
    // thêm snapshot trùng của bài mới.
    async switchDeck(id: string): Promise<void> {
      const record = this.decks.find(deck => deck.id === id)
      if (!record) return
      if (id === this.activeDeckId && loadedDeckId === id) return

      const oldId = this.activeDeckId
      if (oldId && oldId !== id) {
        const oldRecord = this.decks.find(deck => deck.id === oldId)
        if (oldRecord) {
          const snapshotStore = useSnapshotStore()
          const slidesStore = useSlidesStore()
          const oldSnapshot: SnapshotData = {
            index: slidesStore.slideIndex,
            slides: clone(slidesStore.slides),
            theme: clone(slidesStore.theme),
            master: clone(slidesStore.masterElements),
            masters: clone(slidesStore.masters),
            defaultLayoutId: slidesStore.defaultLayoutId,
            title: slidesStore.title,
            viewportSize: slidesStore.viewportSize,
            viewportRatio: slidesStore.viewportRatio,
          }
          // Ghi nền, không await để lượt nạp dưới đây chạy đồng bộ ngay.
          void snapshotStore.addSnapshotData(oldId, oldSnapshot, undefined, true).catch((err) => {
            console.error('[Tab] Không ghi được snapshot bài cũ:', err)
          })
          void this.flushDeckSave(oldId)
          this.serializeActiveDeck()
        }
      }

      // Nạp bài mới — đồng bộ, trước mọi await (xem chú thích ở trên).
      this.activeDeckId = id
      this.applyDeckToSlidesStore(record)
      loadedDeckId = id
      const mainStore = useMainStore()
      mainStore.setMasterEditState(false)
      mainStore.setActiveElementIdList([])
      this.persistTabs()
      lastSavedAt.value = record.lastSavedAt

      // Đuôi bất đồng bộ: hoàn tác + trạng thái Drive của bài mới. Snapshot
      // đầu lấy từ record (không đọc slidesStore lúc này vì user có thể đã
      // chuyển sang tab khác trong lúc chờ).
      await useSnapshotStore().activateDeck(id, snapshotDataFromRecord(record))
      refreshCloudStatusForDeck(id)
    },

    closeDeck(id: string): void {
      const index = this.decks.findIndex(deck => deck.id === id)
      if (index === -1) return
      const wasActive = id === this.activeDeckId
      this.decks.splice(index, 1)
      // CỐ TÌNH KHÔNG xóa draft autosave của bài này: draft là lưới an toàn
      // cuối cùng (tab đóng thì khỏi manifest nên mở lại app sẽ KHÔNG khôi
      // phục nó, nhưng nội dung vẫn còn trong IndexedDB thay vì bị hủy).
      // Xóa draft ở đây sẽ làm "Lưu rồi đóng" thành vô nghĩa (flush xong
      // lại xóa ngay) — quyết định này đã chốt khi ráp 2 nửa tab (03/12).
      if (!wasActive) {
        this.persistTabs()
        return
      }
      loadedDeckId = ''
      if (!this.decks.length) {
        // Không bao giờ để 0 tab: đóng tab cuối thì mở 1 bài trắng mới.
        this.createBlankDeck()
        return
      }
      const nextId = this.decks[Math.max(0, index - 1)].id
      void this.switchDeck(nextId)
    },

    renameDeck(id: string, title: string): void {
      const record = this.decks.find(deck => deck.id === id)
      if (!record) return
      const next = title || UNTITLED_TITLE
      record.title = next
      if (id === this.activeDeckId) {
        useSlidesStore().setTitle(next)
        // Đổi tên là 1 thao tác sửa: chụp snapshot ngay (chỉ khi tên thật sự
        // đổi — addSnapshot(..., true) bỏ qua khi trùng) để Ctrl+Z hoàn tác
        // được tên cũ.
        void useSnapshotStore().addSnapshot(undefined, true)
      }
      else {
        // Đổi tên tab không đang mở: chụp từ record (tên mới đã gán ở trên)
        // để lần quay lại tab vẫn hoàn tác được tên cũ. Không dùng addSnapshot()
        // vì nó đọc slidesStore (= bài đang mở khác).
        void useSnapshotStore().addSnapshotData(id, snapshotDataFromRecord(record), undefined, true)
      }
    },

    markDeckSaved(id: string, savedAt: number): void {
      const record = this.decks.find(deck => deck.id === id)
      if (!record) return
      record.lastSavedAt = savedAt
      record.dirty = false
    },

    setDeckCloudInfo(id: string, info: { fileId?: string; fileName?: string; savedAt?: number | null }): void {
      const record = this.decks.find(deck => deck.id === id)
      if (!record) return
      if (info.fileId !== undefined) record.cloudFileId = info.fileId
      if (info.fileName !== undefined) record.cloudFileName = info.fileName
      if (info.savedAt !== undefined) record.lastCloudSavedAt = info.savedAt
    },

    setDeckDirty(id: string, dirty: boolean): void {
      const record = this.decks.find(deck => deck.id === id)
      if (record) record.dirty = dirty
    },

    isDeckDirty(id: string): boolean {
      return this.decks.find(deck => deck.id === id)?.dirty ?? false
    },

    hasPendingSave(id: string): boolean {
      return hasPendingDraft(id)
    },

    flushDeckSave(id: string): Promise<void> {
      return flushDraft(id)
    },

    // Nạp các record đã khôi phục (từ App.vue lúc khởi động). Không nạp
    // vào slidesStore ở đây — App.vue gọi switchDeck ngay sau đó.
    restoreDecks(records: DeckRecord[], activeDeckId: string): void {
      this.decks = records.map(record => clone(record))
      this.activeDeckId = this.decks.some(deck => deck.id === activeDeckId)
        ? activeDeckId
        : (this.decks[0]?.id || '')
      loadedDeckId = ''
    },
  },
})
