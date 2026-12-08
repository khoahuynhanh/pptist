<template>
  <div class="multi-style-panel">
    <!-- Màu tô: chỉ hiện khi TẤT CẢ phần tử đang chọn đều tô được -->
    <template v-if="allFillable">
      <div class="row">
        <div style="width: 40%;">Màu tô:</div>
        <Popover trigger="click" style="width: 60%;">
          <template #content>
            <ColorPicker
              :modelValue="fill"
              @update:modelValue="value => updateFill(value)"
            />
          </template>
          <ColorButton :color="fill" />
        </Popover>
      </div>

      <Divider />
    </template>

    <!-- Viền: chỉ hiện khi TẤT CẢ phần tử đang chọn đều có viền -->
    <template v-if="allOutlinable">
      <div class="row">
        <div style="width: 40%;">Kiểu viền:</div>
        <SelectCustom style="width: 60%;">
          <template #options>
            <div class="option" v-for="item in lineStyleOptions" :key="item" @click="updateOutline({ style: item })">
              <SVGLine :type="item" />
            </div>
          </template>
          <template #label>
            <SVGLine :type="outline.style" />
          </template>
        </SelectCustom>
      </div>
      <div class="row">
        <div style="width: 40%;">Màu viền:</div>
        <Popover trigger="click" style="width: 60%;">
          <template #content>
            <ColorPicker
              :modelValue="outline.color"
              @update:modelValue="value => updateOutline({ color: value })"
            />
          </template>
          <ColorButton :color="outline.color || '#000'" />
        </Popover>
      </div>
      <div class="row">
        <div style="width: 40%;">Độ dày viền:</div>
        <NumberInput 
          :value="outline.width || 0"
          @update:value="value => updateOutline({ width: value })" 
          style="width: 60%;" 
        />
      </div>
      <div class="row">
        <div style="width: 40%;">Vị trí viền:</div>
        <RadioGroup
          class="outline-position"
          button-style="solid"
          :value="outline.position || 'center'"
          @update:value="value => updateOutline({ position: value as OutlinePosition })"
          style="width: 60%;"
        >
          <RadioButton value="inside">Trong</RadioButton>
          <RadioButton value="center">Giữa</RadioButton>
          <RadioButton value="outside">Ngoài</RadioButton>
        </RadioGroup>
      </div>

      <Divider />
    </template>

    <!-- Kiểu chữ (phông, cỡ, màu, căn lề): chỉ hiện khi TẤT CẢ phần tử đang
         chọn đều chỉnh được kiểu chữ (hộp chữ, shape có chữ, bảng) -->
    <template v-if="allFontCapable">
      <SelectGroup class="row">
        <Select
          style="width: 100%;"
          :value="commonFontName ?? ''"
          search
          searchLabel="Tìm phông chữ"
          autofocus
          @update:value="value => updateFontStyle('fontname', value as string)"
          :options="FONTS"
        >
          <template #icon>
            <i-icon-park-outline:font-size />
          </template>
        </Select>
      </SelectGroup>
      <SelectGroup class="row">
        <Select
          style="width: 100%;"
          :value="commonFontSize ?? ''"
          search
          searchLabel="Tìm cỡ chữ"
          autofocus
          @update:value="value => updateFontStyle('fontsize', value as string)"
          :options="fontSizeOptions.map(item => ({
            label: item, value: item
          }))"
        >
          <template #icon>
            <i-icon-park-outline:add-text />
          </template>
        </Select>
      </SelectGroup>
      <ButtonGroup class="row" passive>
        <Popover trigger="click" style="width: 30%;">
          <template #content>
            <ColorPicker
              :modelValue="richTextAttrs.color"
              @update:modelValue="value => updateFontStyle('color', value)"
            />
          </template>
          <TextColorButton first :color="richTextAttrs.color" v-tooltip="'Màu chữ'">
            <i-icon-park-outline:text />
          </TextColorButton>
        </Popover>
        <Popover trigger="click" style="width: 30%;">
          <template #content>
            <ColorPicker
              :modelValue="richTextAttrs.backcolor"
              @update:modelValue="value => updateFontStyle('backcolor', value)"
            />
          </template>
          <TextColorButton :color="richTextAttrs.backcolor" v-tooltip="'Tô sáng chữ'">
            <i-icon-park-outline:high-light />
          </TextColorButton>
        </Popover>
        <Button 
          class="font-size-btn"
          style="width: 20%;"
          v-tooltip="'Tăng cỡ chữ'"
          @click="updateFontStyle('fontsize-add', '1')"
        ><i-icon-park-outline:font-size />+</Button>
        <Button
          last
          class="font-size-btn"
          style="width: 20%;"
          v-tooltip="'Giảm cỡ chữ'"
          @click="updateFontStyle('fontsize-reduce', '1')"
        ><i-icon-park-outline:font-size />-</Button>
      </ButtonGroup>
      <RadioGroup 
        class="row" 
        button-style="solid" 
        :value="richTextAttrs.align"
        @update:value="value => updateFontStyle('align', value)"
      >
        <RadioButton value="left" style="flex: 1;" v-tooltip="'Căn trái'"><i-icon-park-outline:align-text-left /></RadioButton>
        <RadioButton value="center" style="flex: 1;" v-tooltip="'Căn giữa'"><i-icon-park-outline:align-text-center /></RadioButton>
        <RadioButton value="right" style="flex: 1;" v-tooltip="'Căn phải'"><i-icon-park-outline:align-text-right /></RadioButton>
        <RadioButton value="justify" style="flex: 1;" v-tooltip="'Căn đều hai bên'"><i-icon-park-outline:align-text-both /></RadioButton>
      </RadioGroup>
    </template>

    <!-- Đậm/nghiêng/gạch + khoảng cách: chỉ hiện khi TẤT CẢ phần tử đang chọn
         đều là hộp chữ hoặc shape có chữ -->
    <template v-if="allTextStyle">
      <Divider v-if="allFontCapable" />

      <div class="group-title">Kiểu dáng</div>
      <ButtonGroup class="row">
        <CheckboxButton
          class="grow"
          :checked="richTextAttrs.bold"
          v-tooltip="'Đậm'"
          @click="updateFontStyle('bold', '')"
        ><i-icon-park-outline:text-bold /></CheckboxButton>
        <CheckboxButton
          class="grow"
          :checked="richTextAttrs.em"
          v-tooltip="'Nghiêng'"
          @click="updateFontStyle('em', '')"
        ><i-icon-park-outline:text-italic /></CheckboxButton>
        <CheckboxButton
          class="grow"
          :checked="richTextAttrs.underline"
          v-tooltip="'Gạch chân'"
          @click="updateFontStyle('underline', '')"
        ><i-icon-park-outline:text-underline /></CheckboxButton>
        <CheckboxButton
          class="grow"
          :checked="richTextAttrs.strikethrough"
          v-tooltip="'Gạch ngang'"
          @click="updateFontStyle('strikethrough', '')"
        ><i-icon-park-outline:strikethrough /></CheckboxButton>
      </ButtonGroup>

      <div class="group-title">Khoảng cách</div>
      <div class="compact-grid">
        <div class="cell">
          <div class="cell-label" title="Khoảng cách dòng">Dòng</div>
          <Select
            :value="commonLineHeight ?? ''"
            @update:value="value => updateTextProps({ lineHeight: value as number })"
            :options="lineHeightOptions.map(item => ({
              label: item + ' lần', value: item
            }))"
          >
            <template #icon>
              <i-icon-park-outline:row-height />
            </template>
          </Select>
        </div>
        <div class="cell">
          <div class="cell-label" title="Khoảng cách đoạn">Đoạn</div>
          <Select
            :value="commonParagraphSpace ?? ''"
            @update:value="value => updateTextProps({ paragraphSpace: value as number })"
            :options="paragraphSpaceOptions.map(item => ({
              label: item + 'px', value: item
            }))"
          >
            <template #icon>
              <i-icon-park-outline:vertical-spacing-between-items />
            </template>
          </Select>
        </div>
        <div class="cell">
          <div class="cell-label" title="Khoảng cách chữ">Chữ</div>
          <Select
            :value="commonWordSpace ?? ''"
            @update:value="value => updateTextProps({ wordSpace: value as number })"
            :options="wordSpaceOptions.map(item => ({
              label: item + 'px', value: item
            }))"
          >
            <template #icon>
              <i-icon-park-outline:fullwidth />
            </template>
          </Select>
        </div>
      </div>
    </template>

    <!-- Độ mờ đục: chỉ hộp chữ + shape mới có; chỉ hiện khi tất cả cùng một
         giá trị (khác nhau thì ẩn, vì slider không có trạng thái trống) -->
    <template v-if="allOpacity && commonOpacity !== undefined">
      <Divider />
      <div class="row">
        <div style="width: 40%;">Độ mờ đục:</div>
        <Slider
          :min="0"
          :max="1"
          :step="0.1"
          :value="commonOpacity"
          @update:value="value => updateOpacity(value as number)"
          style="width: 60%;"
        />
      </div>
    </template>

    <div class="empty-hint" v-if="!hasAnyGroup">Các đối tượng đã chọn không có mục chỉnh chung</div>
  </div>
