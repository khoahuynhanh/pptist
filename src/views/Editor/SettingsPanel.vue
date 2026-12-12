<!-- Panel Cài đặt (mở từ nút bánh răng trên header, kế bên Trình chiếu).
  Chứa đúng khối cài đặt trước đây nằm trong bước setup của AIPPTDialog:
  Ngôn ngữ / Phong cách / Nhà cung cấp AI / Mô hình / Ảnh minh họa /
  Key Gemini / Key Muse (Meta) / Ghi đè slide. Các giá trị AIPPT dùng
  chung qua useAIPPTSettingsStore (lưu localStorage) nên sửa ở đây thì
  dialog AIPPT dùng đúng giá trị đó; key Gemini vẫn qua
  getGeminiApiKey/setGeminiApiKey như cũ (dịch và Ảnh → Layout đọc
  chung); key Muse qua getMetaApiKey/setMetaApiKey, chỉ dùng cho các
  đường sinh chữ (dàn ý, slide, viết lại, ghi chú). -->
<template>
  <div class="settings-panel">
    <div class="setting-item">
      <div class="label">Ngôn ngữ:</div>
      <Select
        class="setting-content"
        v-model:value="language"
        :options="[
          { label: 'Tiếng Việt', value: 'Tiếng Việt' },
          { label: 'Tiếng Trung', value: '中文' },
          { label: 'Tiếng Anh', value: 'English' },
          { label: 'Tiếng Nhật', value: '日本語' },
        ]"
      />
    </div>
    <div class="setting-item">
      <div class="label">Phong cách:</div>
      <Select
        class="setting-content"
        v-model:value="style"
        :options="[
          { label: 'Chung', value: '通用' },
          { label: 'Học thuật', value: '学术风' },
          { label: 'Công sở', value: '职场风' },
          { label: 'Giáo dục', value: '教育风' },
          { label: 'Marketing', value: '营销风' },
        ]"
      />
    </div>
    <div class="setting-item">
      <div class="label">Nhà cung cấp AI:</div>
      <Select
        class="setting-content"
        v-model:value="provider"
        :options="[
          { label: 'AI miễn phí (không cần key)', value: 'free' },
          { label: 'Gemini (Google)', value: 'gemini' },
          { label: 'Muse (Meta)', value: 'muse' },
        ]"
      />
    </div>
    <div class="setting-item">
      <div class="label">Mô hình:</div>
      <Select
        class="setting-content"
        v-model:value="model"
        :options="modelOptions"
      />
    </div>
    <div class="setting-item">
      <div class="label">Ảnh minh họa:</div>
      <Select
        class="setting-content"
        v-model:value="img"
        :options="[
          { label: 'Không có', value: '' },
          { label: 'Mô phỏng kiểm tra', value: 'test' },
          { label: 'Tìm ảnh bằng AI', value: 'ai-search', disabled: true },
          { label: 'Tạo ảnh bằng AI', value: 'ai-create', disabled: true },
        ]"
      />
    </div>
    <div class="setting-item api-key" v-if="provider === 'free'">
      <div class="hint">Dùng ngay không cần key. AI miễn phí có giới hạn lượt dùng và chậm hơn key riêng; hết lượt thì đợi ít phút hoặc chuyển sang Gemini.</div>
    </div>
    <div class="setting-item api-key" v-else-if="provider === 'gemini'">
      <div class="label">Key Gemini:</div>
      <div class="api-key-row">
        <Input class="key-input" v-model:value="apiKey" type="password" placeholder="Dán key Gemini (AIza...)" />
        <Button class="btn" @click="saveApiKey()">Lưu</Button>
      </div>
      <div class="hint">Lấy key miễn phí tại <a href="https://aistudio.google.com" target="_blank" rel="noopener">aistudio.google.com</a> — key chỉ lưu trên trình duyệt của bạn.</div>
    </div>
    <div class="setting-item api-key" v-else>
      <div class="label">Key Muse (Meta):</div>
      <div class="api-key-row">
        <Input class="key-input" v-model:value="metaApiKey" type="password" placeholder="Dán key Meta (LLM_...)" />
        <Button class="btn" @click="saveMetaApiKey()">Lưu</Button>
      </div>
      <div class="hint">Lấy key tại <a href="https://dev.meta.ai" target="_blank" rel="noopener">dev.meta.ai</a> — Meta tính phí theo token dùng, key chỉ lưu trên trình duyệt của bạn.</div>
    </div>
    <div class="setting-item" v-if="!isEmptySlide">
      <Checkbox v-model:value="overwrite">Ghi đè lên các slide hiện có</Checkbox>
    </div>
  </div>
