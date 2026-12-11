<template>
  <div class="slide-design-panel">
    <!-- Bố cục slide: tiêu đề 1 dòng riêng, nút Gợi ý bố cục xuống dòng dưới, full-width canh trái cho cân với các nút khác -->
    <div class="title compact-title">Bố cục slide</div>
    <div class="row">
      <Button style="flex: 1; height: auto; min-height: 32px; line-height: 1.4; white-space: normal; padding: 6px 8px; letter-spacing: 0; text-align: left;" :disabled="!currentSlide" @click="layoutSuggestVisible = true">Gợi ý bố cục</Button>
    </div>

    <div class="title compact-title">Tô nền</div>
    <div class="row compact-row">
      <Select
        style="flex: 1;"
        :value="background.type"
        @update:value="value => updateBackgroundType(value as 'gradient' | 'image' | 'solid')"
        :options="[
          { label: 'Màu', value: 'solid' },
          { label: 'Ảnh', value: 'image' },
          { label: 'Chuyển sắc', value: 'gradient' },
        ]"
      />
      <div style="width: 10px;"></div>

      <Popover trigger="click" v-if="background.type === 'solid'" style="flex: 1;">
        <template #content>
          <ColorPicker
            :modelValue="background.color"
            @update:modelValue="color => updateBackground({ color })"
          />
        </template>
        <ColorButton :color="background.color || '#fff'" />
      </Popover>

      <Select
        style="flex: 1;"
        :value="background.image?.size || 'cover'"
        @update:value="value => updateImageBackground({ size: value as SlideBackgroundImageSize })"
        v-else-if="background.type === 'image'"
        :options="[
          { label: 'Vừa khung', value: 'contain' },
          { label: 'Lát gạch', value: 'repeat' },
          { label: 'Phủ kín', value: 'cover' },
        ]"
      />

      <Select
        style="flex: 1;"
        :value="background.gradient?.type || ''"
        @update:value="value => updateGradientBackground({ type: value as GradientType })"
        v-else
        :options="[
          { label: 'Tuyến tính', value: 'linear' },
          { label: 'Tỏa tròn', value: 'radial' },
        ]"
      />
    </div>

    <div class="background-image-wrapper" v-if="background.type === 'image'">
      <FileInput @change="files => uploadBackgroundImage(files)">
        <div class="background-image">
          <div class="content" :style="{ backgroundImage: `url(${background.image?.src})` }">
            <i-icon-park-outline:plus />
          </div>
        </div>
      </FileInput>
    </div>

    <div class="background-gradient-wrapper" v-if="background.type === 'gradient'">
      <div class="row">
        <GradientBar
          :value="background.gradient?.colors || []"
          :index="currentGradientIndex"
          @update:value="value => updateGradientBackground({ colors: value })"
          @update:index="index => currentGradientIndex = index"
        />
      </div>
      <div class="row">
        <div style="width: 40%;">Khối màu:</div>
        <Popover trigger="click" style="width: 60%;">
          <template #content>
            <ColorPicker
              :modelValue="background.gradient!.colors[currentGradientIndex].color"
              @update:modelValue="value => updateGradientBackgroundColors(value)"
            />
          </template>
          <ColorButton :color="background.gradient!.colors[currentGradientIndex].color" />
        </Popover>
      </div>
      <div class="row" v-if="background.gradient?.type === 'linear'">
        <div style="width: 40%;">Góc chuyển sắc:</div>
        <Slider
          :min="0"
          :max="360"
          :step="15"
          :value="background.gradient.rotate || 0"
          @update:value="value => updateGradientBackground({ rotate: value as number })"
          style="width: 60%;"
        />
      </div>
    </div>

    <!-- Checkbox một lần: bấm để áp dụng nền cho tất cả slide, không giữ trạng thái -->
    <div class="row compact-row check-row">
      <Checkbox :value="false" @update:value="() => applyBackgroundAllSlide()">Áp dụng nền cho tất cả</Checkbox>
    </div>

    <div class="row compact-row viewport-row">
      <Select
        style="flex: 1 1 120px; min-width: 0;"
        defaultLabel="Tùy chỉnh"
        :value="viewportRatio"
        @update:value="value => updateViewportRatio(value)"
        :options="[
          { label: 'Màn rộng 16 : 9', value: 0.5625 },
          { label: 'Màn rộng 16 : 10', value: 0.625 },
          { label: 'Chuẩn 4 : 3', value: 0.75 },
          { label: 'Giấy A3 / A4', value: 0.70710678 },
          { label: 'Dọc A3 / A4', value: 1.41421356 },
          { label: 'Tùy chỉnh', value: 'custom' },
        ]"
      />
      <span class="canvas-size-inline">{{ toFixed(viewportSize) }} × {{ toFixed(viewportSize * viewportRatio) }}</span>
    </div>

    <div class="row compact-row" v-if="masterLine">
      <div class="master-name compact-master">{{ masterLine.text }}<span v-if="masterLine.isDefault"> • Mặc định</span></div>
    </div>

    <div class="row" v-if="hasMaster">
      <div style="width: 70%;">Ẩn phần tử master</div>
      <Switch :value="!!currentSlide.hideMaster" @update:value="value => updateHideMaster(value)" />
    </div>

    <Divider />

    <div class="title">
      <span>Chủ đề toàn cục</span>
      <span class="more" @click="moreThemeConfigsVisible = !moreThemeConfigsVisible">
        <span class="text">Thêm</span>
        <i-icon-park-outline:down v-if="moreThemeConfigsVisible" />
        <i-icon-park-outline:right v-else />
      </span>
    </div>
    <div class="row theme-font-row">
      <div class="theme-font-label">Font chữ:</div>
      <Select
        style="width: 100%;"
        :value="theme.fontName"
        search
        searchLabel="Tìm font chữ"
        autofocus
        @update:value="value => updateTheme({ fontName: value as string })"
        :options="FONTS"
      />
    </div>
    <div class="row">
      <div style="width: 40%;">Màu chữ:</div>
      <Popover trigger="click" style="width: 60%;">
        <template #content>
          <ColorPicker
            :modelValue="theme.fontColor"
            @update:modelValue="value => updateTheme({ fontColor: value })"
          />
        </template>
        <ColorButton :color="theme.fontColor" />
      </Popover>
    </div>
    <div class="row">
      <div style="width: 40%;">Màu nền:</div>
      <Popover trigger="click" style="width: 60%;">
        <template #content>
          <ColorPicker
            :modelValue="theme.backgroundColor"
            @update:modelValue="value => updateTheme({ backgroundColor: value })"
          />
        </template>
        <ColorButton :color="theme.backgroundColor" />
      </Popover>
    </div>
    <div class="row">
      <div style="width: 40%;">Màu chủ đề:</div>
      <ColorListButton style="width: 60%;" :colors="theme.themeColors" @click="themeColorsSettingVisible = true" />
    </div>

    <template v-if="moreThemeConfigsVisible">
      <div class="row">
        <div style="width: 40%;">Kiểu viền:</div>
        <SelectCustom style="width: 60%;">
          <template #options>
            <div class="option" v-for="item in lineStyleOptions" :key="item" @click="updateTheme({ outline: { ...theme.outline, style: item } })">
              <SVGLine :type="item" />
            </div>
          </template>
          <template #label>
            <SVGLine :type="theme.outline.style" />
          </template>
        </SelectCustom>
      </div>
      <div class="row">
        <div style="width: 40%;">Màu viền:</div>
        <Popover trigger="click" style="width: 60%;">
          <template #content>
            <ColorPicker
              :modelValue="theme.outline.color"
              @update:modelValue="value => updateTheme({ outline: { ...theme.outline, color: value } })"
            />
          </template>
          <ColorButton :color="theme.outline.color || '#000'" />
        </Popover>
      </div>
      <div class="row">
        <div style="width: 40%;">Độ dày viền:</div>
        <NumberInput
          :value="theme.outline.width || 0"
          @update:value="value => updateTheme({ outline: { ...theme.outline, width: value } })"
          style="width: 60%;"
        />
      </div>
      <div class="row" style="height: 30px;">
        <div style="width: 40%;">Bóng ngang:</div>
        <Slider
          style="width: 60%;"
          :min="-20"
          :max="20"
          :step="1"
          :value="theme.shadow.h"
          @update:value="value => updateTheme({ shadow: { ...theme.shadow, h: value as number } })"
        />
      </div>
      <div class="row" style="height: 30px;">
        <div style="width: 40%;">Bóng dọc:</div>
        <Slider
          style="width: 60%;"
          :min="-20"
          :max="20"
          :step="1"
          :value="theme.shadow.v"
          @update:value="value => updateTheme({ shadow: { ...theme.shadow, v: value as number } })"
        />
      </div>
      <div class="row" style="height: 30px;">
        <div style="width: 40%;">Độ mờ:</div>
        <Slider
          style="width: 60%;"
          :min="1"
          :max="30"
          :step="1"
          :value="theme.shadow.blur"
          @update:value="value => updateTheme({ shadow: { ...theme.shadow, blur: value as number } })"
        />
      </div>
      <div class="row">
        <div style="width: 40%;">Màu bóng:</div>
        <Popover trigger="click" style="width: 60%;">
          <template #content>
            <ColorPicker
              :modelValue="theme.shadow.color"
              @update:modelValue="value => updateTheme({ shadow: { ...theme.shadow, color: value } })"
            />
          </template>
          <ColorButton :color="theme.shadow.color" />
        </Popover>
      </div>
    </template>

    <div class="row">
      <Button style="flex: 1; height: auto; min-height: 32px; line-height: 1.4; white-space: normal; padding: 6px 8px; letter-spacing: 0; text-align: left;" @click="applyThemeToAllSlides(moreThemeConfigsVisible)"><i-icon-park-outline:check /> Áp dụng chủ đề cho tất cả</Button>
    </div>

    <div class="row">
      <Button style="flex: 1; height: auto; min-height: 32px; line-height: 1.4; white-space: normal; padding: 6px 8px; letter-spacing: 0; text-align: left;" @click="applyFontToAllSlides(theme.fontName)"><i-icon-park-outline:check /> Đồng nhất font chữ toàn cục</Button>
    </div>

    <div class="row">
      <Button style="flex: 1; height: auto; min-height: 32px; line-height: 1.4; white-space: normal; padding: 6px 8px; letter-spacing: 0; text-align: left;" @click="fontColorDialogVisible = true"><i-icon-park-outline:check /> Đổi font & màu toàn bài</Button>
    </div>

    <Divider />

    <div class="title">Đổi màu đồng loạt</div>

    <div class="row">
      <div style="width: 40%;">Màu cũ:</div>
      <Select
        v-if="colorOptions.length"
        style="flex: 1; margin-right: 8px;"
        :value="sourceColor"
        :options="colorOptions"
        @update:value="value => pickSourceColor(value as string)"
      />
      <div v-else class="no-color">Chưa có màu</div>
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

    <div class="row">
      <div style="width: 40%;">Màu mới:</div>
      <Popover trigger="click" style="width: 60%;">
        <template #content>
          <ColorPicker
            :modelValue="newColor"
            @update:modelValue="value => newColor = value"
          />
        </template>
        <ColorButton :color="newColor" />
      </Popover>
    </div>

    <div class="row">
      <Button style="flex: 1; height: auto; min-height: 32px; line-height: 1.4; white-space: normal; padding: 6px 8px; letter-spacing: 0; text-align: left;" type="primary" :disabled="!canReplaceColor" @click="applyColorReplaceAll()"><i-icon-park-outline:check /> Đổi đồng loạt</Button>
    </div>

    <Divider />

    <div class="font-size-compact">
      <div class="title">Đổi cỡ chữ</div>
      <div class="font-size-row">
        <label class="font-size-field">
          <span>Cỡ cũ</span>
          <NumberInput
            :value="oldFontSize"
            :min="0"
            :max="500"
            :step="0.5"
            @update:value="value => oldFontSize = value"
          />
        </label>
        <div class="font-size-arrow">→</div>
        <label class="font-size-field">
          <span>Cỡ mới</span>
          <NumberInput
            :value="newFontSize"
            :min="0"
            :max="500"
            :step="0.5"
            @update:value="value => newFontSize = value"
          />
        </label>
      </div>

      <div class="font-size-foot">
        <Checkbox :value="applyFontSizeAllSlides" @update:value="value => applyFontSizeAllSlides = value">Tất cả slide</Checkbox>
      </div>

      <div class="row">
        <Button style="flex: 1; height: auto; min-height: 32px; line-height: 1.4; white-space: normal; padding: 6px 8px; letter-spacing: 0; text-align: left;" type="primary" :disabled="!canReplaceFontSize" @click="applyFontSizeReplaceAll()"><i-icon-park-outline:check /> Đổi cỡ chữ</Button>
      </div>
    </div>
  </div>

  <Modal
    v-model:visible="themeColorsSettingVisible"
    :width="310"
    @closed="themeColorsSettingVisible = false"
  >
    <ThemeColorsSetting @close="themeColorsSettingVisible = false" />
  </Modal>

  <Modal
    v-model:visible="customViewportSizeVisible"
    :width="300"
    @closed="customViewportSizeVisible = false"
  >
    <ViewportSizeSetting @close="customViewportSizeVisible = false" />
  </Modal>

  <Modal
    v-model:visible="layoutSuggestVisible"
    :width="640"
    @closed="layoutSuggestVisible = false"
  >
    <LayoutSuggestDialog @close="layoutSuggestVisible = false" />
  </Modal>

  <Modal
    v-model:visible="fontColorDialogVisible"
    :width="360"
    @closed="fontColorDialogVisible = false"
  >
    <FontColorDialog @close="fontColorDialogVisible = false" />
  </Modal>
