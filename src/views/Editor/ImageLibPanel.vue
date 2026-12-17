<template>
  <MoveablePanel 
    class="image-lib-panel" 
    :width="360" 
    :height="580" 
    :left="-270" 
    :top="90"
    :contentStyle="{
      overflow: 'hidden',
      display: 'flex',
      flexDirection: 'column',
    }"
    title="Thư viện ảnh" 
    @close="close()"
  >
    <div class="container" v-loading="{ state: loading, text: 'Đang tải...' }">
      <div class="tabs">
        <div class="tab" :class="{ active: activeTab === 'search' }" @click="activeTab = 'search'">Tìm ảnh</div>
        <div class="tab" :class="{ active: activeTab === 'ai' }" @click="activeTab = 'ai'">Tạo ảnh AI</div>
      </div>

      <template v-if="activeTab === 'search'">
      <div class="tools">
        <Input class="input" v-model:value="searchWord" placeholder="Tìm ảnh" @enter="search()">
          <template #prefix>
            <Popover class="more-icon" trigger="click" v-model:value="orientationVisible">
              <template #content>
                <PopoverMenuItem
                  class="popover-menu-item"
                  :class="{ 'active': item.key === orientation }"
                  center
                  v-for="item in orientationOptions"
                  :key="item.key"
                  @click="setOrientation(item.key); orientationVisible = false"
                >{{ item.label }}</PopoverMenuItem>
              </template>
              <div class="search-orientation">{{ orientationMap[orientation] }} <i-icon-park-outline:down style="margin-left: 4px;" /></div>
            </Popover>
          </template>
          <template #suffix>
            <div class="search-btn" @click="search()"><i-icon-park-outline:search /></div>
          </template>
        </Input>
      </div>

      <div class="error-tip" v-if="!loading && loadError">
        {{ loadError }}
        <Button type="primary" size="small" @click="retrySearch()">Thử lại</Button>
      </div>

      <div class="empty-tip" v-else-if="!loading && imgs.length === 0">
        Không tìm thấy ảnh nào, thử từ khóa khác
      </div>
      <div class="lib-hint" v-if="!loading && imgs.length">Bấm vào ảnh để chọn trước, rồi bấm nút Chèn — ảnh sẽ vào slide và thư viện tự đóng.</div>

      <ImageWaterfallViewer 
        v-else
        class="imgs-wrap"
        :list="imgs"
        :columnSpacing="5"
        :columnWidth="160"
        @scrollToBottom="loadMore()"
      >
        <template v-slot:default="props">
          <!-- Bấm vào ảnh chỉ chọn trước (viền xanh + hiện nút Chèn), bấm Chèn
               mới chèn vào slide rồi tự đóng thư viện — trước đây bấm 1 lần
               là chèn ngay mà cửa sổ vẫn mở, dễ bấm thêm gây chèn trùng. -->
          <div class="img-item" :class="{ 'selected': selectedImg === props.src }" @click="selectedImg = props.src">
            <img loading="lazy" :src="props.src" :style="{ aspectRatio: props.width && props.height ? `${props.width} / ${props.height}` : undefined }">
            <div class="mask">
              <Button type="primary" size="small" @click.stop="insertImage(props.src)">Chèn</Button>
            </div>
          </div>
        </template>
      </ImageWaterfallViewer>
      </template>

      <div class="ai-tab" v-else>
        <TextArea v-model:value="aiPrompt" :rows="3" placeholder="Mô tả ảnh muốn tạo, VD: phong cảnh núi non lúc hoàng hôn, phong cách ảnh chụp thật" />
        <div class="ai-row">
          <div class="ai-field">
            <div class="ai-label">Mô hình:</div>
            <Select v-model:value="aiModel" :options="aiModelOptions" />
          </div>
          <div class="ai-field">
            <div class="ai-label">Tỉ lệ:</div>
            <Select v-model:value="aiAspect" :options="aiAspectOptions" />
          </div>
        </div>
        <div class="api-key">
          <div class="api-key-row">
            <div class="label">Key Gemini:</div>
            <Input class="key-input" v-model:value="aiApiKey" type="password" placeholder="Dán key Gemini (AIza...)" />
            <Button @click="saveAiApiKey()">Lưu</Button>
          </div>
          <div class="hint">Lấy key miễn phí tại <a href="https://aistudio.google.com" target="_blank" rel="noopener">aistudio.google.com</a> — key chỉ lưu trên trình duyệt của bạn.</div>
        </div>
        <Button class="gen-btn" type="primary" :disabled="aiGenerating || !aiPrompt.trim()" @click="generateAiImage()">{{ aiGenerating ? 'Đang tạo...' : 'Tạo ảnh' }}</Button>
        <div class="ai-preview" v-if="aiGenerating || aiImage">
          <div class="ai-loading" v-if="aiGenerating">Đang tạo ảnh, chờ một chút...</div>
          <template v-else>
            <img :src="aiImage" />
            <div class="ai-preview-btns">
              <Button type="primary" @click="insertAiImage()">Chèn vào slide</Button>
              <Button @click="generateAiImage()">Tạo lại</Button>
            </div>
          </template>
        </div>
      </div>
    </div>
  </MoveablePanel>