</template>

<script lang="ts" setup>
import { computed, ref } from 'vue'
import { storeToRefs } from 'pinia'
import { useMainStore, useSlidesStore } from '@/store'
import type { LineStyleType, PPTElement, PPTElementOutline, PPTShapeElement, PPTTextElement, ShapeText, TableCell, OutlinePosition } from '@/types/slides'
import emitter, { EmitterEvents } from '@/utils/emitter'
import { FONTS } from '@/configs/font'
import useHistorySnapshot from '@/hooks/useHistorySnapshot'
import { updateTableCellTextAttrs } from '@/utils/prosemirror/table'
import { effectiveTextStyles, commonValue, textContentOf, defaultFontOf } from '@/utils/multiSelect'

import SVGLine from './common/SVGLine.vue'
import ColorButton from '@/components/ColorButton.vue'
import TextColorButton from '@/components/TextColorButton.vue'
import ColorPicker from '@/components/ColorPicker/index.vue'
import Divider from '@/components/Divider.vue'
import Button from '@/components/Button.vue'
import ButtonGroup from '@/components/ButtonGroup.vue'
import CheckboxButton from '@/components/CheckboxButton.vue'
import RadioButton from '@/components/RadioButton.vue'
import RadioGroup from '@/components/RadioGroup.vue'
import NumberInput from '@/components/NumberInput.vue'
import Select from '@/components/Select.vue'
import SelectGroup from '@/components/SelectGroup.vue'
import SelectCustom from '@/components/SelectCustom.vue'
import Slider from '@/components/Slider.vue'
import Popover from '@/components/Popover.vue'

