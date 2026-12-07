<template>
  <div class="element-positopn-panel">
    <div class="title">Lớp:</div>
    <ButtonGroup class="row">
      <Button style="flex: 1;" @click="orderElement(handleElement!, ElementOrderCommands.TOP)"><i-icon-park-outline:send-to-back /> Lên trên cùng</Button>
      <Button style="flex: 1;" @click="orderElement(handleElement!, ElementOrderCommands.BOTTOM)"><i-icon-park-outline:bring-to-front-one /> Xuống dưới cùng</Button>
    </ButtonGroup>
    <ButtonGroup class="row">
      <Button style="flex: 1;" @click="orderElement(handleElement!, ElementOrderCommands.UP)"><i-icon-park-outline:BringToFront /> Lên một lớp</Button>
      <Button style="flex: 1;" @click="orderElement(handleElement!, ElementOrderCommands.DOWN)"><i-icon-park-outline:SentToBack /> Xuống một lớp</Button>
    </ButtonGroup>

    <Divider />
    
    <div class="title">Căn chỉnh:</div>
    <ButtonGroup class="row">
      <Button style="flex: 1;" v-tooltip="'Căn trái'" @click="alignElementToCanvas(ElementAlignCommands.LEFT)"><i-icon-park-outline:align-left /></Button>
      <Button style="flex: 1;" v-tooltip="'Căn giữa ngang'" @click="alignElementToCanvas(ElementAlignCommands.HORIZONTAL)"><i-icon-park-outline:align-vertically /></Button>
      <Button style="flex: 1;" v-tooltip="'Căn phải'" @click="alignElementToCanvas(ElementAlignCommands.RIGHT)"><i-icon-park-outline:align-right /></Button>
    </ButtonGroup>
    <ButtonGroup class="row">
      <Button style="flex: 1;" v-tooltip="'Căn trên'" @click="alignElementToCanvas(ElementAlignCommands.TOP)"><i-icon-park-outline:align-top /></Button>
      <Button style="flex: 1;" v-tooltip="'Căn giữa dọc'" @click="alignElementToCanvas(ElementAlignCommands.VERTICAL)"><i-icon-park-outline:align-horizontally /></Button>
      <Button style="flex: 1;" v-tooltip="'Căn dưới'" @click="alignElementToCanvas(ElementAlignCommands.BOTTOM)"><i-icon-park-outline:align-bottom /></Button>
    </ButtonGroup>

    <Divider />

    <div class="row">
      <NumberInput
        :min="-1000"
        :step="5"
        :value="left"
        @update:value="value => updateLeft(value)"
        style="width: 45%;"
      >
        <template #prefix>
          Ngang:
        </template>
      </NumberInput>
      <div style="width: 10%;"></div>
      <NumberInput
        :min="-1000"
        :step="5"
        :value="top"
        @update:value="value => updateTop(value)"
        style="width: 45%;"
      >
        <template #prefix>
          Dọc:
        </template>
      </NumberInput>
    </div>

    <template v-if="handleElement!.type !== 'line'">
      <div class="row">
        <NumberInput
          :min="minSize"
          :max="1500"
          :step="5"
          :disabled="isAutoWidthText"
          :value="width"
          @update:value="value => updateWidth(value)"
          style="width: 45%;"
        >
          <template #prefix>
            Rộng:
          </template>
        </NumberInput>
        <template v-if="['image', 'shape', 'audio'].includes(handleElement!.type)">
          <span style="width: 10%;" class="icon-btn" :class="{ 'active': fixedRatio }" v-tooltip="fixedRatio ? 'Mở khóa tỉ lệ khung hình' : 'Khóa tỉ lệ khung hình'" @click="updateFixedRatio(!fixedRatio)">
            <i-icon-park-outline:lock v-if="fixedRatio" />
            <i-icon-park-outline:unlock v-else />
          </span>
        </template>
        <div style="width: 10%;" v-else></div>
        <NumberInput 
          :min="minSize"
          :max="800"
          :step="5"
          :disabled="isAutoHeightText || handleElement!.type === 'table'"
          :value="height" 
          @update:value="value => updateHeight(value)"
          style="width: 45%;"
        >
          <template #prefix>
            Cao:
          </template>
        </NumberInput>
      </div>

      <template v-if="showRadius">
        <div class="row">
          <div style="width: 40%;">Bán kính bo góc:</div>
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
    </template>

    <template v-if="!['line', 'video', 'audio'].includes(handleElement!.type)">
      <Divider />

      <div class="row">
        <NumberInput 
          :min="-180"
          :max="180"
          :step="5"
          :value="rotate" 
          @update:value="value => updateRotate(value)" 
          style="width: 45%;"
        >
          <template #prefix>
            Xoay:
          </template>
        </NumberInput>
        <div style="width: 7%;"></div>
        <div class="text-btn" @click="updateRotate45('-')" style="width: 24%;"><i-icon-park-outline:rotate /> -45°</div>
        <div class="text-btn" @click="updateRotate45('+')"  style="width: 24%;"><i-icon-park-outline:rotate :style="{ transform: 'rotateY(180deg)' }" /> +45°</div>
      </div>
    </template>
  </div>