</template>

<script lang="ts" setup>
import { computed, ref, watch } from 'vue'
import { storeToRefs } from 'pinia'
import { FREE_DEFAULT_MODEL, GEMINI_DEFAULT_MODEL, META_DEFAULT_MODEL, getAIProvider, getGeminiApiKey, getMetaApiKey, setAIProvider, setGeminiApiKey, setMetaApiKey, type AIProvider } from '@/services'
import { useAIPPTSettingsStore } from '@/store'
import useSlideHandler from '@/hooks/useSlideHandler'
import message from '@/utils/message'
import Input from '@/components/Input.vue'
import Button from '@/components/Button.vue'
import Select from '@/components/Select.vue'
import Checkbox from '@/components/Checkbox.vue'

const { language, style, model, img, overwrite } = storeToRefs(useAIPPTSettingsStore())
const { isEmptySlide } = useSlideHandler()

// Panel mở lại là mount mới (Drawer unmount nội dung khi đóng) nên key
// đọc lúc mở luôn là key mới nhất, kể cả khi key vừa đổi ở chỗ khác.
const apiKey = ref(getGeminiApiKey())
const metaApiKey = ref(getMetaApiKey())
const provider = ref<AIProvider>(getAIProvider())

// Mô hình theo nhà cung cấp đang chọn: Gemini có 3 model, Muse chỉ có
// Muse Spark 1.3. Đổi nhà cung cấp thì đổi luôn model mặc định của nó,
// vì model Gemini không gọi được qua Meta API và ngược lại.
const modelOptions = computed(() => provider.value === 'free'
  ? [{ label: 'AI miễn phí (Pollinations)', value: FREE_DEFAULT_MODEL }]
  : provider.value === 'muse'
  ? [{ label: 'Muse Spark 1.3', value: META_DEFAULT_MODEL }]
  : [
    { label: 'Gemini 3.5 Flash Lite', value: 'gemini-3.5-flash-lite' },
    { label: 'Gemini 3.5 Flash', value: 'gemini-3.5-flash' },
    { label: 'Gemini Flash (mới nhất)', value: 'gemini-flash-latest' },
  ])

// Panel mở lên mà model đang lưu không thuộc nhà cung cấp đang chọn
// (VD: trước đây dùng Gemini, giờ chọn Muse) thì đổi về model mặc định.
if (provider.value === 'free' && model.value !== FREE_DEFAULT_MODEL) model.value = FREE_DEFAULT_MODEL
if (provider.value === 'muse' && !model.value.startsWith('muse-')) model.value = META_DEFAULT_MODEL
if (provider.value === 'gemini' && (model.value.startsWith('muse-') || model.value === FREE_DEFAULT_MODEL)) model.value = GEMINI_DEFAULT_MODEL

watch(provider, (next) => {
  setAIProvider(next)
  model.value = next === 'free' ? FREE_DEFAULT_MODEL : next === 'muse' ? META_DEFAULT_MODEL : GEMINI_DEFAULT_MODEL
})

const saveApiKey = () => {
  if (!apiKey.value.trim()) return message.error('Vui lòng dán key Gemini trước')
  setGeminiApiKey(apiKey.value)
  message.success('Đã lưu key Gemini')
}

const saveMetaApiKey = () => {
  if (!metaApiKey.value.trim()) return message.error('Vui lòng dán key Muse (Meta) trước')
  setMetaApiKey(metaApiKey.value)
  message.success('Đã lưu key Muse (Meta)')
}
</script>

<style lang="scss" scoped>
.settings-panel {
  padding: 8px 0 16px;
  font-size: 13px;
}
.setting-item {
  margin-bottom: 14px;

  .label {
    margin-bottom: 6px;
  }
  .setting-content {
    width: 100%;
  }
}
.api-key-row {
  display: flex;
  align-items: center;
  gap: 8px;

  .key-input {
    flex: 1;
    min-width: 0;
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
</style>
