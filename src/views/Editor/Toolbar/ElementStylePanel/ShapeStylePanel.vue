<template>
  <div class="shape-style-panel">
    <div class="title">
      <span>Nhấn để đổi hình</span>
      <i-icon-park-outline:down />
    </div>
    <div class="shape-pool">
      <div class="category" v-for="item in SHAPE_LIST" :key="item.type">
        <div class="shape-list">
          <ShapeItemThumbnail 
            class="shape-item"
            v-for="(shape, index) in item.children"
            :key="index"
            :shape="shape"
            @click="changeShape(shape)"
          />
        </div>
      </div>
    </div>

    <template v-if="showRadius">
      <div class="row">
        <div style="width: 40%;">Bo góc:</div>
        <NumberInput
          :min="0"
          :max="maxRadius"
          :step="1"
          :value="radius"
          @update:value="value => updateRadius(value)"
          style="width: 60%;"
        />
      </div>
    </template>

    <div class="row">
      <CheckboxButton
        style="flex: 1;"
        :checked="isEditingShapePoints"
        @click="toggleEditShapePoints()"
      >Sửa điểm</CheckboxButton>
    </div>

    <div class="row" v-if="isEditingShapePoints">
      <CheckboxButton
        style="flex: 1;"
        :checked="snapToGrid"
        @click="toggleSnapToGrid()"
      >Bám lưới</CheckboxButton>
    </div>

    <ElementFlip />

    <Divider />

    <div class="row">
      <Select 
        style="flex: 1;" 
        :value="fillType" 
        @update:value="value => updateFillType(value as 'fill' | 'gradient' | 'pattern')"
        :options="[
          { label: 'Đơn sắc', value: 'fill' },
          { label: 'Chuyển sắc', value: 'gradient' },
          { label: 'Ảnh', value: 'pattern' },
        ]"
      />
      <div style="width: 10px;" v-if="fillType !== 'pattern'"></div>
      <Popover trigger="click" v-if="fillType === 'fill'" style="flex: 1;">
        <template #content>
          <ColorPicker
            :modelValue="fill"
            @update:modelValue="value => updateFill(value)"
          />
        </template>
        <ColorButton :color="fill" />
      </Popover>
      <Select 
        style="flex: 1;" 
        :value="gradient.type" 
        @update:value="value => updateGradient({ type: value as GradientType })"
        v-else-if="fillType === 'gradient'"
        :options="[
          { label: 'Tuyến tính', value: 'linear' },
          { label: 'Tỏa tròn', value: 'radial' },
        ]"
      />
    </div>
    
    <template v-if="fillType === 'gradient'">
      <div class="row">
        <GradientBar
          :value="gradient.colors"
          :index="currentGradientIndex"
          @update:value="value => updateGradient({ colors: value })"
          @update:index="index => currentGradientIndex = index"
        />
      </div>
      <div class="row">
        <div style="width: 40%;">Khối màu:</div>
        <Popover trigger="click" style="width: 60%;">
          <template #content>
            <ColorPicker
              :modelValue="gradient.colors[currentGradientIndex].color"
              @update:modelValue="value => updateGradientColors(value)"
            />
          </template>
          <ColorButton :color="gradient.colors[currentGradientIndex].color" />
        </Popover>
      </div>
      <div class="row" v-if="gradient.type === 'linear'">
        <div style="width: 40%;">Góc chuyển sắc:</div>
        <Slider
          style="width: 60%;"
          :min="0"
          :max="360"
          :step="15"
          :value="gradient.rotate"
          @update:value="value => updateGradient({ rotate: value as number })" 
        />
      </div>
    </template>
    
    <template v-if="fillType === 'pattern'">
      <div class="pattern-image-wrapper">
        <FileInput @change="files => uploadPattern(files)">
          <div class="pattern-image">
            <div class="content" :style="{ backgroundImage: `url(${pattern})` }">
              <i-icon-park-outline:plus />
            </div>
          </div>
        </FileInput>
      </div>

      <div class="row">
        <div style="width: 40%;">Chỉnh hình:</div>
        <Button style="width: 60%;" @click="resetPatternTransform()">Đặt lại</Button>
      </div>
      <div class="row">
        <div style="width: 40%;">Ngang:</div>
        <Slider
          style="width: 60%;"
          :key="'pan-x-' + patternScale + '-' + maxPanX"
          :min="-maxPanX"
          :max="maxPanX"
          :step="0.01"
          :value="patternOffsetX"
          :disabled="maxPanX <= 0"
          @update:value="value => updatePatternOffsetX(value as number)"
        />
      </div>
      <div class="row">
        <div style="width: 40%;">Dọc:</div>
        <Slider
          style="width: 60%;"
          :key="'pan-y-' + patternScale + '-' + maxPanY"
          :min="-maxPanY"
          :max="maxPanY"
          :step="0.01"
          :value="patternOffsetY"
          :disabled="maxPanY <= 0"
          @update:value="value => updatePatternOffsetY(value as number)"
        />
      </div>
      <div class="row">
        <div style="width: 40%;">Độ phóng:</div>
        <Slider
          style="width: 60%;"
          :min="1"
          :max="3"
          :step="0.05"
          :value="patternScale"
          @update:value="value => updatePatternScale(value as number)"
        />
      </div>
      <div class="row">
        <CheckboxButton
          style="flex: 1;"
          :checked="patternKeepSize"
          @click="updatePatternKeepSize(!patternKeepSize)"
        >Giữ cỡ hình khi đổi shape</CheckboxButton>
      </div>
    </template>

    <Divider />

    <template v-if="handleShapeElement.text?.content">
      <RichTextBase />
      <Divider />

      <div class="row">
        <div style="width: 40%;">Dòng:</div>
        <Select style="width: 60%;"
          :value="lineHeight || 1"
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
      <div class="row">
        <div style="width: 40%;">Đoạn:</div>
        <Select style="width: 60%;"
          :value="paragraphSpace || 0"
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
      <div class="row">
        <div style="width: 40%;">Chữ:</div>
        <Select style="width: 60%;"
          :value="wordSpace || 0"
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

      <Divider />

      <div class="row">
        <NumberInput
          :min="0"
          :max="50"
          :value="inset[0]"
          @update:value="value => updateInset(0, value)"
          style="width: 45%;"
        >
          <template #prefix>Lề trên:</template>
        </NumberInput>
        <div style="width: 10%;"></div>
        <NumberInput
          :min="0"
          :max="50"
          :value="inset[2]"
          @update:value="value => updateInset(2, value)"
          style="width: 45%;"
        >
          <template #prefix>Lề dưới:</template>
        </NumberInput>
      </div>
      <div class="row">
        <NumberInput
          :min="0"
          :max="50"
          :value="inset[3]"
          @update:value="value => updateInset(3, value)"
          style="width: 45%;"
        >
          <template #prefix>Lề trái:</template>
        </NumberInput>
        <div style="width: 10%;"></div>
        <NumberInput
          :min="0"
          :max="50"
          :value="inset[1]"
          @update:value="value => updateInset(1, value)"
          style="width: 45%;"
        >
          <template #prefix>Lề phải:</template>
        </NumberInput>
      </div>

      <Divider />

      <RadioGroup 
        class="row" 
        button-style="solid" 
        :value="textAlign"
        @update:value="value => updateTextProps({ align: value as 'top' | 'middle' | 'bottom' })"
      >
        <RadioButton value="top" v-tooltip="'Căn trên'" style="flex: 1;"><i-icon-park-outline:align-text-top-one /></RadioButton>
        <RadioButton value="middle" v-tooltip="'Căn giữa dọc'" style="flex: 1;"><i-icon-park-outline:align-text-middle-one /></RadioButton>
        <RadioButton value="bottom" v-tooltip="'Căn dưới'" style="flex: 1;"><i-icon-park-outline:align-text-bottom-one /></RadioButton>
      </RadioGroup>

      <Divider />
    </template>

    <ElementOutline />
    <Divider />
    <ElementShadow />
    <Divider />
    <ElementOpacity />
    <Divider />

    <div class="row">
      <CheckboxButton
        v-tooltip="'Nhấp đúp để dùng liên tiếp'"
        style="flex: 1;"
        :checked="!!shapeFormatPainter"
        @click="toggleShapeFormatPainter()"
        @dblclick="toggleShapeFormatPainter(true)"
      ><i-icon-park-outline:format-brush /> Cọ định dạng hình</CheckboxButton>
    </div>
  </div>