const slidesStore = useSlidesStore()
const { richTextAttrs, activeElementList } = storeToRefs(useMainStore())

const { addHistorySnapshot } = useHistorySnapshot()

const updateElement = (id: string, props: Partial<PPTElement>) => {
  slidesStore.updateElement({ id, props })
  addHistorySnapshot()
}

const lineStyleOptions = ref<LineStyleType[]>(['solid', 'dashed', 'dotted'])
const fontSizeOptions = [
  '12px', '14px', '16px', '18px', '20px', '22px', '24px', '28px', '32px',
  '36px', '40px', '44px', '48px', '54px', '60px', '66px', '72px', '76px',
  '80px', '88px', '96px', '104px', '112px', '120px',
]
const lineHeightOptions = [0.9, 1.0, 1.15, 1.2, 1.4, 1.5, 1.8, 2.0, 2.5, 3.0]
const wordSpaceOptions = [0, 1, 2, 3, 4, 5, 6, 8, 10]
const paragraphSpaceOptions = [0, 5, 10, 15, 20, 25, 30, 40, 50, 80]

const fill = ref('#fff')
const outline = ref<PPTElementOutline>({
  width: 0,
  color: '#fff',
  style: 'solid',
})

// ---- Chọn nhiều: mục nào chỉ hiện khi TẤT CẢ phần tử đang chọn đều có mục đó ----

// Có nội dung chữ để chỉnh kiểu/khoảng cách: hộp chữ, hoặc shape có chữ
const hasTextContent = (el: PPTElement) => el.type === 'text' || (el.type === 'shape' && !!el.text?.content)

// Prop khoảng cách chữ của 1 phần tử (hộp chữ giữ ở cấp phần tử, shape có chữ giữ trong el.text)
const textPropsOf = (el: PPTElement): PPTTextElement | ShapeText | null => {
  if (el.type === 'text') return el
  if (el.type === 'shape' && el.text) return el.text
  return null
}

