<template>
  <div class="table-style-panel">
    <SelectGroup class="row">
      <Select
        style="width: 100%;"
        :value="tableTextAttrs.fontname"
        search
        searchLabel="Tìm font chữ"
        autofocus
        @update:value="value => updateTextAttrs({ fontname: value as string })"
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
        :value="tableTextAttrs.fontsize"
        search
        searchLabel="Tìm cỡ chữ"
        autofocus
        @update:value="value => updateTextAttrs({ fontsize: value as string })"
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
      <Popover trigger="click" style="width: 50%;">
        <template #content>
          <ColorPicker
            :modelValue="tableTextAttrs.color"
            @update:modelValue="value => updateTextAttrs({ color: value })"
          />
        </template>
        <TextColorButton first v-tooltip="'Màu chữ'" :color="tableTextAttrs.color">
          <i-icon-park-outline:text />
        </TextColorButton>
      </Popover>
      <Popover trigger="click" style="width: 50%;">
        <template #content>
          <ColorPicker
            :modelValue="cellAttrs.backcolor"
            @update:modelValue="value => updateTextAttrs({ backcolor: value })"
          />
        </template>
        <TextColorButton last v-tooltip="'Tô ô'" :color="cellAttrs.backcolor">
          <i-icon-park-outline:fill />
        </TextColorButton>
      </Popover>
    </ButtonGroup>

    <ButtonGroup class="row">
      <CheckboxButton 
        style="flex: 1;"
        :checked="tableTextAttrs.bold"
        v-tooltip="'Đậm'"
        @click="updateTextAttrs({ bold: !tableTextAttrs.bold })"
      ><i-icon-park-outline:text-bold /></CheckboxButton>
      <CheckboxButton 
        style="flex: 1;"
        :checked="tableTextAttrs.em"
        v-tooltip="'Nghiêng'"
        @click="updateTextAttrs({ em: !tableTextAttrs.em })"
      ><i-icon-park-outline:text-italic /></CheckboxButton>
      <CheckboxButton 
        style="flex: 1;"
        :checked="tableTextAttrs.underline"
        v-tooltip="'Gạch chân'"
        @click="updateTextAttrs({ underline: !tableTextAttrs.underline })"
      ><i-icon-park-outline:text-underline /></CheckboxButton>
      <CheckboxButton 
        style="flex: 1;"
        :checked="tableTextAttrs.strikethrough"
        v-tooltip="'Gạch ngang'"
        @click="updateTextAttrs({ strikethrough: !tableTextAttrs.strikethrough })"
      ><i-icon-park-outline:strikethrough /></CheckboxButton>
    </ButtonGroup>

    <RadioGroup 
      class="row" 
      button-style="solid" 
      :value="cellAttrs.align"
      @update:value="value => updateTextAttrs({ align: value as TextAlign })"
    >
      <RadioButton value="left" v-tooltip="'Căn trái'" style="flex: 1;"><i-icon-park-outline:align-text-left /></RadioButton>
      <RadioButton value="center" v-tooltip="'Căn giữa'" style="flex: 1;"><i-icon-park-outline:align-text-center /></RadioButton>
      <RadioButton value="right" v-tooltip="'Căn phải'" style="flex: 1;"><i-icon-park-outline:align-text-right /></RadioButton>
      <RadioButton value="justify" v-tooltip="'Căn đều hai bên'" style="flex: 1;"><i-icon-park-outline:align-text-both /></RadioButton>
    </RadioGroup>

    <RadioGroup 
      class="row" 
      button-style="solid" 
      :value="cellAttrs.vAlign"
      @update:value="value => updateTextAttrs({ vAlign: value as TextAlignVertical })"
    >
      <RadioButton value="top" v-tooltip="'Căn trên'" style="flex: 1;"><i-icon-park-outline:align-text-top-one /></RadioButton>
      <RadioButton value="middle" v-tooltip="'Căn giữa dọc'" style="flex: 1;"><i-icon-park-outline:align-text-middle-one /></RadioButton>
      <RadioButton value="bottom" v-tooltip="'Căn dưới'" style="flex: 1;"><i-icon-park-outline:align-text-bottom-one /></RadioButton>
    </RadioGroup>

    <Divider />

    <ElementOutline :fixed="true" />

    <Divider />

    <div class="row">
      <div style="width: 40%;">Viền ô:</div>
      <Select
        style="width: 60%;"
        :value="borderSide"
        :options="borderSideOptions"
        @update:value="value => onBorderSideChange(value as BorderSideOption)"
      />
    </div>
    <div class="row">
      <div style="width: 40%;">Kiểu viền ô:</div>
      <SelectCustom style="width: 60%;">
        <template #options>
          <div class="option" v-for="item in lineStyleOptions" :key="item" @click="updateCellBorder({ style: item })">
            <SVGLine :type="item" />
          </div>
        </template>
        <template #label>
          <SVGLine :type="cellBorderAttrs.style" />
        </template>
      </SelectCustom>
    </div>
    <div class="row">
      <div style="width: 40%;">Màu viền ô:</div>
      <Popover trigger="click" style="width: 60%;">
        <template #content>
          <ColorPicker
            :modelValue="cellBorderAttrs.color"
            @update:modelValue="value => updateCellBorder({ color: value })"
          />
        </template>
        <ColorButton :color="cellBorderAttrs.color || '#000'" />
      </Popover>
    </div>
    <div class="row">
      <div style="width: 40%;">Độ dày viền ô:</div>
      <NumberInput
        :value="cellBorderAttrs.width"
        @update:value="value => updateCellBorder({ width: value })"
        style="width: 60%;"
      />
    </div>
    <div class="row">
      <Button style="width: 100%;" @click="clearCellBorder">Xóa viền ô</Button>
    </div>

    <Divider />

    <div class="row">
      <div style="width: 40%;">Hàng:</div>
      <ButtonGroup style="width: 60%;" passive>
        <Button first class="row-col-btn" style="flex: 1;" @click="emitTableCommand('insert-row', 'after')">Thêm hàng</Button>
        <Popover trigger="click">
          <template #content>
            <PopoverMenuItem center @click="emitTableCommand('insert-row', 'before')">Thêm phía trên</PopoverMenuItem>
            <PopoverMenuItem center @click="emitTableCommand('insert-row', 'after')">Thêm phía dưới</PopoverMenuItem>
            <PopoverMenuItem center @click="emitTableCommand('delete-row')">Xóa hàng</PopoverMenuItem>
          </template>
          <Button last class="popover-btn"><i-icon-park-outline:down /></Button>
        </Popover>
      </ButtonGroup>
    </div>
    <div class="row">
      <div style="width: 40%;">Cột:</div>
      <ButtonGroup style="width: 60%;" passive>
        <Button first class="row-col-btn" style="flex: 1;" @click="emitTableCommand('insert-col', 'after')">Thêm cột</Button>
        <Popover trigger="click">
          <template #content>
            <PopoverMenuItem center @click="emitTableCommand('insert-col', 'before')">Thêm bên trái</PopoverMenuItem>
            <PopoverMenuItem center @click="emitTableCommand('insert-col', 'after')">Thêm bên phải</PopoverMenuItem>
            <PopoverMenuItem center @click="emitTableCommand('delete-col')">Xóa cột</PopoverMenuItem>
          </template>
          <Button last class="popover-btn"><i-icon-park-outline:down /></Button>
        </Popover>
      </ButtonGroup>
    </div>

    <Divider />

    <div class="row theme-switch">
      <div style="width: 40%;">Chủ đề bảng:</div>
      <div class="switch-wrapper" style="width: 60%;">
        <Switch 
          :value="hasTheme" 
          @update:value="value => toggleTheme(value)" 
        />
      </div>
    </div>

    <template v-if="theme">
      <div class="row">
        <Checkbox 
          @update:value="value => updateTheme({ rowHeader: value })" 
          :value="theme.rowHeader" 
          style="flex: 1;"
        >Hàng tiêu đề</Checkbox>
        <Checkbox 
          @update:value="value => updateTheme({ rowFooter: value })" 
          :value="theme.rowFooter" 
          style="flex: 1;"
        >Tổng kết</Checkbox>
      </div>
      <div class="row">
        <Checkbox 
          @update:value="value => updateTheme({ colHeader: value })" 
          :value="theme.colHeader" 
          style="flex: 1;"
        >Cột đầu tiên</Checkbox>
        <Checkbox 
          @update:value="value => updateTheme({ colFooter: value })" 
          :value="theme.colFooter" 
          style="flex: 1;"
        >Cột cuối</Checkbox>
      </div>
      <div class="row">
        <div style="width: 40%;">Màu chủ đề:</div>
        <Popover trigger="click" style="width: 60%;">
          <template #content>
            <ColorPicker
              :modelValue="theme.color"
              @update:modelValue="value => updateTheme({ color: value })"
            />
          </template>
          <ColorButton :color="theme.color" />
        </Popover>
      </div>
    </template>
  </div>
