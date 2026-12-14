<template>
  <!-- Thanh chỉnh chữ nhanh trong hàng công cụ phụ (dưới thanh chính): hiện
  khi đang chọn hộp chữ — tên font, cỡ chữ, đậm/nghiêng/gạch, hoa/thường,
  màu chữ/tô sáng, căn lề. Dùng chung richTextAttrs + lệnh RICH_TEXT_COMMAND
  với panel phải (RichTextBase) nên hai chỗ luôn đồng bộ. -->
  <div class="text-quick-bar">
    <Select
      class="font-select"
      :value="richTextAttrs.fontname"
      search
      searchLabel="Tìm font chữ"
      @update:value="value => emitRichTextCommand('fontname', value as string)"
      :options="FONTS"
    >
      <template #icon>
        <i-icon-park-outline:font-size />
      </template>
    </Select>

    <div class="size-edit">
      <Input
        simple
        :value="sizeText"
        placeholder="Cỡ chữ"
        @update:value="value => sizeText = value"
        @enter="commitSizeText"
        @blur="commitSizeText"
      />
      <Popover trigger="click" placement="bottom" v-model:value="sizePopoverVisible">
        <template #content>
          <div class="size-presets">
            <div
              class="size-preset"
              :class="{ 'selected': item === richTextAttrs.fontsize }"
              v-for="item in fontSizeOptions"
              :key="item"
              @click="() => { handleFontSizeChange(item); sizePopoverVisible = false }"
            >{{ item }}</div>
          </div>
        </template>
        <div class="size-chevron" v-tooltip="'Chọn cỡ chữ'"><i-icon-park-outline:down /></div>
      </Popover>
    </div>

    <ButtonGroup class="style-group">
      <CheckboxButton
        first
        :checked="richTextAttrs.bold"
        v-tooltip="'Đậm'"
        @click="emitRichTextCommand('bold')"
      ><i-icon-park-outline:text-bold /></CheckboxButton>
      <CheckboxButton
        :checked="richTextAttrs.em"
        v-tooltip="'Nghiêng'"
        @click="emitRichTextCommand('em')"
      ><i-icon-park-outline:text-italic /></CheckboxButton>
      <CheckboxButton
        :checked="richTextAttrs.underline"
        v-tooltip="'Gạch chân'"
        @click="emitRichTextCommand('underline')"
      ><i-icon-park-outline:text-underline /></CheckboxButton>
      <CheckboxButton
        last
        :checked="richTextAttrs.strikethrough"
        v-tooltip="'Gạch ngang'"
        @click="emitRichTextCommand('strikethrough')"
      ><i-icon-park-outline:strikethrough /></CheckboxButton>
    </ButtonGroup>

    <ButtonGroup class="style-group">
      <CheckboxButton
        first
        class="case-btn"
        v-tooltip="'Viết hoa toàn bộ'"
        @click="emitRichTextCommand('uppercase')"
      >AA</CheckboxButton>
      <CheckboxButton
        last
        class="case-btn"
        v-tooltip="'Viết thường toàn bộ'"
        @click="emitRichTextCommand('lowercase')"
      >aa</CheckboxButton>
    </ButtonGroup>

    <Popover trigger="click" class="color-popover">
      <template #content>
        <ColorPicker
          :modelValue="richTextAttrs.color"
          @update:modelValue="value => emitRichTextCommand('color', value)"
        />
      </template>
      <TextColorButton v-tooltip="'Màu chữ'" :color="richTextAttrs.color">
        <i-icon-park-outline:text />
      </TextColorButton>
    </Popover>
    <Popover trigger="click" class="color-popover">
      <template #content>
        <ColorPicker
          :modelValue="richTextAttrs.backcolor"
          @update:modelValue="value => emitRichTextCommand('backcolor', value)"
        />
      </template>
      <TextColorButton v-tooltip="'Tô sáng chữ'" :color="richTextAttrs.backcolor">
        <i-icon-park-outline:high-light />
      </TextColorButton>
    </Popover>

    <RadioGroup
      class="align-group"
      button-style="solid"
      :value="richTextAttrs.align"
      @update:value="value => emitRichTextCommand('align', value)"
    >
      <RadioButton value="left" v-tooltip="'Căn trái'"><i-icon-park-outline:align-text-left /></RadioButton>
      <RadioButton value="center" v-tooltip="'Căn giữa'"><i-icon-park-outline:align-text-center /></RadioButton>
      <RadioButton value="right" v-tooltip="'Căn phải'"><i-icon-park-outline:align-text-right /></RadioButton>
      <RadioButton value="justify" v-tooltip="'Căn đều hai bên'"><i-icon-park-outline:align-text-both /></RadioButton>
    </RadioGroup>
  </div>
</template>

<script lang="ts" setup>
import { ref, watch } from 'vue'
import { storeToRefs } from 'pinia'
import { useMainStore } from '@/store'
import emitter, { EmitterEvents } from '@/utils/emitter'
import { FONTS } from '@/configs/font'