</template>

<script lang="ts" setup>
import { type Ref, computed, ref, watch } from 'vue'
import { round } from 'lodash'
import { storeToRefs } from 'pinia'
import { useMainStore, useSlidesStore } from '@/store'
import { ShapePathFormulasKeys, type GradientType, type PPTElement, type PPTShapeElement, type Gradient, type ShapeText, type TextInset } from '@/types/slides'
import { type ShapePoolItem, SHAPE_LIST, SHAPE_PATH_FORMULAS } from '@/configs/shapes'
import { updateShapePathData } from '@/utils/shapePath'
import { compressImageFile } from '@/utils/imageCompress'
import { getPatternImageSize, getPatternPanLimits } from '@/utils/shapePatternCrop'
import emitter, { EmitterEvents } from '@/utils/emitter'
import useHistorySnapshot from '@/hooks/useHistorySnapshot'
import useShapeFormatPainter from '@/hooks/useShapeFormatPainter'

import ElementOpacity from '../common/ElementOpacity.vue'
import ElementOutline from '../common/ElementOutline.vue'
import ElementShadow from '../common/ElementShadow.vue'
import ElementFlip from '../common/ElementFlip.vue'
import RichTextBase from '../common/RichTextBase.vue'
import ShapeItemThumbnail from '@/views/Editor/CanvasTool/ShapeItemThumbnail.vue'
import ColorButton from '@/components/ColorButton.vue'
import CheckboxButton from '@/components/CheckboxButton.vue'
import Button from '@/components/Button.vue'
import ColorPicker from '@/components/ColorPicker/index.vue'
import Divider from '@/components/Divider.vue'
import NumberInput from '@/components/NumberInput.vue'
import Slider from '@/components/Slider.vue'
import RadioButton from '@/components/RadioButton.vue'
import RadioGroup from '@/components/RadioGroup.vue'
import Select from '@/components/Select.vue'
import Popover from '@/components/Popover.vue'
import GradientBar from '@/components/GradientBar.vue'
import FileInput from '@/components/FileInput.vue'