</template>

<script lang="ts" setup>
import { onMounted, ref } from 'vue'
import api, { getGeminiApiKey, setGeminiApiKey } from '@/services'
import { useMainStore } from '@/store/main'
import useCreateElement from '@/hooks/useCreateElement'
import { compressImageUrl } from '@/utils/imageCompress'
import message from '@/utils/message'
import Button from '@/components/Button.vue'
import MoveablePanel from '@/components/MoveablePanel.vue'
import ImageWaterfallViewer from '@/components/ImageWaterfallViewer.vue'
import Input from '@/components/Input.vue'
import TextArea from '@/components/TextArea.vue'
import Select from '@/components/Select.vue'
import Popover from '@/components/Popover.vue'
import PopoverMenuItem from '@/components/PopoverMenuItem.vue'

interface ImageItem {
  id: number
  width: number
  height: number
  src: string
}

type Orientation = 'landscape' | 'portrait' | 'square' | 'all'

const mainStore = useMainStore()

const { createImageElement } = useCreateElement()

// Chèn ảnh từ kho Wikimedia: props.src là thumburl 800px (ảnh gốc nhỏ hơn
// 800px thì là url gốc) — tải về nén rồi chèn; fetch/nén lỗi thì chèn thẳng
// URL gốc như cũ, không chặn user. Chèn xong tự đóng thư viện để khỏi bấm
// thêm gây chèn trùng.
const insertImage = (src: string) => {
  compressImageUrl(src).then(({ dataUrl }) => {
    createImageElement(dataUrl)
    close()
  })
}

const imgs = ref<ImageItem[]>([])
const loading = ref(false)
const orientationVisible = ref(false)
const searchWord = ref('')
// Ảnh đang được chọn trước trong thư viện (bấm ảnh chỉ chọn, chưa chèn).
const selectedImg = ref('')
const page = ref(1)
const perPage = ref(10)
const total = ref(0)
const max = ref(500)
const orientation = ref<Orientation>('all')
const loadError = ref('')
const lastQuery = ref('')
const searchSeq = ref(0)

// --- Tạo ảnh AI bằng Gemini (Nano Banana) ---
const activeTab = ref<'search' | 'ai'>(mainStore.imageLibPanelTab)
const aiPrompt = ref('')
const aiModel = ref('gemini-2.5-flash-image')
const aiAspect = ref('16:9')
const aiApiKey = ref(getGeminiApiKey())
const aiGenerating = ref(false)
const aiImage = ref('')
const aiModelOptions = [
  { label: 'Nano Banana', value: 'gemini-2.5-flash-image' },
  { label: 'Nano Banana Pro', value: 'gemini-3-pro-image' },
]
const aiAspectOptions = [
  { label: 'Ngang 16:9', value: '16:9' },
  { label: 'Vuông 1:1', value: '1:1' },
  { label: 'Dọc 9:16', value: '9:16' },
]

const saveAiApiKey = () => {
  if (!aiApiKey.value.trim()) return message.error('Vui lòng dán key Gemini trước')
  setGeminiApiKey(aiApiKey.value)
  message.success('Đã lưu key Gemini')
}

const generateAiImage = () => {
  if (!aiPrompt.value.trim()) return message.error('Vui lòng nhập mô tả ảnh')
  if (!getGeminiApiKey()) return message.error('Chưa nhập key Gemini — dán key ở mục Key Gemini rồi bấm Lưu')

  aiGenerating.value = true
  api.generateImage({
    prompt: aiPrompt.value.trim(),
    model: aiModel.value,
    aspectRatio: aiAspect.value,
  }).then((src) => {
    aiImage.value = src
    aiGenerating.value = false
  }).catch((err) => {
    aiGenerating.value = false
    message.error(getErrorMessage(err))
  })
}

// Ảnh AI chèn to hơn ảnh tìm được (tối đa 1/2 slide) vì thường là ảnh
// chính của slide; createImageElement tự căn giữa và giữ tỉ lệ.
// Chèn xong tự đóng thư viện như ảnh tìm được.
const insertAiImage = () => {
  if (!aiImage.value) return
  createImageElement(aiImage.value, 1 / 2)
  close()
}
const orientationOptions: {
  key: Orientation
  label: string
}[] = [
  { key: 'all', label: 'Tất cả' },
  { key: 'landscape', label: 'Ngang' },
  { key: 'portrait', label: 'Dọc' },
  { key: 'square', label: 'Vuông' },
]
const orientationMap: Record<string, string> = {
  'all': 'Tất cả',
  'landscape': 'Ngang',
  'portrait': 'Dọc',
  'square': 'Vuông',
}

const close = () => {
  mainStore.setImageLibPanelState(false)
}