</template>

<script lang="ts" setup>
import { computed, onMounted, ref, watch } from 'vue'
import tinycolor from 'tinycolor2'
import { storeToRefs } from 'pinia'
import { useMainStore, useSlidesStore } from '@/store'
import type {
  Gradient,
  GradientType,
  SlideBackground,
  SlideBackgroundType,
  SlideTheme,
  SlideBackgroundImage,
  SlideBackgroundImageSize,
  LineStyleType,
} from '@/types/slides'
import { FONTS } from '@/configs/font'
import useHistorySnapshot from '@/hooks/useHistorySnapshot'
import useSlideTheme from '@/hooks/useSlideTheme'
import useFontColorReplace from '@/hooks/useFontColorReplace'
import message from '@/utils/message'
import { compressImageFile } from '@/utils/imageCompress'
import { toFixed } from '@/utils/common'

import ThemeColorsSetting from './ThemeColorsSetting.vue'
import FontColorDialog from './FontColorDialog.vue'
import ViewportSizeSetting from './ViewportSizeSetting.vue'
import LayoutSuggestDialog from '@/components/LayoutSuggestDialog.vue'
import SVGLine from '../common/SVGLine.vue'
import ColorButton from '@/components/ColorButton.vue'
import ColorListButton from '@/components/ColorListButton.vue'
import FileInput from '@/components/FileInput.vue'
import ColorPicker from '@/components/ColorPicker/index.vue'
import Divider from '@/components/Divider.vue'
import Slider from '@/components/Slider.vue'
import Switch from '@/components/Switch.vue'
import Button from '@/components/Button.vue'
import Select from '@/components/Select.vue'
import Popover from '@/components/Popover.vue'
import SelectCustom from '@/components/SelectCustom.vue'
import NumberInput from '@/components/NumberInput.vue'
import Checkbox from '@/components/Checkbox.vue'
import Modal from '@/components/Modal.vue'
import GradientBar from '@/components/GradientBar.vue'

