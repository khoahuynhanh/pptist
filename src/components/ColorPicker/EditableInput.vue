<template>
  <div class="editable-input">
    <input
      class="input-content"
      :value="val"
      @input="$event => handleInput($event)"
      @focus="handleFocus"
      @blur="handleBlur"
    >
  </div>
</template>

<script lang="ts" setup>
import { computed } from 'vue'
import tinycolor, { type ColorFormats } from 'tinycolor2'
import { useMainStore } from '@/store/main'

const props = defineProps<{
  value: ColorFormats.RGBA
}>()

const emit = defineEmits<{
  (event: 'colorChange', payload: ColorFormats.RGBA): void
}>()

const mainStore = useMainStore()

// Ô nhập hex không tắt phím tắt toàn cục nên bấm Enter/Delete/mũi tên
// trong lúc gõ mã màu có thể kích hoạt lệnh của app (VD tạo slide mới,
// xóa phần tử): tắt phím tắt khi focus vào ô, bật lại khi blur —
// giống ProseMirrorEditor / LinkDialog.
const handleFocus = () => mainStore.setDisableHotkeysState(true)
const handleBlur = () => mainStore.setDisableHotkeysState(false)

const val = computed(() => {
  let _hex = ''
  if (props.value.a < 1) _hex = tinycolor(props.value).toHex8String().toUpperCase()
  else _hex = tinycolor(props.value).toHexString().toUpperCase()
  return _hex.replace('#', '')
})

const handleInput = (e: Event) => {
  const value = (e.target as HTMLInputElement).value
  if (value.length >= 6) {
    const color = tinycolor(value)
    if (color.isValid()) {
      emit('colorChange', color.toRgb())
    }
  }
}
</script>

<style lang="scss" scoped>
.editable-input {
  width: 100%;
  position: relative;
  overflow: hidden;
  text-align: center;
  font-size: 14px;

  &::after {
    content: '#';
    position: absolute;
    left: 0;
    top: 50%;
    transform: translateY(-50%);
    color: #999;
  }
}
.input-content {
  width: 100%;
  padding: 4px;
  border: 0;
  border-bottom: 1px solid #ddd;
  outline: none;
  text-align: center;
}
.input-label {
  text-transform: capitalize;
}
</style>