// Lấy thông điệp lỗi để hiện toast: axios interceptor có thể reject bằng
// chuỗi (lỗi HTTP), còn fetch / lỗi khác thường reject bằng Error object
const getErrorMessage = (err: unknown): string => {
  if (typeof err === 'string' && err) return err
  if (err instanceof Error && err.message) return err.message
  return 'Không tải được ảnh, kiểm tra mạng rồi thử lại'
}

onMounted(() => {
  search('phong cảnh')
})

const search = (q?: string) => {
  const query = (q || searchWord.value).trim()
  if (!query) return message.error('Vui lòng nhập từ khóa tìm kiếm')

  loading.value = true
  loadError.value = ''
  lastQuery.value = query
  page.value = 1
  const seq = ++searchSeq.value
  selectedImg.value = ''

  api.searchImage({
    query,
    per_page: perPage.value,
    page: page.value,
    orientation: orientation.value,
  }).then(ret => {
    if (seq !== searchSeq.value) return
    imgs.value = ret.data
    total.value = ret.total

    loading.value = false
  }).catch((err) => {
    if (seq !== searchSeq.value) return
    loading.value = false
    loadError.value = getErrorMessage(err)
    message.error(getErrorMessage(err))
  })
}

const retrySearch = () => {
  if (lastQuery.value) search(lastQuery.value)
}

const setOrientation = (value: Orientation) => {
  orientation.value = value
  if (searchWord.value) search()
}

const loadMore = () => {
  if (loading.value) return
  
  const count = page.value * perPage.value
  if (count >= Math.min(max.value, total.value)) return
  
  loading.value = true
  page.value += 1
  const seq = ++searchSeq.value

  api.searchImage({
    query: lastQuery.value || searchWord.value || 'phong cảnh',
    per_page: perPage.value,
    page: page.value,
    orientation: orientation.value,
  }).then(ret => {
    if (seq !== searchSeq.value) return
    imgs.value = [...imgs.value, ...ret.data]
    loading.value = false
  }).catch((err) => {
    if (seq !== searchSeq.value) return
    page.value -= 1
    loading.value = false
    message.error(getErrorMessage(err))
  })
}
</script>

<style lang="scss" scoped>
.image-lib-panel {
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
.tabs {
  flex-shrink: 0;
  display: flex;
  gap: 4px;
  margin-bottom: 10px;
  .tab {
    flex: 1;
    text-align: center;
    padding: 7px 0;
    font-size: 13px;
    color: #666;
    background: #f5f5f5;
    border-radius: $borderRadius;
    cursor: pointer;
    &.active {
      color: #fff;
      background: $themeColor;
    }
  }
}
.ai-tab {
  flex: 1;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.ai-row {
  display: flex;
  gap: 10px;
  .ai-field {
    flex: 1;
    .ai-label {
      font-size: 12px;
      color: #999;
      margin-bottom: 4px;
    }
  }
}
.api-key {
  background: #f9f9f9;
  border-radius: $borderRadius;
  padding: 10px;
  .api-key-row {
    display: flex;
    align-items: center;
    gap: 8px;
    .label {
      flex-shrink: 0;
      font-size: 13px;
    }
    .key-input {
      flex: 1;
    }
  }
  .hint {
    margin-top: 6px;
    font-size: 12px;
    color: #999;
    a {
      color: $themeColor;
    }
  }
}
.gen-btn {
  width: 100%;
}
.ai-preview {
  img {
    width: 100%;
    border-radius: $borderRadius;
    display: block;
  }
  .ai-loading {
    padding: 24px 0;
    text-align: center;
    color: #999;
    font-size: 13px;
  }
  .ai-preview-btns {
    display: flex;
    gap: 8px;
    margin-top: 10px;
    button {
      flex: 1;
    }
  }
}
.popover-menu-item {
  &.active {
    color: $themeColor;
  }
}
.search-orientation {
  color: #999;
  padding-left: 5px;
  display: flex;
  align-items: center;
  cursor: pointer;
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
.imgs-wrap {
  flex: 1;
}
.lib-hint {
  flex-shrink: 0;
  margin-bottom: 8px;
  font-size: 12px;
  color: #999;
  line-height: 1.5;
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
.error-tip {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  padding: 0 20px 40px;
  color: #999;
  font-size: 13px;
  text-align: center;
}
.img-item {
  border-radius: $borderRadius;
  overflow: hidden;
  position: relative;
  background: #f5f5f5;
  cursor: pointer;

  &:hover .mask,
  &.selected .mask {
    display: flex;
  }

  // Ảnh đang chọn trước: viền xanh để biết ảnh nào sẽ chèn.
  &.selected {
    outline: 2px solid $themeColor;
    outline-offset: -2px;
  }

  .mask {
    display: none;
    flex-direction: column;
    justify-content: center;
    align-items: center;
    background: rgba(0, 0, 0, .25);
    @include absolute-0();
  }
}
</style>