</template>

<script lang="ts" setup>
import { computed, ref, watch } from 'vue'
import { storeToRefs } from 'pinia'
import { useMainStore, useSlidesStore } from '@/store'
import type { PPTTableElement, TableCell, TableCellStyle, TableTheme, TextAlign, TextAlignVertical, PPTElementOutline, TableCellBorders, LineStyleType } from '@/types/slides'
import { FONTS } from '@/configs/font'
import emitter, { EmitterEvents, type TableCommand } from '@/utils/emitter'
import useHistorySnapshot from '@/hooks/useHistorySnapshot'

import ElementOutline from '../common/ElementOutline.vue'
import ColorButton from '@/components/ColorButton.vue'
import TextColorButton from '@/components/TextColorButton.vue'
import CheckboxButton from '@/components/CheckboxButton.vue'
import ColorPicker from '@/components/ColorPicker/index.vue'
import Divider from '@/components/Divider.vue'
import Switch from '@/components/Switch.vue'
import Checkbox from '@/components/Checkbox.vue'
import Button from '@/components/Button.vue'
import ButtonGroup from '@/components/ButtonGroup.vue'
import RadioButton from '@/components/RadioButton.vue'
import RadioGroup from '@/components/RadioGroup.vue'
import Select from '@/components/Select.vue'
import SelectGroup from '@/components/SelectGroup.vue'
import Popover from '@/components/Popover.vue'
import PopoverMenuItem from '@/components/PopoverMenuItem.vue'
import SVGLine from '../common/SVGLine.vue'
import NumberInput from '@/components/NumberInput.vue'
import SelectCustom from '@/components/SelectCustom.vue'