import TextColorButton from '@/components/TextColorButton.vue'
import CheckboxButton from '@/components/CheckboxButton.vue'
import ColorPicker from '@/components/ColorPicker/index.vue'
import Input from '@/components/Input.vue'
import ButtonGroup from '@/components/ButtonGroup.vue'
import Select from '@/components/Select.vue'
import Popover from '@/components/Popover.vue'
import RadioButton from '@/components/RadioButton.vue'
import RadioGroup from '@/components/RadioGroup.vue'

const { richTextAttrs } = storeToRefs(useMainStore())

const emitRichTextCommand = (command: string, value?: string) => {
  emitter.emit(EmitterEvents.RICH_TEXT_COMMAND, { action: { command, value } })
}

const fontSizeOptions = [
  '12px', '13px', '14px', '15px', '16px', '17px', '18px', '19px', '20px', '21px',
  '22px', '23px', '24px', '25px', '26px', '27px', '28px', '30px', '32px', '36px',
  '40px', '44px', '48px', '54px', '60px', '66px', '72px', '76px',
  '80px', '88px', '96px', '104px', '112px', '120px',
]

// Ô cỡ chữ gõ trực tiếp (như RichTextBase): chữ trong ô đồng bộ với cỡ
// chữ đang chọn; Enter hoặc click ra ngoài thì áp dụng; nhập sai thì trả
// về cỡ hiện tại.
const sizeText = ref('')
const sizePopoverVisible = ref(false)
watch(() => richTextAttrs.value.fontsize, (size) => { sizeText.value = size }, { immediate: true })
const commitSizeText = (event?: Event) => { event?.preventDefault(); event?.stopPropagation();
  const size = normalizeFontSize(sizeText.value)
  if (!size) { sizeText.value = richTextAttrs.value.fontsize; return }
  sizeText.value = size
  handleFontSizeChange(size)
}

// Chuẩn hóa cỡ chữ nhập tay: "19" hay "19px" đều thành "19px"; sai/trống/
// <=0 thì trả null để giữ cỡ hiện tại. Giới hạn 1–1000px.
const normalizeFontSize = (raw: string | number): string | null => {
  const num = typeof raw === 'number' ? raw : parseFloat(String(raw).replace(/px/gi, '').trim())
  if (!Number.isFinite(num) || num <= 0) return null
  return Math.min(Math.max(Math.round(num), 1), 1000) + 'px'
}
const handleFontSizeChange = (value: string | number) => {
  const size = normalizeFontSize(value)
  if (!size || size === richTextAttrs.value.fontsize) return
  emitRichTextCommand('fontsize', size)
}
</script>

<style lang="scss" scoped>
.text-quick-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: 1;
  min-width: 0;
  height: 100%;
  user-select: none;

  // Nút đang bật: nền tint nhạt + chữ/viền màu chủ đạo (như RichTextBase).
  ::v-deep(.button.checkbox.checked),
  ::v-deep(.button.radio.checked) {
    background-color: rgba($themeColor, .08);
    color: $themeColor;
    border-color: $themeColor;

    &:hover {
      background-color: rgba($themeColor, .12);
      color: $themeColor;
      border-color: $themeColor;
    }
  }
}
.font-select {
  flex: none;
  width: 170px;
}
// Ô cỡ chữ gõ trực tiếp: Input không viền nằm trong khung có viền, nút mũi
// tên bên phải mở danh sách cỡ mẫu.
.size-edit {
  flex: none;
  width: 84px;
  display: flex;
  align-items: center;
  height: 32px;
  border: 1px solid #d9d9d9;
  border-radius: $borderRadius;
  background-color: #fff;
  transition: border-color .25s;

  &:hover {
    border-color: $themeColor;
  }
  &:focus-within {
    border-color: $themeColor;
  }
  .size-chevron {
    flex: none;
    width: 26px;
    height: 30px;
    display: flex;
    align-items: center;
    justify-content: center;
    color: #bfbfbf;
    cursor: pointer;
  }
}
.size-presets {
  max-height: 260px;
  width: 92px;
  padding: 5px;
  overflow: auto;
  font-size: 13px;
}
.size-preset {
  height: 32px;
  line-height: 32px;
  padding: 0 8px;
  border-radius: $borderRadius;
  cursor: pointer;

  &:hover {
    background-color: rgba($themeColor, .05);
  }
  &.selected {
    color: $themeColor;
    font-weight: 700;
  }
}
.style-group {
  flex: none;

  ::v-deep(.button) {
    padding: 0 6px;
  }
}
// Nút AA/aa: bỏ padding ngang mặc định của Button để chữ không tràn.
.case-btn {
  padding: 0 6px;
}
.color-popover {
  flex: none;
}
.align-group {
  flex: none;
  display: flex;

  ::v-deep(.button) {
    padding: 0 6px;
  }
}
</style>