const slidesStore = useSlidesStore()
const mainStore = useMainStore()
const { slides, currentSlide, slideIndex, viewportRatio, viewportSize, theme, masters, defaultLayoutId, defaultLayout, editingMaster, editingLayout } = storeToRefs(slidesStore)
const { isEditingMaster } = storeToRefs(mainStore)

const moreThemeConfigsVisible = ref(false)
const themeColorsSettingVisible = ref(false)
const customViewportSizeVisible = ref(false)
const layoutSuggestVisible = ref(false)
const fontColorDialogVisible = ref(false)
const currentGradientIndex = ref(0)
const lineStyleOptions = ref<LineStyleType[]>(['solid', 'dashed', 'dotted'])

const background = computed(() => {
  if (!currentSlide.value.background) {
    return {
      type: 'solid',
      value: '#fff',
    } as SlideBackground
  }
  return currentSlide.value.background
})

const { addHistorySnapshot } = useHistorySnapshot()
const {
  applyThemeToAllSlides,
  applyFontToAllSlides,
} = useSlideTheme()
const { listDeckColors, countColorUsage, applyColorReplace, listDeckFontSizes, countFontSizeUsage, applyFontSizeReplace } = useFontColorReplace()

// Đổi màu đồng loạt: màu cũ mặc định là màu dùng nhiều nhất trong bài;
// màu mới mặc định #2563EB (trừ khi màu cũ đã là #2563EB thì lấy #E11D48)
const sourceColor = ref('')
const newColor = ref('#2563EB')
const colorOptions = computed(() => listDeckColors().map(c => ({
  label: tinycolor(c.color).toHexString(),
  value: c.color,
})))