const FILLABLE_TYPES = ['text', 'shape', 'chart', 'table', 'audio']
const OUTLINABLE_TYPES = ['text', 'image', 'shape', 'table', 'chart', 'line']

const allFillable = computed(() => activeElementList.value.length > 0 && activeElementList.value.every(el => FILLABLE_TYPES.includes(el.type)))
const allOutlinable = computed(() => activeElementList.value.length > 0 && activeElementList.value.every(el => OUTLINABLE_TYPES.includes(el.type)))
const allFontCapable = computed(() => activeElementList.value.length > 0 && activeElementList.value.every(el => hasTextContent(el) || el.type === 'table'))
const allTextStyle = computed(() => activeElementList.value.length > 0 && activeElementList.value.every(el => hasTextContent(el)))
const allOpacity = computed(() => activeElementList.value.length > 0 && activeElementList.value.every(el => el.type === 'text' || el.type === 'shape'))

// ---- Giá trị chung: bằng nhau hết thì hiện giá trị, khác nhau thì undefined (hiện trống) ----

// Khoảng cách dòng/đoạn/chữ (mặc định như panel chọn 1: dòng 1.5, đoạn 5px, chữ 0)
const commonLineHeight = computed(() => commonValue(activeElementList.value.filter(hasTextContent).map(el => textPropsOf(el)?.lineHeight ?? 1.5)))
const commonParagraphSpace = computed(() => commonValue(activeElementList.value.filter(hasTextContent).map(el => textPropsOf(el)?.paragraphSpace ?? 5)))
const commonWordSpace = computed(() => commonValue(activeElementList.value.filter(hasTextContent).map(el => textPropsOf(el)?.wordSpace ?? 0)))

// Độ mờ đục (thiếu prop thì mặc định 1)
const commonOpacity = computed(() => {
  const els = activeElementList.value.filter((el): el is PPTTextElement | PPTShapeElement => el.type === 'text' || el.type === 'shape')
  return commonValue(els.map(el => el.opacity ?? 1))
})

// Cỡ chữ chung: trích cỡ HIỆU DỤNG từ HTML nội dung (mark gần nhất, không
// có mark thì 16px mặc định như panel chọn 1); phần tử nào không trích được
// (bảng, hoặc hộp rỗng) thì coi như không rõ -> hiện trống
const commonFontSize = computed(() => {
  const els = activeElementList.value.filter(el => hasTextContent(el) || el.type === 'table')
  if (!els.length) return undefined
  const all = new Set<string>()
  for (const el of els) {
    if (el.type === 'table') return undefined
    const { sizes } = effectiveTextStyles(textContentOf(el), defaultFontOf(el))
    if (!sizes.size) return undefined
    sizes.forEach(s => all.add(s))
  }
  return all.size === 1 ? [...all][0] : undefined
})

// Tên font chung: trích font HIỆU DỤNG (mark thắng default); hộp nào có 2
// font khác nhau thì coi như không rõ -> hiện trống
const commonFontName = computed(() => {
  const els = activeElementList.value.filter(el => hasTextContent(el) || el.type === 'table')
  if (!els.length) return undefined
  const all = new Set<string>()
  for (const el of els) {
    if (el.type === 'table') return undefined
    const { families } = effectiveTextStyles(textContentOf(el), defaultFontOf(el))
    if (!families.size) return undefined
    families.forEach(f => all.add(f))
  }
  return all.size === 1 ? [...all][0] : undefined
})

const hasAnyGroup = computed(() => allFillable.value || allOutlinable.value || allFontCapable.value || allTextStyle.value || (allOpacity.value && commonOpacity.value !== undefined))

// 批量修改填充色（表格元素为单元格填充、音频元素为图标颜色）
const updateFill = (value: string) => {
  for (const el of activeElementList.value) {
    if (
      el.type === 'text' ||
      el.type === 'shape' ||
      el.type === 'chart'
    ) updateElement(el.id, { fill: value })

    if (el.type === 'table') {
      const data: TableCell[][] = JSON.parse(JSON.stringify(el.data))
      for (let i = 0; i < data.length; i++) {
        for (let j = 0; j < data[i].length; j++) {
          const style = data[i][j].style || {}
          data[i][j].style = { ...style, backcolor: value }
        }
      }
      updateElement(el.id, { data })
    }

    if (el.type === 'audio') updateElement(el.id, { color: value })
  }
  fill.value = value
}

