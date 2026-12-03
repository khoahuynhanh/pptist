<template>
  <div class="text-style-panel">
    <div class="group">
      <div class="group-title">Định dạng</div>
      <RichTextBase />
    </div>
    <Divider :margin="8" />

    <div class="group">
      <div class="group-title">Khoảng cách</div>
      <div class="row">
        <div class="row-label">Khoảng cách dòng:</div>
        <Select class="row-control"
          :value="lineHeight || 1"
          @update:value="value => updateText({ lineHeight: value as number })"
          :options="lineHeightOptions.map(item => ({
            label: item + ' lần', value: item
          }))"
        >
          <template #icon>
            <i-icon-park-outline:row-height />
          </template>
        </Select>
      </div>
      <div class="row">
        <div class="row-label">Khoảng cách đoạn:</div>
        <Select class="row-control"
          :value="paragraphSpace || 0"
          @update:value="value => updateText({ paragraphSpace: value as number })"
          :options="paragraphSpaceOptions.map(item => ({
            label: item + 'px', value: item
          }))"
        >
          <template #icon>
            <i-icon-park-outline:vertical-spacing-between-items />
          </template>
        </Select>
      </div>
      <div class="row">
        <div class="row-label">Khoảng cách chữ:</div>
        <Select class="row-control"
          :value="wordSpace || 0"
          @update:value="value => updateText({ wordSpace: value as number })"
          :options="wordSpaceOptions.map(item => ({
            label: item + 'px', value: item
          }))"
        >
          <template #icon>
            <i-icon-park-outline:fullwidth />
          </template>
        </Select>
      </div>
      <div class="row">
        <div class="row-label">Tô hộp văn bản:</div>
        <Popover trigger="click" class="row-control">
          <template #content>
            <ColorPicker
              :modelValue="fill"
              @update:modelValue="value => updateText({ fill: value })"
            />
          </template>
          <ColorButton :color="fill" />
        </Popover>
      </div>
    </div>

    <Divider :margin="8" />

    <div class="group">
      <div class="group-title">Căn lề trong</div>
      <div class="row inset-row">
        <NumberInput
          :min="0"
          :max="50"
          :value="inset[0]"
          @update:value="value => updateInset(0, value)"
        >
          <template #prefix>Lề trên:</template>
        </NumberInput>
        <NumberInput
          :min="0"
          :max="50"
          :value="inset[2]"
          @update:value="value => updateInset(2, value)"
        >
          <template #prefix>Lề dưới:</template>
        </NumberInput>
      </div>
      <div class="row inset-row">
        <NumberInput
          :min="0"
          :max="50"
          :value="inset[3]"
          @update:value="value => updateInset(3, value)"
        >
          <template #prefix>Lề trái:</template>
        </NumberInput>
        <NumberInput
          :min="0"
          :max="50"
          :value="inset[1]"
          @update:value="value => updateInset(1, value)"
        >
          <template #prefix>Lề phải:</template>
        </NumberInput>
      </div>
    </div>

    <Divider :margin="8" />
    <div class="group">
      <div class="group-title">Chiều cao</div>
      <div class="row">
        <div class="row-label">Chiều cao cố định:</div>
        <div class="switch-wrapper">
          <Switch
            :value="fixedHeight"
            @update:value="value => updateFixedHeight(value)"
          />
        </div>
      </div>
      <RadioGroup
        class="row"
        button-style="solid"
        :value="vAlign"
        @update:value="value => updateText({ vAlign: value as TextAlignVertical })"
        v-if="fixedHeight"
      >
        <RadioButton value="top" v-tooltip="'Căn trên'" class="grow"><i-icon-park-outline:align-text-top-one /></RadioButton>
        <RadioButton value="middle" v-tooltip="'Căn giữa dọc'" class="grow"><i-icon-park-outline:align-text-middle-one /></RadioButton>
        <RadioButton value="bottom" v-tooltip="'Căn dưới'" class="grow"><i-icon-park-outline:align-text-bottom-one /></RadioButton>
      </RadioGroup>
    </div>
    <Divider :margin="8" />
    <ElementOutline />
    <Divider :margin="8" />
    <ElementShadow />
    <Divider :margin="8" />
    <ElementOpacity />
  </div>
</template>

