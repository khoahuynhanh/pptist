<template>
  <template v-if="slides.length">
    <Screen v-if="screening" />
    <Editor v-else-if="_isPC" />
    <Mobile v-else />
  </template>
  <FullscreenSpin tip="Đang khởi tạo dữ liệu, vui lòng đợi ..." v-else  loading :mask="false" />
</template>

<script lang="ts" setup>
import { onMounted } from 'vue'
import { storeToRefs } from 'pinia'
import { nanoid } from 'nanoid'
import { useScreenStore, useMainStore, useSnapshotStore, useSlidesStore } from '@/store'
import { LOCALSTORAGE_KEY_DISCARDED_DB } from '@/configs/storage'
import { deleteDiscardedDB } from '@/utils/database'
import { loadDraft, saveDraft, saveDraftNow } from '@/utils/autosave'
import { migrateLegacyMaster, remapSlidesToLayouts } from '@/utils/master'
import { isPC } from '@/utils/common'

import Editor from './views/Editor/index.vue'
import Screen from './views/Screen/index.vue'
import Mobile from './views/Mobile/index.vue'
import FullscreenSpin from '@/components/FullscreenSpin.vue'

const _isPC = isPC()

const mainStore = useMainStore()
const slidesStore = useSlidesStore()
const snapshotStore = useSnapshotStore()
const screenStore = useScreenStore()
const { databaseId } = storeToRefs(mainStore)
const { slides } = storeToRefs(slidesStore)
const { screening } = storeToRefs(screenStore)

const isAudienceMode = new URLSearchParams(window.location.search).get('mode') === 'audience'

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
    if (draft) await saveDraftNow(draft.slides, draft.title, draft.updatedAt, draft.master || [], slidesStore.masters, slidesStore.defaultLayoutId)

    // Đăng ký tự lưu SAU khi nạp xong, để lần nạp đầu không tự ghi đè.
    // Mọi thay đổi sau đó (sửa tay, AIPPT, nhập file, đổi template, hoàn tác...)
    // đều đi qua store nên đều được tự lưu.
    // Lưu ý: masterElements là getter (phần tử của thứ đang sửa — layout con
    // hoặc master cha), không nằm trong state nên đọc qua slidesStore, còn
    // masters/defaultLayoutId là state.
    slidesStore.$subscribe((_mutation, state) => {
      saveDraft(state.slides, state.title, slidesStore.masterElements, state.masters, state.defaultLayoutId)
    })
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