const pickSourceColor = (value: string) => {
  sourceColor.value = tinycolor(value).setAlpha(1).toRgbString()
}

const replaceColorCount = computed(() => sourceColor.value ? countColorUsage(sourceColor.value) : 0)
const replaceSameColor = computed(() => {
  if (!sourceColor.value) return false
  return tinycolor(sourceColor.value).setAlpha(1).toHexString() === tinycolor(newColor.value).setAlpha(1).toHexString()
})
const replacePreviewText = computed(() => {
  if (!sourceColor.value) return ''
  const hex = tinycolor(sourceColor.value).toHexString()
  if (replaceColorCount.value === 0) return `Không có đối tượng nào dùng màu ${hex}`
  return `Màu ${hex} đang dùng ở ${replaceColorCount.value} phần tử`
})
const canReplaceColor = computed(() => !!sourceColor.value && replaceColorCount.value > 0 && !replaceSameColor.value)

const applyColorReplaceAll = () => {
  const result = applyColorReplace(sourceColor.value, newColor.value)
  if (!result) return
  message.success(`Đã đổi màu cho ${result.colorChanged} đối tượng`)
}

// Đổi cỡ chữ: cỡ cũ mặc định là cỡ dùng nhiều nhất trong bài;
// ô cỡ mới để 0 (chưa nhập) để người dùng gõ vào
const oldFontSize = ref(0)
const newFontSize = ref(0)
const applyFontSizeAllSlides = ref(true)