// 修改边框/线条样式
const updateOutline = (outlineProps: Partial<PPTElementOutline>) => {

  for (const el of activeElementList.value) {
    if (
      el.type === 'text' ||
      el.type === 'image' ||
      el.type === 'shape' ||
      el.type === 'table' ||
      el.type === 'chart'
    ) {
      const outline = el.outline || { width: 2, color: '#000', style: 'solid' }
      const props = { outline: { ...outline, ...outlineProps } }
      updateElement(el.id, props)
    }

    if (el.type === 'line') updateElement(el.id, outlineProps)
  }
  outline.value = { ...outline.value, ...outlineProps }
}

// 修改文字样式
const updateFontStyle = (command: string, value: string) => {
  for (const el of activeElementList.value) {
    if (el.type === 'text' || (el.type === 'shape' && el.text?.content)) {
      emitter.emit(EmitterEvents.RICH_TEXT_COMMAND, { target: el.id, action: { command, value } })
    }
    if (el.type === 'table') {
      const data: TableCell[][] = JSON.parse(JSON.stringify(el.data))
      for (let i = 0; i < data.length; i++) {
        for (let j = 0; j < data[i].length; j++) {
          if (command === 'fontname' || command === 'fontsize' || command === 'color') {
            updateTableCellTextAttrs(data[i][j], { [command]: value })
          }
          else {
            const style = data[i][j].style || {}
            data[i][j].style = { ...style, [command]: value }
          }
        }
      }
      updateElement(el.id, { data })
    }
    if (el.type === 'latex' && command === 'color') {
      updateElement(el.id, { color: value })
    }
  }
}

// Áp prop khoảng cách chữ (dòng/đoạn/chữ) cho tất cả hộp chữ + shape có chữ
// đang chọn. Hộp chữ giữ prop ở cấp phần tử, shape giữ trong el.text nên phải
// gộp riêng từng loại. addHistorySnapshot dùng chung debounce 300ms nên nhiều
// lần gọi trong vòng lặp vẫn chỉ chụp 1 snapshot -> 1 lần Ctrl+Z hoàn tác hết.
const updateTextProps = (props: { lineHeight?: number, paragraphSpace?: number, wordSpace?: number }) => {
  for (const el of activeElementList.value) {
    if (el.type === 'text') updateElement(el.id, props)
    else if (el.type === 'shape' && el.text?.content) {
      updateElement(el.id, { text: { ...el.text, ...props } })
    }
  }
}

// Độ mờ đục cho tất cả hộp chữ + shape đang chọn
const updateOpacity = (value: number) => {
  for (const el of activeElementList.value) {
    if (el.type === 'text' || el.type === 'shape') updateElement(el.id, { opacity: value })
  }
}
</script>

<style lang="scss" scoped>
.row {
  width: 100%;
  display: flex;
  align-items: center;
  margin-bottom: 10px;
}
.font-size-btn {
  padding: 0;
}
.grow {
  flex: 1;
  min-width: 0;
}
// 3 nút Vị trí viền (Trong/Giữa/Ngoài) chia đều hàng 60% (~137px): co đều,
// thu padding + cỡ chữ để không tràn khỏi panel (nút Ngoài từng bị cắt mất).
.outline-position {
  ::v-deep(button.button) {
    flex: 1;
    min-width: 0;
    padding: 0 4px;
    font-size: 12px;
    letter-spacing: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }
}
.group-title {
  font-size: 11px;
  color: #a6a6a6;
  letter-spacing: .5px;
  margin-bottom: 6px;
  font-weight: 700;
  text-transform: uppercase;
}
.compact-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px 10px;
  margin-bottom: 10px;
}
.cell-label {
  font-size: 11px;
  color: #a6a6a6;
  margin-bottom: 4px;
}
.empty-hint {
  font-size: 12px;
  color: #a6a6a6;
  line-height: 1.6;
}
.option {
  height: 32px;
  padding: 0 5px;
  border-radius: $borderRadius;

  &:not(.selected):hover {
    background-color: rgba($color: $themeColor, $alpha: .05);
    cursor: pointer;
  }

  &.selected {
    color: $themeColor;
    font-weight: 700;
  }
}
</style>