const mainStore = useMainStore()
const slidesStore = useSlidesStore()
const { handleElement, handleElementId, shapeFormatPainter, editingShapePointsElementId, snapToGrid } = storeToRefs(mainStore)

const handleShapeElement = handleElement as Ref<PPTShapeElement>

const fill = ref<string>('#000')
const pattern = ref<string>('')
const patternOffsetX = ref(0)
const patternOffsetY = ref(0)
const patternScale = ref(1)
// Giữ nguyên cỡ hình khi đổi cỡ shape (mặc định tắt: hành vi cũ, hình co theo shape)
const patternKeepSize = ref(false)
// Giới hạn pan theo TRUE COVER: ngang ±(s·tileW−1)/2, dọc ±(s·tileH−1)/2
// (tile từ getPatternTileSize). Khác công thức cũ (s−1)/2 vốn khóa cứng ở
// scale=1: ở scale=1 mà ảnh tràn tile (vd shape hẹp cao + ảnh ngang,
// tileW = 6,25) vẫn pan được tới ±2,625; tile 1×1 (hoặc thiếu tỉ lệ ảnh)
// thì ra đúng công thức cũ.
const panLimits = computed(() => getPatternPanLimits(
  handleShapeElement.value.width,
  handleShapeElement.value.height,
  handleShapeElement.value.patternImageAspect ?? 0,
  patternScale.value,
))
const maxPanX = computed(() => panLimits.value.maxPanX)
const maxPanY = computed(() => panLimits.value.maxPanY)
const gradient = ref<Gradient>({
  type: 'linear', 
  rotate: 0,
  colors: [
    { pos: 0, color: '#fff' },
    { pos: 100, color: '#fff' },
  ],
})
const fillType = ref('fill')
const textAlign = ref('middle')
const lineHeight = ref<number>()
const wordSpace = ref<number>()
const paragraphSpace = ref<number>()
const inset = ref<TextInset>([10, 10, 10, 10])
const currentGradientIndex = ref(0)
const lineHeightOptions = [0.9, 1.0, 1.15, 1.2, 1.4, 1.5, 1.8, 2.0, 2.5, 3.0]
const wordSpaceOptions = [0, 1, 2, 3, 4, 5, 6, 8, 10]
const paragraphSpaceOptions = [0, 5, 10, 15, 20, 25, 30, 40, 50, 80]
const radius = ref(0)