</template>

<script lang="ts" setup>
import { computed, ref, watch } from 'vue'
import { round } from 'lodash'
import { storeToRefs } from 'pinia'
import { useMainStore, useSlidesStore } from '@/store'
import { ShapePathFormulasKeys, type PPTElement, type PPTShapeElement } from '@/types/slides'
import { ElementAlignCommands, ElementOrderCommands } from '@/types/edit'
import { MIN_SIZE } from '@/configs/element'
import { SHAPE_PATH_FORMULAS } from '@/configs/shapes'
import useOrderElement from '@/hooks/useOrderElement'
import useAlignElementToCanvas from '@/hooks/useAlignElementToCanvas'
import useHistorySnapshot from '@/hooks/useHistorySnapshot'
import Divider from '@/components/Divider.vue'
import Button from '@/components/Button.vue'
import ButtonGroup from '@/components/ButtonGroup.vue'
import NumberInput from '@/components/NumberInput.vue'

const slidesStore = useSlidesStore()
const { handleElement, handleElementId } = storeToRefs(useMainStore())

const left = ref(0)
const top = ref(0)
const width = ref(0)
const height = ref(0)
const rotate = ref(0)
const fixedRatio = ref(false)
const radius = ref(0)

const minSize = computed(() => {
  if (!handleElement.value) return 20
  return MIN_SIZE[handleElement.value.type] || 20
})

const isAutoHeightText = computed(() => {
  return handleElement.value?.type === 'text' && !handleElement.value.vertical && !handleElement.value.fixedHeight
})
const isAutoWidthText = computed(() => {
  return handleElement.value?.type === 'text' && handleElement.value.vertical && !handleElement.value.fixedHeight
})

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
  if (!handleElement.value) return

  left.value = round(handleElement.value.left, 1)
  top.value = round(handleElement.value.top, 1)

  fixedRatio.value = 'fixedRatio' in handleElement.value && !!handleElement.value.fixedRatio

  if (handleElement.value.type !== 'line') {
    width.value = round(handleElement.value.width, 1)
    height.value = round(handleElement.value.height, 1)
    rotate.value = 'rotate' in handleElement.value && handleElement.value.rotate !== undefined ? round(handleElement.value.rotate, 1) : 0
  }

  radius.value = getShapeRadiusPx(handleElement.value)
}, { deep: true, immediate: true })

const { orderElement } = useOrderElement()
const { alignElementToCanvas } = useAlignElementToCanvas()

const { addHistorySnapshot } = useHistorySnapshot()

// 设置元素位置
const updateLeft = (value: number) => {
  const props = { left: value }
  slidesStore.updateElement({ id: handleElementId.value, props })
  addHistorySnapshot()
}
const updateTop = (value: number) => {
  const props = { top: value }
  slidesStore.updateElement({ id: handleElementId.value, props })
  addHistorySnapshot()
}

// 设置元素宽度、高度、旋转角度
// 对形状设置宽高时，需要检查是否需要更新形状路径
const updateShapePathData = (width: number, height: number, keypoints?: number[]): { viewBox: [number, number]; path: string } | null => {
  if (handleElement.value && handleElement.value.type === 'shape' && 'pathFormula' in handleElement.value && handleElement.value.pathFormula) {
    const pathFormula = SHAPE_PATH_FORMULAS[handleElement.value.pathFormula]

    let path = ''
    if ('editable' in pathFormula && pathFormula.editable) path = pathFormula.formula(width, height, keypoints ?? handleElement.value.keypoints!)
    else path = pathFormula.formula(width, height)

    return {
      viewBox: [width, height],
      path,
    }
  }
  return null
}