const replaceFontSizeCount = computed(() => oldFontSize.value > 0 ? countFontSizeUsage(oldFontSize.value, applyFontSizeAllSlides.value) : 0)
const replaceFontSizePreviewText = computed(() => {
  if (!(oldFontSize.value > 0)) return ''
  const scope = applyFontSizeAllSlides.value ? 'trên toàn bài' : 'ở slide hiện tại'
  if (replaceFontSizeCount.value === 0) return `Không có đoạn chữ nào có cỡ ${oldFontSize.value} ${scope}`
  return `Cỡ ${oldFontSize.value} đang dùng ở ${replaceFontSizeCount.value} đoạn chữ ${scope}`
})
const canReplaceFontSize = computed(() => oldFontSize.value > 0 && newFontSize.value > 0 && oldFontSize.value !== newFontSize.value && replaceFontSizeCount.value > 0)

const applyFontSizeReplaceAll = () => {
  const result = applyFontSizeReplace(oldFontSize.value, newFontSize.value, applyFontSizeAllSlides.value)
  if (!result) return
  message.success(`Đã đổi cỡ chữ cho ${result.changed} đối tượng`)
}

onMounted(() => {
  const colors = listDeckColors()
  sourceColor.value = colors[0]?.color ?? ''
  if (sourceColor.value && tinycolor(sourceColor.value).setAlpha(1).toHexString() === '#2563EB') {
    newColor.value = '#E11D48'
  }
  oldFontSize.value = listDeckFontSizes()[0]?.size ?? 0
})