// 仅这几种形状的 keypoints[0] 表示圆角半径（相对 min(w, h) 的比例）；
// CUT_RECT_* 的 keypoints 表示切角量，MESSAGE/箭头等表示其他关键点，圆角对其无意义
const ROUND_RADIUS_FORMULAS = [
  ShapePathFormulasKeys.ROUND_RECT,
  ShapePathFormulasKeys.ROUND_RECT_SINGLE,
  ShapePathFormulasKeys.ROUND_RECT_SAMESIDE,
  ShapePathFormulasKeys.ROUND_RECT_DIAGONAL,
  ShapePathFormulasKeys.CUT_ROUND_RECT,
]

// 形状圆角半径（px）：ROUND_* 系列取 keypoints[0] × min(w, h)，普通矩形为 0
const getShapeRadiusPx = (el: PPTElement): number => {
  if (!el || el.type !== 'shape') return 0
  if (!('pathFormula' in el) || !el.pathFormula) return 0
  if (!ROUND_RADIUS_FORMULAS.includes(el.pathFormula)) return 0
  const keypoints = el.keypoints
  if (!keypoints || !keypoints.length) return 0
  return round(Math.max(0, keypoints[0]) * Math.min(el.width, el.height), 1)
}

// Hình chữ nhật thường trong gallery (không pathFormula): nhận diện bằng path gốc
// (ellipse/tam giác/hình khác cũng không có pathFormula nhưng path khác — không được bo góc)
const PLAIN_RECT_PATH = 'M 0 0 L 200 0 L 200 200 L 0 200 Z'

const isPlainRectShape = (el: PPTShapeElement): boolean => {
  return !el.pathFormula && el.path === PLAIN_RECT_PATH
}

// 仅形状显示圆角输入：普通矩形或 ROUND_* 系列；其他形状（ellipse/tam giác/...)隐藏
const showRadius = computed(() => {
  const el = handleElement.value
  if (!el || el.type !== 'shape') return false
  if (isPlainRectShape(el)) return true
  if (!el.pathFormula) return false
  return ROUND_RADIUS_FORMULAS.includes(el.pathFormula)
})

// 圆角半径上限：不能超过较短边的 1/2，否则圆弧互相重叠
const maxRadius = computed(() => {
  const el = handleElement.value
  if (!el || el.type === 'line') return 0
  return round(Math.min(el.width, el.height) / 2, 1)
})

watch(handleElement, () => {
  if (!handleElement.value || handleElement.value.type !== 'shape') return

  fill.value = handleElement.value.fill || '#fff'
  const defaultGradientColor = [
    { pos: 0, color: fill.value },
    { pos: 100, color: '#fff' },
  ]
  gradient.value = handleElement.value.gradient || { type: 'linear', rotate: 0, colors: defaultGradientColor }
  pattern.value = handleElement.value.pattern || ''
  patternOffsetX.value = handleElement.value.patternOffsetX ?? 0
  patternOffsetY.value = handleElement.value.patternOffsetY ?? 0
  patternScale.value = handleElement.value.patternScale ?? 1
  patternKeepSize.value = handleElement.value.patternKeepSize ?? false
  fillType.value = (handleElement.value.pattern !== undefined) ? 'pattern' : (handleElement.value.gradient ? 'gradient' : 'fill')
  textAlign.value = handleElement.value?.text?.align || 'middle'
  lineHeight.value = handleElement.value?.text?.lineHeight || 1.5
  wordSpace.value = handleElement.value?.text?.wordSpace || 0
  paragraphSpace.value = handleElement.value?.text?.paragraphSpace === undefined ? 5 : handleElement.value?.text?.paragraphSpace
  inset.value = handleElement.value?.text?.inset || [10, 10, 10, 10]

  radius.value = getShapeRadiusPx(handleElement.value)

  if (handleElement.value.text?.content) {
    emitter.emit(EmitterEvents.SYNC_RICH_TEXT_ATTRS_TO_STORE)
  }
}, { deep: true, immediate: true })

watch(handleElementId, () => {
  currentGradientIndex.value = 0
})

const { addHistorySnapshot } = useHistorySnapshot()
const { toggleShapeFormatPainter } = useShapeFormatPainter()

// Chế độ "Sửa điểm": hiện node neo trên đường viền shape để kéo đổi hình dạng
// (Esc / bấm sang phần tử khác / bấm lại nút này để thoát)
const isEditingShapePoints = computed(() => editingShapePointsElementId.value === handleElementId.value)
const toggleEditShapePoints = () => {
  if (handleShapeElement.value.lock) return
  mainStore.setEditingShapePointsElementId(isEditingShapePoints.value ? '' : handleElementId.value)
}

