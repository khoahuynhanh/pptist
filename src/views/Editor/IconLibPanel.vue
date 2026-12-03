<template>
  <MoveablePanel 
    class="icon-lib-panel" 
    :width="360" 
    :height="580" 
    :left="-270" 
    :top="90"
    :contentStyle="{
      overflow: 'hidden',
      display: 'flex',
      flexDirection: 'column',
    }"
    title="Thư viện icon (Iconify)" 
    @close="close()"
  >
    <div class="container" v-loading="{ state: loading, text: 'Đang tải...' }">
      <div class="tools">
        <Input class="input" v-model:value="searchWord" placeholder="Tìm icon (vd: home, user)" @enter="search()">
          <template #suffix>
            <div class="search-btn" @click="search()"><i-icon-park-outline:search /></div>
          </template>
        </Input>
        <div class="translate-hint" v-if="translatedHint">{{ translatedHint }}</div>
      </div>

      <div class="empty-tip" v-if="!loading && icons.length === 0">
        Không tìm thấy icon nào, thử từ khóa tiếng Anh khác (vd: home, user, settings)
      </div>

      <div class="icons-wrap" v-else @scroll="onScroll">
        <div
          class="icon-item"
          v-for="icon in icons"
          :key="icon.id"
          :title="`${icon.id} — ${icon.collectionName}`"
          @click="insertIcon(icon)"
        >
          <img :src="icon.previewUrl" :alt="icon.name" draggable="false">
          <div class="icon-name">{{ icon.name }}</div>
          <div class="icon-collection">{{ icon.collectionName }}</div>
        </div>
      </div>

      <div class="footer" v-if="total > icons.length">
        Đã hiện {{ icons.length }}/{{ total }} icon — cuộn xuống để tải thêm
      </div>
    </div>
  </MoveablePanel>
</template>

<script lang="ts" setup>
import { onMounted, ref } from 'vue'
import { useMainStore } from '@/store/main'
import useCreateElement from '@/hooks/useCreateElement'
import { searchIcons, fetchIconSvg, parseIconSvg, translateViQuery } from '@/utils/iconify'
import type { IconifyIconItem } from '@/utils/iconify'
import message from '@/utils/message'
import MoveablePanel from '@/components/MoveablePanel.vue'
import Input from '@/components/Input.vue'

const mainStore = useMainStore()

const { createIconElement } = useCreateElement()

// Chèn icon vào slide giữa: tải SVG từ Iconify, chuyển thành shape vector
// (phóng to không vỡ, đổi được màu fill như shape) rồi chèn
const inserting = ref(false)
const insertIcon = async (icon: IconifyIconItem) => {
  if (inserting.value) return
  inserting.value = true
  try {
    const svgText = await fetchIconSvg(icon.id)
    const parsed = parseIconSvg(svgText)
    if (!parsed) {
      message.error('Icon này chưa chèn được, thử icon khác')
      return
    }
    createIconElement(parsed)
  }
  catch {
    message.error('Không tải được icon, kiểm tra mạng rồi thử lại')
  }
  finally {
    setTimeout(() => { inserting.value = false }, 300)
  }
}

const icons = ref<IconifyIconItem[]>([])
const loading = ref(false)
const searchWord = ref('')
const translatedHint = ref('')
const start = ref(0)
const perPage = ref(48)
const total = ref(0)
const max = ref(500)

const close = () => {
  mainStore.setIconLibPanelState(false)
}

onMounted(() => {
  search('home')
})

const search = (q?: string) => {
  const raw = q || searchWord.value
  if (!raw.trim()) return message.error('Vui lòng nhập từ khóa tìm kiếm')

  const { query, hint } = translateViQuery(raw)
  translatedHint.value = hint
  loading.value = true
  start.value = 0

  searchIcons(query, start.value, perPage.value).then(ret => {
    icons.value = ret.icons
    total.value = ret.total
    loading.value = false
  }).catch(() => {
    loading.value = false
    message.error('Không tải được icon, kiểm tra mạng rồi thử lại')
  })
}

const loadMore = () => {
  if (loading.value) return
  const count = start.value + perPage.value
  if (count >= Math.min(max.value, total.value)) return

  loading.value = true
  start.value += perPage.value

  const { query } = translateViQuery(searchWord.value || 'home')
  searchIcons(query, start.value, perPage.value).then(ret => {
    icons.value = [...icons.value, ...ret.icons]
    loading.value = false
  }).catch(() => {
    start.value -= perPage.value
    loading.value = false
    message.error('Không tải được icon, kiểm tra mạng rồi thử lại')
  })
}

// Cuộn gần tới đáy lưới thì tải thêm (giống thư viện ảnh)
const onScroll = (e: Event) => {
  const el = e.target as HTMLElement
  if (el.scrollTop + el.clientHeight >= el.scrollHeight - 60) loadMore()
}
</script>

<style lang="scss" scoped>
.icon-lib-panel {
  height: 100%;
  display: flex;
  flex-direction: column;
}
.container {
  flex: 1;
  overflow: hidden;
  display: flex;
  flex-direction: column;
}
.tools {
  flex-shrink: 0;
  margin-bottom: 10px;
}
.search-btn {
  width: 24px;
  display: flex;
  justify-content: center;
  align-items: center;
  cursor: pointer;

  &:hover {
    color: $themeColor;
  }
}
.translate-hint {
  margin-top: 6px;
  font-size: 12px;
  color: $themeColor;
}
.empty-tip {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0 20px 40px;
  color: #999;
  font-size: 13px;
  text-align: center;
}
.icons-wrap {
  flex: 1;
  overflow-y: auto;
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 8px;
  align-content: start;
  padding-right: 2px;
}
.icon-item {
  border: 1px solid $borderColor;
  border-radius: $borderRadius;
  padding: 10px 4px 6px;
  display: flex;
  flex-direction: column;
  align-items: center;
  cursor: pointer;
  overflow: hidden;
  background-color: #fff;

  &:hover {
    border-color: $themeColor;
    background-color: $primarySoft;
  }

  img {
    width: 32px;
    height: 32px;
    display: block;
  }

  .icon-name {
    margin-top: 6px;
    width: 100%;
    font-size: 11px;
    line-height: 14px;
    text-align: center;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .icon-collection {
    width: 100%;
    font-size: 10px;
    line-height: 13px;
    color: #999;
    text-align: center;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
}
.footer {
  flex-shrink: 0;
  padding-top: 8px;
  font-size: 12px;
  color: #999;
  text-align: center;
}
</style>
