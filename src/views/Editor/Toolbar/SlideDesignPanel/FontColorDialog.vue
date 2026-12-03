<template>
  <div class="font-color-dialog">
    <div class="title">Đổi font & màu toàn bài</div>
    <div class="desc">Đổi phông chữ và màu chủ đạo của tất cả slide trong một lần bấm. Bố cục giữ nguyên, một lần Ctrl+Z là hoàn tác.</div>

    <div class="row">
      <div class="label">Phông chữ mới:</div>
      <Select
        style="flex: 1;"
        :value="newFont"
        search
        searchLabel="Tìm phông chữ"
        :options="FONTS"
        @update:value="value => newFont = value as string"
      />
    </div>

    <div class="row">
      <div class="label">Màu cần thay:</div>
      <Select
        v-if="accentOptions.length"
        style="flex: 1; margin-right: 8px;"
        :value="sourceColor"
        :options="accentOptions"
        @update:value="value => pickSourceColor(value as string)"
      />
      <div v-else class="no-accent">Chưa thấy màu nhấn</div>
      <Popover trigger="click">
        <template #content>
          <ColorPicker
            :modelValue="sourceColor || '#808080'"
            @update:modelValue="value => pickSourceColor(value)"
          />
        </template>
        <ColorButton :color="sourceColor || '#cccccc'" />
      </Popover>
    </div>
    <div class="hint" v-if="!accentOptions.length">Không tìm thấy màu nhấn rõ rệt trong bài — bấm ô màu để chọn tay màu cần thay.</div>

    <div class="row">
      <div class="label">Màu mới:</div>
      <Popover trigger="click" style="flex: 1;">
        <template #content>
          <ColorPicker
            :modelValue="newColor"
            @update:modelValue="value => newColor = value"
          />
        </template>
        <ColorButton :color="newColor" />
      </Popover>
    </div>

    <div class="info">{{ previewText }}</div>

    <Button class="btn" type="primary" :disabled="!canApply" @click="apply()">Áp dụng cho toàn bài</Button>
    <Button class="btn" @click="emit('close')">Hủy</Button>
  </div>
</template>

<script lang="ts" setup>
import { computed, onMounted, ref } from 'vue'
import tinycolor from 'tinycolor2'
import { storeToRefs } from 'pinia'
import { useSlidesStore } from '@/store'
import { FONTS } from '@/configs/font'
import useFontColorReplace from '@/hooks/useFontColorReplace'
import message from '@/utils/message'
import Popover from '@/components/Popover.vue'
import ColorPicker from '@/components/ColorPicker/index.vue'
import ColorButton from '@/components/ColorButton.vue'
import Button from '@/components/Button.vue'
import Select from '@/components/Select.vue'

const emit = defineEmits<{
  (event: 'close'): void
}>()

const slidesStore = useSlidesStore()
const { theme } = storeToRefs(slidesStore)
const { analyzeDeck, countColorUsage, applyFontAndColor } = useFontColorReplace()

const newFont = ref('')
const sourceColor = ref('')
const newColor = ref('#2563EB')
const textCount = ref(0)
const accentOptions = ref<{ label: string, value: string }[]>([])

onMounted(() => {
  const stats = analyzeDeck()
  textCount.value = stats.textCount
  accentOptions.value = stats.accentColors.map(c => ({
    label: tinycolor(c).toHexString(),
    value: c,
  }))
  // Mặc định: font dùng nhiều nhất, màu nhấn dùng nhiều nhất
  newFont.value = stats.fontNames[0] ?? theme.value.fontName
  sourceColor.value = stats.accentColors[0] ?? ''
  // Màu mới mặc định = màu nhấn đang dùng (chỉ đổi font thì giữ nguyên màu)
  newColor.value = sourceColor.value ? tinycolor(sourceColor.value).toHexString() : '#2563EB'
})

// Chọn màu cần thay (từ danh sách gợi ý hoặc chọn tay): chuẩn hoá về rgb để so khớp,
// màu chọn tay chưa có trong danh sách thì thêm vào đầu danh sách
const pickSourceColor = (value: string) => {
  const norm = tinycolor(value).setAlpha(1).toRgbString()
  sourceColor.value = norm
  if (!accentOptions.value.some(o => o.value === norm)) {
    accentOptions.value = [{ label: tinycolor(value).toHexString(), value: norm }, ...accentOptions.value]
  }
}

const colorCount = computed(() => {
  if (!sourceColor.value) return 0
  return countColorUsage(sourceColor.value)
})

const previewText = computed(() => {
  if (!textCount.value && !sourceColor.value) return 'Bài đang trống.'
  const parts = [`Bài có ${textCount.value} đoạn chữ`]
  if (sourceColor.value) parts.push(`màu ${tinycolor(sourceColor.value).toHexString()} đang dùng ở ${colorCount.value} phần tử`)
  else parts.push('chưa chọn màu cần thay (chỉ đổi font)')
  return parts.join(' • ')
})

const canApply = computed(() => {
  return textCount.value > 0 || (sourceColor.value !== '' && colorCount.value > 0)
})

const apply = () => {
  const result = applyFontAndColor(newFont.value, sourceColor.value || null, newColor.value)
  if (!result) return
  const changed: string[] = []
  if (result.fontChanged > 0) changed.push(`font của ${result.fontChanged} đoạn chữ`)
  if (result.colorChanged > 0) changed.push(`màu của ${result.colorChanged} phần tử`)
  message.success(`Đã đổi ${changed.join(', ')}`)
  emit('close')
}
</script>

<style lang="scss" scoped>
.font-color-dialog {
  display: flex;
  flex-direction: column;
}
.title {
  margin-bottom: 8px;
  font-size: 17px;
  font-weight: 700;
}
.desc {
  margin-bottom: 15px;
  font-size: 12px;
  color: #888;
  line-height: 1.5;
}
.row {
  width: 100%;
  display: flex;
  align-items: center;
  margin-bottom: 10px;
}
.label {
  width: 35%;
  font-size: 13px;
  flex-shrink: 0;
}
.no-accent {
  flex: 1;
  margin-right: 8px;
  font-size: 13px;
  color: #999;
}
.hint {
  margin: -4px 0 10px;
  font-size: 12px;
  color: #999;
}
.info {
  margin-bottom: 12px;
  font-size: 12px;
  color: #666;
  line-height: 1.5;
}
.btn {
  width: 100%;
  margin-top: 8px;
}
</style>