// Bám lưới: kéo/thêm điểm neo dính vào đường lưới (chỉ hiện khi đang Sửa điểm)
const toggleSnapToGrid = () => {
  const next = !snapToGrid.value
  mainStore.setSnapToGrid(next)
  // Bật snap mà lưới đang tắt thì tự hiện lưới mức 50 để thấy đường mà bám
  if (next && mainStore.gridLineSize === 0) mainStore.setGridLineSize(50)
}

const updateElement = (props: Partial<PPTShapeElement>) => {
  slidesStore.updateElement({ id: handleElementId.value, props })
  addHistorySnapshot()
}

// 设置形状圆角半径（px）：只改 keypoints[0]，keypoints[1]（如有）保持不变；
// 普通矩形输入 > 0 时转为 ROUND_RECT，输入 0 不做任何事
const updateRadius = (value: number) => {
  const el = handleShapeElement.value
  if (!el) return
  if (!showRadius.value) return

  const w = el.width
  const h = el.height
  const minSide = Math.min(w, h)
  if (minSide <= 0) return

  // 输入框已按 max 钳制；此处再按公式取值范围 [0, 0.5] 钳制一次
  const ratio = Math.max(0, Math.min(0.5, value / minSide))

  // 普通矩形：输入 > 0 时转为 ROUND_RECT，输入 0 不做任何事
  if (isPlainRectShape(el)) {
    if (ratio <= 0) return
    const formula = SHAPE_PATH_FORMULAS[ShapePathFormulasKeys.ROUND_RECT]
    updateElement({
      pathFormula: ShapePathFormulasKeys.ROUND_RECT,
      keypoints: [ratio],
      viewBox: [w, h],
      path: formula.formula(w, h, [ratio]),
    })
    return
  }

  const pathFormula = el.pathFormula
  if (!pathFormula || !ROUND_RADIUS_FORMULAS.includes(pathFormula)) return
  const formula = SHAPE_PATH_FORMULAS[pathFormula]
  const keypoints = (el.keypoints && el.keypoints.length ? [...el.keypoints] : [...(formula.defaultValue || [0])])
  keypoints[0] = ratio

  const shapePathData = updateShapePathData(el, w, h, keypoints)
  updateElement({
    keypoints,
    ...(shapePathData || {}),
  })
}

// 设置填充类型：渐变、纯色
const updateFillType = (type: 'gradient' | 'fill' | 'pattern') => {
  if (type === 'fill') {
    slidesStore.removeElementProps({ id: handleElementId.value, propName: ['gradient', 'pattern'] })
    addHistorySnapshot()
  }
  else if (type === 'gradient') {
    currentGradientIndex.value = 0
    slidesStore.removeElementProps({ id: handleElementId.value, propName: 'pattern' })
    updateElement({ gradient: gradient.value })
  }
  else if (type === 'pattern') {
    slidesStore.removeElementProps({ id: handleElementId.value, propName: 'gradient' })
    updateElement({ pattern: '' })
  }
}

// 设置渐变填充
const updateGradient = (gradientProps: Partial<Gradient>) => {
  if (!gradient.value) return
  const _gradient = { ...gradient.value, ...gradientProps }
  updateElement({ gradient: _gradient })
}
const updateGradientColors = (color: string) => {
  const colors = gradient.value.colors.map((item, index) => {
    if (index === currentGradientIndex.value) return { ...item, color }
    return item
  })
  updateGradient({ colors })
}

// 上传填充图片（nén trước khi gán làm pattern fill của shape）
const uploadPattern = (files: FileList) => {
  const imageFile = files[0]
  if (!imageFile) return
  compressImageFile(imageFile).then(({ dataUrl }) => {
    if (!dataUrl) return
    pattern.value = dataUrl
    updateElement({ pattern: dataUrl })
    // Đo tỉ lệ ảnh phụ sau khi gán (không snapshot thêm — aspect chỉ là
    // dữ liệu phụ để tính bù khi patternKeepSize bật, snapshot của lần
    // gán ảnh đã có). Chỉ lưu khi pattern vẫn là ảnh vừa gán.
    getPatternImageSize(dataUrl).then(size => {
      if (!size) return
      const el = handleElement.value
      if (!el || el.type !== 'shape' || el.pattern !== dataUrl) return
      slidesStore.updateElement({ id: handleElementId.value, props: { patternImageAspect: size.width / size.height } })
    })
  })
}

