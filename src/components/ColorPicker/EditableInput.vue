<template>
  <div class="editable-input">
    <input
      class="input-content"
      :value="val"
      @input="$event => handleInput($event)"
      @focus="handleFocus"
      @blur="handleBlur"
      @click="handleClick"
      @keydown="handleKeydown"
      @paste="handlePaste"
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
const handleFocus = (e: FocusEvent) => {
  mainStore.setDisableHotkeysState(true)
  // Bấm vào ô thì chọn hết mã màu để Ctrl+C copy được ngay.
  ;(e.target as HTMLInputElement).select()
}
const handleBlur = () => mainStore.setDisableHotkeysState(false)

// mouseup sau khi bấm chuột sẽ thu vùng chọn về vị trí con trỏ nên
// chọn lại hết ở sự kiện click (chạy sau mouseup).
const handleClick = (e: MouseEvent) => (e.target as HTMLInputElement).select()

// Copy mã hex vào clipboard: thử Clipboard API, lỗi thì dùng
// execCommand('copy') qua textarea tạm.
const copyHexToClipboard = async (text: string) => {
  try {
    await navigator.clipboard.writeText(text)
  }
  catch {
    const textarea = document.createElement('textarea')
    textarea.value = text
    textarea.style.position = 'fixed'
    textarea.style.opacity = '0'
    document.body.appendChild(textarea)
    textarea.select()
    try { document.execCommand('copy') } catch { /* bỏ qua */ }
    document.body.removeChild(textarea)
  }
}

// Ctrl+C / Cmd+C: nếu chưa chọn chữ nào (chỉ có con trỏ) thì copy toàn bộ
// mã hex đang hiển thị; đã chọn chữ rồi thì để trình duyệt copy phần đã
// chọn như thường. Phím tắt toàn cục của editor đã được tắt lúc focus
// (disableHotkeys=true) nên không nuốt Ctrl+C, nhưng vẫn stopPropagation
// cho chắc.
const handleKeydown = (e: KeyboardEvent) => {
  const isCopy = (e.ctrlKey || e.metaKey) && e.key.toUpperCase() === 'C'
  if (!isCopy) return
  const input = e.target as HTMLInputElement
  if (input.selectionStart === input.selectionEnd) {
    e.preventDefault()
    e.stopPropagation()
    void copyHexToClipboard(val.value)
  }
}

// Chuẩn hóa mã màu dán vào: chấp nhận #RRGGBB / RRGGBB / #RGB / RGB
// (không phân biệt hoa/thường, bỏ khoảng trắng); dạng ngắn 3 ký tự
// nhân đôi lên 6 ký tự; chấp nhận cả 8 ký tự (có kênh alpha).
// Không phải mã hex hợp lệ thì trả null để dán như nhập tay.
const normalizePastedHex = (text: string): string | null => {
  const cleaned = text.trim().replace(/^#/, '').replace(/\s+/g, '')
  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    return cleaned.split('').map(c => c + c).join('')
  }
  if (/^[0-9a-fA-F]{6}$/.test(cleaned) || /^[0-9a-fA-F]{8}$/.test(cleaned)) {
    return cleaned
  }
  return null
}

// Ctrl+V / Cmd+V: dán đúng mã hex hợp lệ thì đổi màu ngay; dán nội dung
// khác thì để trình duyệt dán như nhập tay (handleInput hiện tại tự bỏ
// qua nếu không hợp lệ, không crash, không áp màu bậy). Chặn sự kiện
// lan lên document để listener paste toàn cục không dán thành phần tử.
const handlePaste = (e: ClipboardEvent) => {
  const text = e.clipboardData?.getData('text') ?? ''
  const hex = normalizePastedHex(text)
  if (!hex) return
  e.preventDefault()
  e.stopPropagation()
  const color = tinycolor(hex)
  if (color.isValid()) {
    emit('colorChange', color.toRgb())
  }
}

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
  // Cha .color-picker đặt user-select: none nên phải bật lại ở đây,
  // nếu không chữ trong ô không chọn/copy được.
  user-select: text;
}
.input-label {
  text-transform: capitalize;
}
</style>
