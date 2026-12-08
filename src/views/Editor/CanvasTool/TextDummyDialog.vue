<template>
  <div class="text-dummy-dialog">
    <div class="title">Text dummy</div>
    <div class="row">
      <div class="label">Ngôn ngữ:</div>
      <RadioGroup class="control" :value="lang" @update:value="v => lang = v as DummyLang">
        <RadioButton value="vi">Tiếng Việt</RadioButton>
        <RadioButton value="ja">Tiếng Nhật</RadioButton>
      </RadioGroup>
    </div>
    <div class="row">
      <div class="label">Chủ đề:</div>
      <Select class="control" :value="topic" :options="topicOptions" @update:value="v => topic = String(v)" />
    </div>
    <div class="row">
      <div class="label">Đếm theo:</div>
      <RadioGroup class="control" :value="mode" @update:value="v => onModeChange(v as DummyCountMode)">
        <RadioButton value="sentences">Số câu</RadioButton>
        <RadioButton value="chars">Số ký tự</RadioButton>
      </RadioGroup>
    </div>
    <div class="row">
      <div class="label">Số lượng:</div>
      <NumberInput
        class="control"
        :value="count"
        :min="minCount"
        :max="maxCount"
        :step="1"
        @update:value="v => count = v"
      />
    </div>
    <div class="footer">
      <Button @click="emit('close')">Đóng</Button>
      <Button type="primary" @click="insert">Chèn</Button>
    </div>
  </div>
</template>

<script lang="ts" setup>
import { computed, ref, watch } from 'vue'
import message from '@/utils/message'
import { confirmDialog } from '@/utils/confirm'
import { loadGoogleFonts } from '@/utils/font'
import { setFontFamily } from '@/utils/translateHtml'
import { generateDummyText, escapeHtml } from '@/utils/dummyText'
import type { DummyLang, DummyCountMode } from '@/utils/dummyText'
import { VI_TOPIC_OPTIONS } from '@/utils/dummyText/vi'
import { JA_TOPIC_OPTIONS } from '@/utils/dummyText/ja'
import Button from '@/components/Button.vue'
import NumberInput from '@/components/NumberInput.vue'
import RadioButton from '@/components/RadioButton.vue'
import RadioGroup from '@/components/RadioGroup.vue'
import Select from '@/components/Select.vue'

const emit = defineEmits<{
  (event: 'close'): void
  (event: 'insert', payload: { html: string, fontName: string }): void
}>()

// Nhớ cài đặt lần trước (theo mẫu pptist_aippt_settings).
const STORAGE_KEY = 'pptist_text_dummy_settings'

interface TextDummySettings {
  lang: DummyLang
  topic: string
  mode: DummyCountMode
  count: number
}

const DEFAULTS: TextDummySettings = {
  lang: 'vi',
  topic: 'business',
  mode: 'sentences',
  count: 3,
}

const loadSettings = (): TextDummySettings => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return { ...DEFAULTS }
    const parsed = JSON.parse(raw) as Partial<TextDummySettings>
    const lang: DummyLang = parsed.lang === 'ja' ? 'ja' : 'vi'
    const mode: DummyCountMode = parsed.mode === 'chars' ? 'chars' : 'sentences'
    const count = typeof parsed.count === 'number' && parsed.count > 0 ? Math.round(parsed.count) : DEFAULTS.count
    return {
      lang,
      topic: typeof parsed.topic === 'string' && parsed.topic ? parsed.topic : DEFAULTS.topic,
      mode,
      count,
    }
  }
  catch {
    return { ...DEFAULTS }
  }
}

const initial = loadSettings()
const lang = ref<DummyLang>(initial.lang)
const topic = ref(initial.topic)
const mode = ref<DummyCountMode>(initial.mode)
const count = ref(initial.count)

watch([lang, topic, mode, count], () => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      lang: lang.value,
      topic: topic.value,
      mode: mode.value,
      count: count.value,
    }))
  }
  catch {
    // Ghi localStorage lỗi thì bỏ qua, không chặn chèn.
  }
})

const topicOptions = computed(() => (lang.value === 'ja' ? JA_TOPIC_OPTIONS : VI_TOPIC_OPTIONS))
const minCount = computed(() => (mode.value === 'sentences' ? 1 : 10))
const maxCount = computed(() => (mode.value === 'sentences' ? 50 : 5000))

// Đổi chế độ đếm thì trả số lượng về mặc định của chế độ đó.
const onModeChange = (next: DummyCountMode) => {
  mode.value = next
  count.value = next === 'sentences' ? 3 : 200
}

const insert = async () => {
  const min = minCount.value
  const max = maxCount.value
  if (!count.value || count.value < min || count.value > max) {
    message.error(mode.value === 'sentences' ? 'Nhập số câu từ 1 đến 50' : 'Nhập số ký tự từ 10 đến 5000')
    return
  }
  // Chữ quá dài có thể tràn khỏi mép dưới slide (autofit đã tắt) → hỏi trước.
  const isLong = mode.value === 'chars' ? count.value > 1000 : count.value > 20
  if (isLong) {
    const ok = await confirmDialog({
      title: 'Chèn chữ dài',
      message: 'Chữ sẽ rất dài, có thể tràn khỏi slide. Vẫn chèn?',
      confirmText: 'Vẫn chèn',
      cancelText: 'Hủy',
    })
    if (!ok) return
  }
  const fontName = lang.value === 'ja' ? 'Meiryo' : 'Roboto'
  if (lang.value === 'vi') loadGoogleFonts(['Roboto'])
  const sentences = generateDummyText({ lang: lang.value, topic: topic.value, mode: mode.value, count: count.value })
  const html = setFontFamily(sentences.map(s => `<p>${escapeHtml(s)}</p>`).join(''), fontName)
  emit('insert', { html, fontName })
}
</script>

<style lang="scss" scoped>
.text-dummy-dialog {
  width: 100%;
}
.title {
  font-size: 16px;
  font-weight: 700;
  text-transform: uppercase;
  margin-bottom: 16px;
}
.row {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 12px;
}
.label {
  width: 90px;
  flex-shrink: 0;
}
.control {
  flex: 1;
  min-width: 0;
}
.footer {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 16px;
}
</style>