// Đổi bài / sửa màu xong mà màu cũ không còn trong bài thì chọn lại màu dùng nhiều nhất
watch(colorOptions, options => {
  if (!options.length) {
    sourceColor.value = ''
    return
  }
  if (!options.some(o => o.value === sourceColor.value)) {
    sourceColor.value = options[0].value
  }
})

// Thứ đang hiển thị ở dòng Master/Layout: ở chế độ thường là layout của slide
// hiện tại (slide chưa chọn layout thì dùng layout mặc định); ở chế độ sửa
// master thì là thứ đang sửa (master cha hoặc layout con)
const currentLayoutInfo = computed(() => {
  if (isEditingMaster.value) {
    if (editingLayout.value && editingMaster.value) {
      return { kind: 'layout' as const, layout: editingLayout.value, master: editingMaster.value }
    }
    if (editingMaster.value) {
      return { kind: 'master' as const, master: editingMaster.value }
    }
    return null
  }
  const slideLayoutId = currentSlide.value?.layoutId
  const ownMaster = (masters.value || []).find(master => (master.layouts || []).some(layout => layout.id === slideLayoutId))
  const ownLayout = ownMaster?.layouts.find(layout => layout.id === slideLayoutId)
  if (ownMaster && ownLayout) return { kind: 'layout' as const, layout: ownLayout, master: ownMaster }
  const def = defaultLayout.value
  if (def) return { kind: 'layout' as const, layout: def.layout, master: def.master }
  return null
})

// Dòng thông tin layout gọn: "<tên layout> • <tên master>", riêng khi đang sửa
// master cha thì chỉ "<tên master>"; huy hiệu "• Mặc định" so sánh theo id
// như trước (giờ so theo layoutId mặc định)
const masterLine = computed(() => {
  const info = currentLayoutInfo.value
  if (!info) return null
  if (info.kind === 'master') {
    return {
      text: `${info.master.name}`,
      isDefault: (info.master.layouts || []).some(layout => layout.id === defaultLayoutId.value),
    }
  }
  return {
    text: `${info.layout.name} • ${info.master.name}`,
    isDefault: info.layout.id === defaultLayoutId.value,
  }
})

// Chỉ hiện công tắc ẩn master khi master/layout đang áp có phần tử
const hasMaster = computed(() => {
  const info = currentLayoutInfo.value
  if (!info) return false
  const masterCount = (info.master.elements || []).length
  const layoutCount = info.kind === 'layout' ? (info.layout.elements || []).length : 0
  return masterCount + layoutCount > 0
})
const updateHideMaster = (value: boolean) => {
  slidesStore.updateSlide({ hideMaster: value })
  addHistorySnapshot()
}

watch(slideIndex, () => {
  currentGradientIndex.value = 0
})