const slidesStore = useSlidesStore()
const { handleElement, handleElementId, tableTextAttrs, selectedTableCells: selectedCells } = storeToRefs(useMainStore())
const themeColor = computed(() => slidesStore.theme.themeColors[0])

const fontSizeOptions = [
  '12px', '13px', '14px', '15px', '16px', '17px', '18px', '19px', '20px', '21px',
  '22px', '23px', '24px', '25px', '26px', '27px', '28px', '30px', '32px',
]

const cellAttrs = computed(() => {
  const [row, col] = (selectedCells.value[0] || '0_0').split('_').map(Number)
  const style = handleElement.value?.type === 'table' ? handleElement.value.data[row]?.[col]?.style : undefined
  return {
    backcolor: style?.backcolor || '',
    align: style?.align || 'left',
    vAlign: style?.vAlign || 'top',
  }
})

// Viền từng ô: chọn cạnh rồi đổi kiểu/màu/độ dày, chỉ áp cho các ô đang chọn
// (không chọn ô nào thì áp cho cả bảng, giống nút "Tô ô").
type BorderSideOption = 'all' | 'top' | 'bottom' | 'left' | 'right'
const borderSide = ref<BorderSideOption>('all')
const borderSideOptions = [
  { label: 'Tất cả các cạnh', value: 'all' },
  { label: 'Cạnh trên', value: 'top' },
  { label: 'Cạnh dưới', value: 'bottom' },
  { label: 'Cạnh trái', value: 'left' },
  { label: 'Cạnh phải', value: 'right' },
]
const lineStyleOptions: LineStyleType[] = ['solid', 'dashed', 'dotted']

const cellBorderAttrs = computed(() => {
  const [row, col] = (selectedCells.value[0] || '0_0').split('_').map(Number)
  const cell = handleElement.value?.type === 'table' ? handleElement.value.data[row]?.[col] : undefined
  const border = cell?.style?.border
  const target = borderSide.value
  const side = target === 'all'
    ? (border?.top || border?.bottom || border?.left || border?.right)
    : border?.[target]
  return {
    style: side?.style || 'solid',
    color: side?.color || '#000000',
    width: side?.width ?? 1,
  }
})

// Ghi nhớ lượt tô "Tất cả các cạnh" gần nhất: nếu user tô màu/dày khi đang ở
// "Tất cả" rồi mới chuyển sang một cạnh, thì chỉ giữ kiểu đó ở cạnh mới chọn,
// các cạnh khác trả về như trước khi tô — chỉnh trước hay sau đều đúng.
interface UniformBorderApply {
  elementId: string
  cellKeys: string[]
  patch: Partial<PPTElementOutline>
  before: Record<string, TableCellBorders | undefined>
}
const lastUniformApply = ref<UniformBorderApply | null>(null)

