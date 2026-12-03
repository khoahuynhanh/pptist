import { defineStore } from 'pinia'
import type { IndexableTypeArray } from 'dexie'
import { db, type Snapshot } from '@/utils/database'
import { migrateLegacyMaster } from '@/utils/master'

import { useSlidesStore } from './slides'
import { useMainStore } from './main'

export interface ScreenState {
  snapshotCursor: number
  snapshotLength: number
}

export const useSnapshotStore = defineStore('snapshot', {
  state: (): ScreenState => ({
    snapshotCursor: -1, // 历史快照指针
    snapshotLength: 0, // 历史快照长度
  }),

  getters: {
    canUndo(state) {
      return state.snapshotCursor > 0
    },
    canRedo(state) {
      return state.snapshotCursor < state.snapshotLength - 1
    },
  },

  actions: {
    setSnapshotCursor(cursor: number) {
      this.snapshotCursor = cursor
    },
    setSnapshotLength(length: number) {
      this.snapshotLength = length
    },

    async initSnapshotDatabase() {
      const slidesStore = useSlidesStore()
  
      const newFirstSnapshot = {
        index: slidesStore.slideIndex,
        slides: JSON.parse(JSON.stringify(slidesStore.slides)),
        theme: JSON.parse(JSON.stringify(slidesStore.theme)),
        master: JSON.parse(JSON.stringify(slidesStore.masterElements)),
        masters: JSON.parse(JSON.stringify(slidesStore.masters)),
        defaultLayoutId: slidesStore.defaultLayoutId,
      }
      await db.snapshots.add(newFirstSnapshot)
      this.setSnapshotCursor(0)
      this.setSnapshotLength(1)
    },
  
    async addSnapshot(previousSlideIndex?: number) {
      const slidesStore = useSlidesStore()
      // 在调用时保存内容，避免等待上一笔写入期间文稿已经被后续操作修改。
      const snapshot = {
        index: slidesStore.slideIndex,
        slides: JSON.parse(JSON.stringify(slidesStore.slides)),
        theme: JSON.parse(JSON.stringify(slidesStore.theme)),
        master: JSON.parse(JSON.stringify(slidesStore.masterElements)),
        masters: JSON.parse(JSON.stringify(slidesStore.masters)),
        defaultLayoutId: slidesStore.defaultLayoutId,
      }

      // 新建等防抖快照与排序快照按调用顺序写入，保留两个操作之间的状态。
      await db.transaction('rw', db.snapshots, async () => {
        // 获取当前indexeddb中全部快照的ID
        const allKeys = await db.snapshots.orderBy('id').keys()
        const previousSnapshotKey = allKeys[this.snapshotCursor]

        let needDeleteKeys: IndexableTypeArray = []

        // 记录需要删除的快照ID
        // 若当前快照指针不处在最后一位，那么再添加快照时，应该将当前指针位置后面的快照全部删除，对应的实际情况是：
        // 用户撤回多次后，再进行操作（添加快照），此时原先被撤销的快照都应该被删除
        if (this.snapshotCursor >= 0 && this.snapshotCursor < allKeys.length - 1) {
          needDeleteKeys = allKeys.slice(this.snapshotCursor + 1)
        }

        // 添加新快照
        await db.snapshots.add(snapshot)

        // 计算当前快照长度，用于设置快照指针的位置（此时指针应该处在最后一位，即：快照长度 - 1）
        let snapshotLength = allKeys.length - needDeleteKeys.length + 1

        // 快照数量超过长度限制时，应该将头部多余的快照删除
        const snapshotLengthLimit = 100
        if (snapshotLength > snapshotLengthLimit) {
          needDeleteKeys.push(allKeys[0])
          snapshotLength--
        }

        // 快照数大于1时，需要保证撤回操作后维持页面焦点不变：也就是将倒数第二个快照对应的索引设置为当前页的索引
        // https://github.com/pipipi-pikachu/PPTist/issues/27
        if (previousSnapshotKey !== undefined) {
          await db.snapshots.update(previousSnapshotKey as number, { index: previousSlideIndex ?? snapshot.index })
        }

        await db.snapshots.bulkDelete(needDeleteKeys as number[])

        this.setSnapshotCursor(snapshotLength - 1)
        this.setSnapshotLength(snapshotLength)
      })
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
      if (this.snapshotCursor <= 0) return

      const slidesStore = useSlidesStore()
      const mainStore = useMainStore()
  
      const snapshotCursor = this.snapshotCursor - 1
      const snapshots: Snapshot[] = await db.snapshots.orderBy('id').toArray()
      const snapshot = snapshots[snapshotCursor]
      const { index, slides } = snapshot
  
      const slideIndex = index > slides.length - 1 ? slides.length - 1 : index
  
      this.restoreMastersFromSnapshot(snapshot)
      if (snapshot.theme) slidesStore.setTheme(snapshot.theme)
      slidesStore.setSlides(slides)
      slidesStore.updateSlideIndex(slideIndex)
      this.setSnapshotCursor(snapshotCursor)
      mainStore.setActiveElementIdList([])
    },
  
    async reDo() {
      if (this.snapshotCursor >= this.snapshotLength - 1) return

      const slidesStore = useSlidesStore()
      const mainStore = useMainStore()
  
      const snapshotCursor = this.snapshotCursor + 1
      const snapshots: Snapshot[] = await db.snapshots.orderBy('id').toArray()
      const snapshot = snapshots[snapshotCursor]
      const { index, slides } = snapshot
  
      const slideIndex = index > slides.length - 1 ? slides.length - 1 : index
  
      this.restoreMastersFromSnapshot(snapshot)
      if (snapshot.theme) slidesStore.setTheme(snapshot.theme)
      slidesStore.setSlides(slides)
      slidesStore.updateSlideIndex(slideIndex)
      this.setSnapshotCursor(snapshotCursor)
      mainStore.setActiveElementIdList([])
    },
  },
})