// 设置背景模式：纯色、图片、渐变色
const updateBackgroundType = (type: SlideBackgroundType) => {
  if (type === 'solid') {
    const newBackground: SlideBackground = {
      ...background.value,
      type: 'solid',
      color: background.value.color || '#fff',
    }
    slidesStore.updateSlide({ background: newBackground })
  }
  else if (type === 'image') {
    const newBackground: SlideBackground = {
      ...background.value,
      type: 'image',
      image: background.value.image || {
        src: '',
        size: 'cover',
      },
    }
    slidesStore.updateSlide({ background: newBackground })
  }
  else {
    const newBackground: SlideBackground = {
      ...background.value,
      type: 'gradient',
      gradient: background.value.gradient || {
        type: 'linear',
        colors: [
          { pos: 0, color: '#fff' },
          { pos: 100, color: '#fff' },
        ],
        rotate: 0,
      },
    }
    currentGradientIndex.value = 0
    slidesStore.updateSlide({ background: newBackground })
  }
  addHistorySnapshot()
}

// 设置背景
const updateBackground = (props: Partial<SlideBackground>) => {
  slidesStore.updateSlide({ background: { ...background.value, ...props } })
  addHistorySnapshot()
}

// 设置渐变背景
const updateGradientBackground = (props: Partial<Gradient>) => {
  updateBackground({ gradient: { ...background.value.gradient!, ...props } })
}
const updateGradientBackgroundColors = (color: string) => {
  const colors = background.value.gradient!.colors.map((item, index) => {
    if (index === currentGradientIndex.value) return { ...item, color }
    return item
  })
  updateGradientBackground({ colors })
}

// 设置图片背景
const updateImageBackground = (props: Partial<SlideBackgroundImage>) => {
  updateBackground({ image: { ...background.value.image!, ...props } })
}

// 上传背景图片（nén trước khi gán làm nền slide）
const uploadBackgroundImage = (files: FileList) => {
  const imageFile = files[0]
  if (!imageFile) return
  compressImageFile(imageFile).then(({ dataUrl }) => {
    if (dataUrl) updateImageBackground({ src: dataUrl })
  })
}

// 应用当前页背景到全部页面
const applyBackgroundAllSlide = () => {
  const newSlides = slides.value.map(slide => {
    return {
      ...slide,
      background: currentSlide.value.background,
    }
  })
  slidesStore.setSlides(newSlides)
  addHistorySnapshot()
}

// 设置主题
const updateTheme = (themeProps: Partial<SlideTheme>) => {
  slidesStore.setTheme(themeProps)
}

// 设置画布尺寸（宽高比例）
const updateViewportRatio = (value: string | number) => {
  if (value === 'custom') {
    customViewportSizeVisible.value = true
    return
  }
  if (typeof value !== 'number') return
  slidesStore.setViewportRatio(value)
  addHistorySnapshot()
}
</script>

<style lang="scss" scoped>
.slide-design-panel {
  user-select: none;
  width: 100%;
  min-width: 0;
  overflow-x: hidden;
  box-sizing: border-box;
  text-align: left;
}

// Nội dung canh trái: hàng + tiêu đề + nút trong panel đều canh trái.
.row {
  justify-content: flex-start;
}
.slide-design-panel :deep(.button) {
  text-align: left;
}

.row {
  width: 100%;
  min-width: 0;
  display: flex;
  align-items: center;
  margin-bottom: 8px;
}