const getTargetCellKeys = (data: TableCell[][]): string[] => {
  const keys: string[] = []
  for (let i = 0; i < data.length; i++) {
    for (let j = 0; j < data[i].length; j++) {
      if (!selectedCells.value.length || selectedCells.value.includes(`${i}_${j}`)) keys.push(`${i}_${j}`)
    }
  }
  return keys
}

const sameKeySets = (a: string[], b: string[]): boolean => {
  return a.length === b.length && a.every(key => b.includes(key))
}

const updateCellBorder = (borderProp: Partial<PPTElementOutline>) => {
  const _handleElement = handleElement.value as PPTTableElement
  const sides: ('top' | 'bottom' | 'left' | 'right')[] = borderSide.value === 'all'
    ? ['top', 'bottom', 'left', 'right']
    : [borderSide.value]

  const data: TableCell[][] = JSON.parse(JSON.stringify(_handleElement.data))
  const keys = getTargetCellKeys(data)

  if (sides.length === 4) {
    const prevApply = lastUniformApply.value
    if (prevApply && prevApply.elementId === _handleElement.id && sameKeySets(prevApply.cellKeys, keys)) {
      // Cùng một lượt tô "Tất cả": giữ nguyên trạng thái trước khi tô, chỉ gộp thêm thuộc tính mới.
      prevApply.patch = { ...prevApply.patch, ...borderProp }
    }
    else {
      const before: Record<string, TableCellBorders | undefined> = {}
      for (const key of keys) {
        const [i, j] = key.split('_').map(Number)
        const border = data[i][j].style?.border
        before[key] = border ? JSON.parse(JSON.stringify(border)) : undefined
      }
      lastUniformApply.value = { elementId: _handleElement.id, cellKeys: keys, patch: { ...borderProp }, before }
    }
  }
  else {
    lastUniformApply.value = null
  }

  for (let i = 0; i < data.length; i++) {
    for (let j = 0; j < data[i].length; j++) {
      if (!selectedCells.value.length || selectedCells.value.includes(`${i}_${j}`)) {
        const style = data[i][j].style || {}
        const border: TableCellBorders = { ...(style.border || {}) }
        for (const side of sides) {
          border[side] = { ...(border[side] || {}), ...borderProp }
        }
        data[i][j].style = { ...style, border }
      }
    }
  }
  updateElement({ data })
}

// Đổi cạnh đang chỉnh: nếu vừa tô "Tất cả" rồi mới chọn một cạnh thì thu hẹp
// lượt tô đó về đúng cạnh này, các cạnh khác trả về như trước khi tô.
const onBorderSideChange = (value: BorderSideOption) => {
  const prev = borderSide.value
  borderSide.value = value
  if (prev === 'all' && value !== 'all') rescopeUniformApply(value)
}

const rescopeUniformApply = (side: 'top' | 'bottom' | 'left' | 'right') => {
  const record = lastUniformApply.value
  const el = handleElement.value
  if (!record || !el || el.type !== 'table' || record.elementId !== el.id) return

  const _handleElement = el as PPTTableElement
  const data: TableCell[][] = JSON.parse(JSON.stringify(_handleElement.data))
  const keys = getTargetCellKeys(data)
  const allSides = ['top', 'bottom', 'left', 'right'] as const
  let changed = false

  for (const key of keys) {
    if (record.cellKeys.length && !record.cellKeys.includes(key)) continue
    const [i, j] = key.split('_').map(Number)
    const border = data[i][j].style?.border
    if (!border) continue
    // Chỉ thu hẹp khi viền hiện tại còn đúng như lượt tô trước (chưa bị sửa khác xen vào).
    const matches = allSides.every(s => {
      const cur = border[s]
      const exp = { ...(record.before[key]?.[s] || {}), ...record.patch }
      return !!cur
        && (cur.style ?? undefined) === (exp.style ?? undefined)
        && (cur.color ?? undefined) === (exp.color ?? undefined)
        && (cur.width ?? undefined) === (exp.width ?? undefined)
    })
    if (!matches) continue
    const next: TableCellBorders = { ...border }
    for (const s of allSides) {
      if (s === side) continue
      const prevSide = record.before[key]?.[s]
      if (prevSide) next[s] = JSON.parse(JSON.stringify(prevSide))
      else delete next[s]
    }
    const style = { ...(data[i][j].style || {}) }
    if (Object.keys(next).length) style.border = next
    else delete style.border
    data[i][j].style = style
    changed = true
  }

  if (changed) {
    lastUniformApply.value = null
    updateElement({ data })
  }
}

