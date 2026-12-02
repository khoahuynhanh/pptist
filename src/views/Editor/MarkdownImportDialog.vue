<template>
  <div class="markdown-import-dialog">
    <div class="header">
      <span class="title">Nhập Markdown</span>
      <span class="subtitle">Dán văn bản Markdown, mỗi tiêu đề <code>#</code> thành một slide mới</span>
    </div>

    <TextArea
      class="input"
      ref="textareaRef"
      v-model:value="text"
      :rows="12"
      :placeholder="placeholder"
    />

    <div class="hint">
      <span><code># Tiêu đề</code> = slide mới</span>
      <span><code>- Gạch đầu dòng</code></span>
      <span><code>---</code> = ngắt slide</span>
      <span>Bảng và khối code sẽ bị bỏ qua</span>
    </div>

    <div class="footer">
      <span class="sample" @click="insertSample()">Chèn ví dụ mẫu</span>
      <div class="btns">
        <span class="count" v-if="slideCount">Sẽ tạo {{ slideCount }} slide</span>
        <Button class="btn" @click="close()">Đóng</Button>
        <Button class="btn" type="primary" @click="handleImport()">Nhập slide</Button>
      </div>
    </div>
  </div>
</template>

<script lang="ts" setup>
import { computed, onMounted, ref, useTemplateRef } from 'vue'
import useImport from '@/hooks/useImport'
import { parseMarkdown } from '@/utils/markdown'
import TextArea from '@/components/TextArea.vue'
import Button from '@/components/Button.vue'
import message from '@/utils/message'

const emit = defineEmits<{
  (event: 'close'): void
}>()

const { importMarkdown } = useImport()

const text = ref('')
const textareaRef = useTemplateRef<InstanceType<typeof TextArea>>('textareaRef')

const placeholder = '# Tiêu đề slide 1\n- Gạch đầu dòng 1\n- Gạch đầu dòng 2\n\n---\n\n# Tiêu đề slide 2\n- Gạch đầu dòng 3'

const sample = '# Giới thiệu dự án\n- Mục tiêu chính\n- Phạm vi thực hiện\n\n---\n\n# Kế hoạch triển khai\n- Giai đoạn 1: chuẩn bị\n- Giai đoạn 2: thực hiện'

const slideCount = computed(() => text.value.trim() ? parseMarkdown(text.value).length : 0)

onMounted(() => {
  setTimeout(() => textareaRef.value?.focus(), 300)
})

const insertSample = () => {
  text.value = sample
  textareaRef.value?.focus()
}

const close = () => {
  emit('close')
}

const handleImport = () => {
  if (!text.value.trim()) return message.error('Hãy dán nội dung Markdown trước')
  if (importMarkdown(text.value) > 0) close()
}
</script>

<style lang="scss" scoped>
.markdown-import-dialog {
  margin: -20px;
  padding: 30px;
}
.header {
  margin-bottom: 12px;

  .title {
    font-weight: 700;
    font-size: 20px;
    margin-right: 8px;
    vertical-align: text-bottom;
    line-height: 1.1;
  }
  .subtitle {
    color: #888;
    font-size: 12px;
  }
}
.input {
  width: 100%;
  font-family: monospace;
  font-size: 13px;
  line-height: 1.6;
}
.hint {
  margin-top: 10px;
  display: flex;
  flex-wrap: wrap;
  gap: 4px 16px;
  font-size: 12px;
  color: #888;

  code {
    color: $themeColor;
    background-color: #f1f1f1;
    border-radius: $borderRadius;
    padding: 1px 4px;
  }
}
.footer {
  margin-top: 16px;
  display: flex;
  justify-content: space-between;
  align-items: center;

  .sample {
    font-size: 13px;
    color: $themeColor;
    text-decoration: underline;
    cursor: pointer;
  }
  .btns {
    display: flex;
    align-items: center;

    .count {
      font-size: 12px;
      color: #888;
      margin-right: 10px;
    }
    .btn {
      width: 100px;
      margin-left: 8px;
    }
  }
}
</style>