<script lang="ts" setup>
import { ref, watch } from 'vue'
import { storeToRefs } from 'pinia'
import { useMainStore, useSlidesStore } from '@/store'
import type { PPTTextElement, TextAlignVertical, TextInset } from '@/types/slides'
import emitter, { EmitterEvents } from '@/utils/emitter'
import useHistorySnapshot from '@/hooks/useHistorySnapshot'

import ElementOpacity from '../common/ElementOpacity.vue'
import ElementOutline from '../common/ElementOutline.vue'
import ElementShadow from '../common/ElementShadow.vue'
import RichTextBase from '../common/RichTextBase.vue'
import ColorButton from '@/components/ColorButton.vue'
import ColorPicker from '@/components/ColorPicker/index.vue'
import Divider from '@/components/Divider.vue'
import NumberInput from '@/components/NumberInput.vue'
import RadioButton from '@/components/RadioButton.vue'
import RadioGroup from '@/components/RadioGroup.vue'
import Select from '@/components/Select.vue'
import Switch from '@/components/Switch.vue'
import Popover from '@/components/Popover.vue'

const mainStore = useMainStore()
const slidesStore = useSlidesStore()
const { handleElement, handleElementId } = storeToRefs(mainStore)

const { addHistorySnapshot } = useHistorySnapshot()

const updateText = (props: Partial<PPTTextElement>) => {
  slidesStore.updateElement({ id: handleElementId.value, props })
  addHistorySnapshot()
}

const fill = ref<string>('#000')
const lineHeight = ref<number>()
const wordSpace = ref<number>()
const paragraphSpace = ref<number>()
const inset = ref<TextInset>([10, 10, 10, 10])
const fixedHeight = ref(false)
const vAlign = ref<TextAlignVertical>('top')

watch(handleElement, () => {
  if (!handleElement.value || handleElement.value.type !== 'text') return

  fill.value = handleElement.value.fill || '#fff'
  lineHeight.value = handleElement.value.lineHeight || 1.5
  wordSpace.value = handleElement.value.wordSpace || 0
  paragraphSpace.value = handleElement.value.paragraphSpace === undefined ? 5 : handleElement.value.paragraphSpace
  inset.value = handleElement.value.inset || [10, 10, 10, 10]
  fixedHeight.value = !!handleElement.value.fixedHeight
  vAlign.value = handleElement.value.vAlign || 'top'
  emitter.emit(EmitterEvents.SYNC_RICH_TEXT_ATTRS_TO_STORE)
}, { deep: true, immediate: true })

const lineHeightOptions = [0.9, 1.0, 1.15, 1.2, 1.4, 1.5, 1.8, 2.0, 2.5, 3.0]
const wordSpaceOptions = [0, 1, 2, 3, 4, 5, 6, 8, 10]
const paragraphSpaceOptions = [0, 5, 10, 15, 20, 25, 30, 40, 50, 80]

const updateInset = (index: number, value: number) => {
  const _inset: TextInset = [...inset.value]
  _inset[index] = value
  updateText({ inset: _inset })
}

const updateFixedHeight = (fixed: boolean) => {
  if (fixed) updateText({ fixedHeight: true, vAlign: vAlign.value || 'top' })
  else {
    slidesStore.removeElementProps({ id: handleElementId.value, propName: ['fixedHeight', 'vAlign'] })
    addHistorySnapshot()
  }
}
</script>

<style lang="scss" scoped>
.text-style-panel {
  user-select: none;
}
.group {
  margin-bottom: 4px;

  &:last-child {
    margin-bottom: 0;
  }
}
.group-title {
  font-size: 11px;
  color: #a6a6a6;
  letter-spacing: .5px;
  margin-bottom: 6px;
}
.row {
  width: 100%;
  display: flex;
  align-items: center;
  margin-bottom: 8px;

  &:last-child {
    margin-bottom: 0;
  }
}
.row-label {
  width: 40%;
  flex: none;
}
.row-control {
  width: 60%;
  flex: none;
}
.grow {
  flex: 1;
  min-width: 0;
}
.switch-wrapper {
  width: 60%;
  text-align: right;
}
.inset-row {
  gap: 10px;

  > * {
    flex: 1 1 0;
    min-width: 0;
  }
}
</style>