const theme = ref<TableTheme>()
const hasTheme = ref(false)

watch(handleElement, () => {
  if (!handleElement.value || handleElement.value.type !== 'table') return
  
  theme.value = handleElement.value.theme
  hasTheme.value = !!theme.value
}, { deep: true, immediate: true })

const { addHistorySnapshot } = useHistorySnapshot()

const updateElement = (props: Partial<PPTTableElement>) => {
  slidesStore.updateElement({ id: handleElementId.value, props })
  addHistorySnapshot()
}

// 设置单元格内容文本样式
const updateTextAttrs = (textAttrProp: Partial<TableCellStyle>) => {
  if (!('backcolor' in textAttrProp || 'align' in textAttrProp || 'vAlign' in textAttrProp)) {
    emitter.emit(EmitterEvents.TABLE_TEXT_COMMAND, { targetId: handleElementId.value, attrs: textAttrProp })
    return
  }
  const _handleElement = handleElement.value as PPTTableElement

  const data: TableCell[][] = JSON.parse(JSON.stringify(_handleElement.data))

  for (let i = 0; i < data.length; i++) {
    for (let j = 0; j < data[i].length; j++) {
      if (!selectedCells.value.length || selectedCells.value.includes(`${i}_${j}`)) {
        const style = data[i][j].style || {}
        data[i][j].style = { ...style, ...textAttrProp }
      }
    }
  }
  updateElement({ data })
}

// Xóa hết viền ô đã tô của các ô đang chọn (không chọn ô nào thì xóa cả bảng),
// trả viền về mặc định theo viền ngoài của bảng.
const clearCellBorder = () => {
  const _handleElement = handleElement.value as PPTTableElement
  lastUniformApply.value = null

  const data: TableCell[][] = JSON.parse(JSON.stringify(_handleElement.data))

  for (let i = 0; i < data.length; i++) {
    for (let j = 0; j < data[i].length; j++) {
      if (!selectedCells.value.length || selectedCells.value.includes(`${i}_${j}`)) {
        const style = { ...(data[i][j].style || {}) }
        delete style.border
        data[i][j].style = style
      }
    }
  }
  updateElement({ data })
}

// 更新表格主题：主题色、标题行、汇总行、第一列、最后一列
const updateTheme = (themeProp: Partial<TableTheme>) => {
  if (!theme.value) return
  const _theme = { ...theme.value, ...themeProp }
  updateElement({ theme: _theme })
}

// 开启/关闭表格主题
const toggleTheme = (checked: boolean) => {
  if (checked) {
    const props = {
      theme: {
        color: themeColor.value,
        rowHeader: true,
        rowFooter: false,
        colHeader: false,
        colFooter: false,
      }
    }
    updateElement(props)
  }
  else {
    slidesStore.removeElementProps({ id: handleElementId.value, propName: 'theme' })
    addHistorySnapshot()
  }
}

const emitTableCommand = (command: TableCommand['command'], position?: TableCommand['position']) => {
  emitter.emit(EmitterEvents.TABLE_COMMAND, {
    targetId: handleElementId.value,
    command,
    position,
  })
}
</script>

<style lang="scss" scoped>
.row {
  width: 100%;
  display: flex;
  align-items: center;
  margin-bottom: 10px;
}
.theme-switch {
  margin-bottom: 18px;
}
.switch-wrapper {
  text-align: right;
}
.popover-btn {
  width: 32px;
  padding: 0 3px;
}
// Nút "Thêm hàng"/"Thêm cột" hẹp: không cho chữ xuống dòng (rớt chữ khỏi nút
// khi rê vào) — theo cách đã sửa cho 3 nút Vị trí viền trong ElementOutline.
.row-col-btn {
  min-width: 0;
  padding: 0 6px;
  letter-spacing: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}
.option {
  height: 32px;
  padding: 0 5px;
  border-radius: $borderRadius;

  &:hover {
    background-color: rgba($color: $themeColor, $alpha: .05);
    cursor: pointer;
  }
}
</style>
