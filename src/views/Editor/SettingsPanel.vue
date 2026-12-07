<!-- Panel Cài đặt (mở từ nút bánh răng trên header, kế bên Trình chiếu).
  Chứa đúng khối cài đặt trước đây nằm trong bước setup của AIPPTDialog:
  Ngôn ngữ / Phong cách / Mô hình / Ảnh minh họa / Key Gemini / Ghi đè
  slide. Các giá trị AIPPT dùng chung qua useAIPPTSettingsStore (lưu
  localStorage) nên sửa ở đây thì dialog AIPPT dùng đúng giá trị đó; key
  Gemini vẫn qua getGeminiApiKey/setGeminiApiKey như cũ (dịch và
  Ảnh → Layout đọc chung). -->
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
      <div class="label">Mô hình:</div>
      <Select
        class="setting-content"
        v-model:value="model"
        :options="[
          { label: 'Gemini 3.5 Flash Lite', value: 'gemini-3.5-flash-lite' },
          { label: 'Gemini 3.5 Flash', value: 'gemini-3.5-flash' },
          { label: 'Gemini Flash (mới nhất)', value: 'gemini-flash-latest' },
        ]"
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
    <div class="setting-item api-key">
      <div class="label">Key Gemini:</div>
      <div class="api-key-row">
        <Input class="key-input" v-model:value="apiKey" type="password" placeholder="Dán key Gemini (AIza...)" />
        <Button class="btn" @click="saveApiKey()">Lưu</Button>
      </div>
      <div class="hint">Lấy key miễn phí tại <a href="https://aistudio.google.com" target="_blank" rel="noopener">aistudio.google.com</a> — key chỉ lưu trên trình duyệt của bạn.</div>
    </div>
    <div class="setting-item" v-if="!isEmptySlide">
      <Checkbox v-model:value="overwrite">Ghi đè lên các slide hiện có</Checkbox>
    </div>
  </div>
</template>

<script lang="ts" setup>
import { ref } from 'vue'
import { storeToRefs } from 'pinia'
import { getGeminiApiKey, setGeminiApiKey } from '@/services'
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

const saveApiKey = () => {
  if (!apiKey.value.trim()) return message.error('Vui lòng dán key Gemini trước')
  setGeminiApiKey(apiKey.value)
  message.success('Đã lưu key Gemini')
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