// Chống text/box tràn khỏi panel 228px: mọi con trực tiếp của .row
// đều được phép co lại dưới kích thước nội dung của nó.
.row > * {
  min-width: 0;
}
// Nhãn 40% không được dính vào ô điều khiển, và không được đẩy ô tràn ra ngoài.
.row > div:first-child {
  flex-shrink: 0;
}
// Tiêu đề không được đẩy nút ra ngoài panel: co lại + ... khi quá dài.
.title {
  min-width: 0;
  gap: 8px;
}
.title > span:first-child {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.compact-row .compact-title {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.compact-row .button {
  flex-shrink: 0;
}
// Hàng kích thước khung vẽ: Select co lại được, số kích thước không bị dính vào Select.
.viewport-row {
  flex-wrap: wrap;
  gap: 8px;
}
.viewport-row .canvas-size-inline {
  flex-shrink: 0;
}
// Checkbox: nhãn được xuống dòng thay vì tràn/cắt, ô tick không bị méo.
.check-row :deep(.checkbox),
.font-size-foot :deep(.checkbox) {
  height: auto;
  min-height: 20px;
  align-items: flex-start;
}
.check-row :deep(.checkbox-input),
.font-size-foot :deep(.checkbox-input) {
  flex-shrink: 0;
  margin-top: 2px;
}
.check-row :deep(.checkbox-label),
.font-size-foot :deep(.checkbox-label) {
  white-space: normal;
  line-height: 1.4;
}
.font-size-foot {
  margin-bottom: 8px;
}
// Mô tả / thông báo được ngắt từ thay vì tràn ngang.
.desc,
.info {
  overflow-wrap: break-word;
}

// Bố cục gọn (đầu panel Thiết kế): giảm khoảng cách dọc, xếp nhãn + điều khiển chung 1 hàng
.compact-row {
  margin-bottom: 8px;
}
.compact-title {
  margin-bottom: 8px;
}
.compact-row .compact-title {
  margin-bottom: 0;
}
.canvas-size-inline {
  color: #888;
  font-size: 12px;
  white-space: nowrap;
}
.compact-master {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

// Hàng font chủ đề: nhãn lên trên, Select full-width để tên font dài
// (vd "Franklin Gothic Medium") hiện đủ, không bị cắt như ô 60%.
.theme-font-row {
  flex-direction: column;
  align-items: stretch;
}

.theme-font-label {
  margin-bottom: 6px;
}

.title {
  display: flex;
  justify-content: space-between;
  margin-bottom: 8px;
  font-weight: 700;
  text-transform: uppercase;

  .more {
    cursor: pointer;
    text-transform: none;
    font-weight: 400;

    .text {
      font-size: 12px;
      margin-right: 3px;
    }
  }
}

.background-image-wrapper {
  margin-bottom: 10px;
}

.desc {
  margin-bottom: 10px;
  font-size: 12px;
  color: #888;
  line-height: 1.5;
}

// Đổi cỡ chữ gọn lại: cỡ cũ / mới nằm chung 1 hàng, checkbox và
// dòng thông báo nằm chung 1 hàng, bỏ dòng mô tả thừa.
// Unslop: khoảng cách theo lưới 4px, chữ phụ dùng token $textColorSecondary
// (#64748B, đủ tương phản AA trên nền trắng) thay cho #888/#999.
.font-size-compact .title {
  margin-bottom: 8px;
}
.font-size-row {
  display: flex;
  align-items: flex-end;
  gap: 8px;
  margin-bottom: 8px;
}
.font-size-field {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 12px;
  color: $textColorSecondary;
}
.font-size-field .number-input {
  width: 100%;
}
.font-size-arrow {
  padding-bottom: 8px;
  color: $textColorSecondary;
}
.font-size-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 8px;
}
.font-size-foot .info-inline {
  font-size: 12px;
  color: #666;
  line-height: 1.4;
  text-align: right;
}
.info {
  margin-bottom: 10px;
  font-size: 12px;
  color: #666;
  line-height: 1.5;
}

.no-color {
  flex: 1;
  margin-right: 8px;
  font-size: 13px;
  color: #999;
}

.background-image {
  height: 0;
  padding-bottom: 56.25%;
  border: 1px dashed $borderColor;
  border-radius: $borderRadius;
  position: relative;
  transition: all $transitionDelay;

  &:hover {
    border-color: $themeColor;
    color: $themeColor;
  }

  .content {
    @include absolute-0();

    display: flex;
    justify-content: center;
    align-items: center;
    background-position: center;
    background-size: contain;
    background-repeat: no-repeat;
    cursor: pointer;
  }
}

.master-name {
  width: 100%;
  color: #888;
  font-size: 12px;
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