const updateWidth = (value: number) => {
  if (!handleElement.value) return
  if (handleElement.value.type === 'line' || isAutoWidthText.value) return

  let h = height.value

  if (fixedRatio.value) {
    const ratio = width.value / height.value
    h = (value / ratio) < minSize.value ? minSize.value : (value / ratio)
  }
  let props: Partial<PPTElement> = { width: value, height: h }

  const shapePathData = updateShapePathData(value, h)
  if (shapePathData) {
    props = {
      width: value,
      height: h,
      ...shapePathData,
    }
  }

  slidesStore.updateElement({ id: handleElementId.value, props })
  addHistorySnapshot()
}

const updateHeight = (value: number) => {
  if (!handleElement.value) return
  if (handleElement.value.type === 'line' || handleElement.value.type === 'table' || isAutoHeightText.value) return

  let w = width.value

  if (fixedRatio.value) {
    const ratio = width.value / height.value
    w = (value * ratio) < minSize.value ? minSize.value : (value * ratio)
  }
  let props: Partial<PPTElement> = { width: w, height: value }

  const shapePathData = updateShapePathData(w, value)
  if (shapePathData) {
    props = {
      width: w,
      height: value,
      ...shapePathData,
    }
  }

  slidesStore.updateElement({ id: handleElementId.value, props })
  addHistorySnapshot()
}

// 设置形状圆角半径（px）：只改 keypoints[0]，keypoints[1]（如有）保持不变；
// 普通矩形输入 > 0 时转为 ROUND_RECT，输入 0 不做任何事
const updateRadius = (value: number) => {
  const el = handleElement.value
  if (!el || el.type !== 'shape') return
  if (!showRadius.value) return

  const w = width.value
  const h = height.value
  const minSide = Math.min(w, h)
  if (minSide <= 0) return

  // 输入框已按 max 钳制；此处再按公式取值范围 [0, 0.5] 钳制一次
  const ratio = Math.max(0, Math.min(0.5, value / minSide))

  // 普通矩形：输入 > 0 时转为 ROUND_RECT，输入 0 不做任何事
  if (isPlainRectShape(el)) {
    if (ratio <= 0) return
    const formula = SHAPE_PATH_FORMULAS[ShapePathFormulasKeys.ROUND_RECT]
    const props: Partial<PPTShapeElement> = {
      pathFormula: ShapePathFormulasKeys.ROUND_RECT,
      keypoints: [ratio],
      viewBox: [w, h],
      path: formula.formula(w, h, [ratio]),
    }
    slidesStore.updateElement({ id: handleElementId.value, props })
    addHistorySnapshot()
    return
  }

  const pathFormula = el.pathFormula
  if (!pathFormula || !ROUND_RADIUS_FORMULAS.includes(pathFormula)) return
  const formula = SHAPE_PATH_FORMULAS[pathFormula]
  const keypoints = (el.keypoints && el.keypoints.length ? [...el.keypoints] : [...(formula.defaultValue || [0])])
  keypoints[0] = ratio

  const shapePathData = updateShapePathData(w, h, keypoints)
  const props: Partial<PPTShapeElement> = {
    keypoints,
    ...(shapePathData || {}),
  }
  slidesStore.updateElement({ id: handleElementId.value, props })
  addHistorySnapshot()
}

const updateRotate = (value: number) => {
  const props = { rotate: value }
  slidesStore.updateElement({ id: handleElementId.value, props })
  addHistorySnapshot()
}

// 固定元素的宽高比
const updateFixedRatio = (value: boolean) => {
  const props = { fixedRatio: value }
  slidesStore.updateElement({ id: handleElementId.value, props })
  addHistorySnapshot()
}

// 将元素旋转45度（顺时针或逆时针）
const updateRotate45 = (command: '+' | '-') => {
  let _rotate = Math.floor(rotate.value / 45) * 45
  if (command === '+') _rotate = _rotate + 45
  else if (command === '-') _rotate = _rotate - 45

  if (_rotate < -180) _rotate = -180
  if (_rotate > 180) _rotate = 180

  const props = { rotate: _rotate }
  slidesStore.updateElement({ id: handleElementId.value, props })
  addHistorySnapshot()
}
</script>

<style lang="scss" scoped>
.row {
  width: 100%;
  display: flex;
  align-items: center;
  margin-bottom: 10px;
}
.title {
  margin-bottom: 10px;
}
.label {
  text-align: center;
}
.icon-btn {
  display: inline-block;
  text-align: center;
  cursor: pointer;

  &.active {
    color: $themeColor;
  }
}
.text-btn {
  height: 30px;
  line-height: 30px;
  text-align: center;
  cursor: pointer;

  &:hover {
    background-color: #efefef;
    border-radius: $borderRadius;
  }
}
</style>