// Chỉnh vị trí / độ phóng của hình trong shape (pattern fill)
const clampPan = (value: number, max: number) => Math.min(Math.max(value, -max), max)

const updatePatternOffsetX = (value: number) => {
  updateElement({ patternOffsetX: clampPan(value, maxPanX.value) })
}
const updatePatternOffsetY = (value: number) => {
  updateElement({ patternOffsetY: clampPan(value, maxPanY.value) })
}
// Đổi độ phóng thì clamp luôn 2 offset vào khoảng mới (theo từng trục) trong cùng 1 lần cập nhật
const updatePatternScale = (value: number) => {
  const el = handleShapeElement.value
  const { maxPanX: newMaxPanX, maxPanY: newMaxPanY } = getPatternPanLimits(
    el.width, el.height, el.patternImageAspect ?? 0, value,
  )
  updateElement({
    patternScale: value,
    patternOffsetX: clampPan(patternOffsetX.value, newMaxPanX),
    patternOffsetY: clampPan(patternOffsetY.value, newMaxPanY),
  })
}
const resetPatternTransform = () => {
  updateElement({ patternOffsetX: 0, patternOffsetY: 0, patternScale: 1 })
}

// Bật/tắt "Giữ nguyên cỡ hình khi đổi cỡ shape" (lưu theo từng shape, vào
// lịch sử hoàn tác + tự lưu như các thuộc tính pattern khác). Bật mà shape
// chưa có aspect thì đo ngay rồi lưu aspect + cờ trong cùng 1 lần cập nhật.
// Tắt chỉ lưu cờ false. resetPatternTransform không đụng tới cờ này.
const updatePatternKeepSize = async (value: boolean) => {
  const el = handleShapeElement.value
  if (value && !el.patternImageAspect && el.pattern) {
    const size = await getPatternImageSize(el.pattern)
    if (size) {
      patternKeepSize.value = true
      updateElement({ patternKeepSize: true, patternImageAspect: size.width / size.height })
      return
    }
    // Đo lỗi / pattern rỗng: vẫn cho bật, lúc resize dùng fallback tỉ lệ shape.
  }
  patternKeepSize.value = value
  updateElement({ patternKeepSize: value })
}

// 设置填充色
const updateFill = (value: string) => {
  updateElement({ fill: value })
}

// 修改形状
const changeShape = (shape: ShapePoolItem) => {
  const { width, height } = handleElement.value as PPTShapeElement
  const props: Partial<PPTShapeElement> = {
    viewBox: shape.viewBox,
    path: shape.path,
    special: shape.special,
  }
  if (shape.pathFormula) {
    props.pathFormula = shape.pathFormula
    props.viewBox = [width, height]

    const pathFormula = SHAPE_PATH_FORMULAS[shape.pathFormula]
    if ('editable' in pathFormula) {
      props.path = pathFormula.formula(width, height, pathFormula.defaultValue)
      props.keypoints = pathFormula.defaultValue
    }
    else props.path = pathFormula.formula(width, height)
  }
  else {
    props.pathFormula = undefined
    props.keypoints = undefined
  }
  updateElement(props)
}

const updateTextProps = (props: Partial<ShapeText>) => {
  const _handleElement = handleElement.value as PPTShapeElement
  const defaultText: ShapeText = {
    content: '',
    defaultFontName: '',
    defaultColor: '#000',
    align: 'middle',
  }
  const _text = _handleElement.text || defaultText
  updateElement({ text: { ..._text, ...props } })
}

const updateInset = (index: number, value: number) => {
  const _inset: TextInset = [...inset.value]
  _inset[index] = value
  updateTextProps({ inset: _inset })
}
</script>

<style lang="scss" scoped>
.shape-style-panel {
  user-select: none;
}
.row {
  width: 100%;
  display: flex;
  align-items: center;
  margin-bottom: 10px;
}
.font-size-btn {
  padding: 0;
}
.title {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 10px;
  font-weight: 700;
  text-transform: uppercase;
}
.shape-pool {
  width: 100%;
  height: 150px;
  overflow: auto;
  padding: 5px;
  padding-right: 10px;
  border: 1px solid $borderColor;
  margin-bottom: 20px;
}
.shape-list {
  @include flex-grid-layout();
}
.shape-item {
  @include flex-grid-layout-children(6, 14%);

  height: 0;
  padding-bottom: 14%;
  flex-shrink: 0;
}

.pattern-image-wrapper {
  margin-bottom: 10px;
}
.pattern-image {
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
</style>
