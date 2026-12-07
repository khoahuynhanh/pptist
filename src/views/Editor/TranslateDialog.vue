<template>
  <div class="translate-dialog">
    <div class="header">
      <span class="title">Dịch ngôn ngữ</span>
      <span class="subtitle">Cần key Gemini để dịch (dùng chung key với AIPPT). Nhập key một lần, các lần sau không hỏi lại.</span>
    </div>
    <div class="api-key">
      <div class="api-key-row">
        <div class="label">Key Gemini:</div>
        <Input class="key-input" v-model:value="apiKey" type="password" placeholder="Dán key Gemini (AIza...)" @enter="saveAndTranslate()" />
        <Button class="btn" type="primary" @click="saveAndTranslate()">Lưu key &amp; dịch</Button>
      </div>
      <div class="hint">Lấy key miễn phí tại <a href="https://aistudio.google.com" target="_blank" rel="noopener">aistudio.google.com</a> — key chỉ lưu trên trình duyệt của bạn.</div>
    </div>
    <div class="btns">
      <Button class="btn" @click="$emit('cancel')">Hủy</Button>
    </div>
  </div>
</template>

<script lang="ts" setup>
import { ref, onMounted } from 'vue'
import { getGeminiApiKey, setGeminiApiKey } from '@/services'
import message from '@/utils/message'
import Input from '@/components/Input.vue'
import Button from '@/components/Button.vue'

const emit = defineEmits<{
  (event: 'saved'): void
  (event: 'cancel'): void
}>()

const apiKey = ref('')

onMounted(() => {
  apiKey.value = getGeminiApiKey()
})

const saveAndTranslate = () => {
  if (!apiKey.value.trim()) return message.error('Vui lòng dán key Gemini trước')
  setGeminiApiKey(apiKey.value)
  message.success('Đã lưu key Gemini')
  emit('saved')
}
</script>

<style lang="scss" scoped>
.translate-dialog {
  .header {
    display: flex;
    flex-direction: column;
    margin-bottom: 16px;

    .title {
      font-size: 20px;
      font-weight: 700;
    }
    .subtitle {
      font-size: 13px;
      color: $textColorSecondary;
      margin-top: 4px;
    }
  }
  .api-key {
    .api-key-row {
      display: flex;
      align-items: center;

      .label {
        font-size: 13px;
        margin-right: 8px;
        white-space: nowrap;
      }
      .key-input {
        flex: 1;
        margin-right: 8px;
      }
    }
    .hint {
      font-size: 12px;
      color: $textColorSecondary;
      margin-top: 8px;
    }
  }
  .btns {
    display: flex;
    justify-content: flex-end;
    margin-top: 16px;
  }
}
</style>
