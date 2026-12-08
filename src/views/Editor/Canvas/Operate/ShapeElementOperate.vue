<template>
  <div class="shape-element-operate">
    <!-- Viền đứt nét là khung chọn hình chữ nhật: ẩn trong lúc Sửa điểm vì
      kéo node chỉ đổi path, khung không đổi theo nên viền đứng yên ở khung
      cũ; lúc này chỉ hiện outline thật của shape + các node neo. -->
    <template v-if="!isEditingPoints">
      <BorderLine
        class="operate-border-line"
        v-for="line in borderLines"
        :key="line.type"
        :type="line.type"
        :style="line.style"
      />
    </template>
    <template v-if="handlerVisible && !isEditingPoints">
      <ResizeHandler
        class="operate-resize-handler" 
        v-for="point in resizeHandlers"
        :key="point.direction"
        :type="point.direction"
        :rotate="elementInfo.rotate"
        :style="point.style"
        @mousedown.stop="($event: MouseEvent) => scaleElement($event, elementInfo, point.direction)"
      />
      <RotateHandler
        class="operate-rotate-handler" 
        :style="{ left: scaleWidth / 2 + 'px' }"
        @mousedown.stop="($event: MouseEvent) => rotateElement($event, elementInfo)"
      />
      <div 
        class="operate-keypoint-handler" 
        v-for="(keypoint, index) in keypoints"
        :key="index"
        :style="keypoint.styles"
        @mousedown.stop="$event => moveShapeKeypoint($event, elementInfo, index)"
      ></div>
    </template>
    <template v-else-if="handlerVisible && isEditingPoints">
      <svg class="operate-point-lines" :width="scaleWidth" :height="scaleHeight">
        <path
          class="operate-point-add-target"
          :d="screenPathD"
          fill="none"
          stroke="transparent"
          stroke-width="10"
          pointer-events="stroke"
          @mousedown.stop="$event => addShapePoint($event, elementInfo)"
        />
        <line
          v-for="(line, index) in pointLines"
          :key="index"
          :x1="line.x1"
          :y1="line.y1"
          :x2="line.x2"
          :y2="line.y2"
        />
      </svg>
      <div
        class="operate-point-node"
        :class="[node.kind === 'control' ? 'control' : 'vertex', { selected: selectedEditPointNodeIndex === index }]"
        v-for="(node, index) in pathNodes"
        :key="index"
        :style="{ left: toScreenX(node.x) + 'px', top: toScreenY(node.y) + 'px' }"
        @mousedown.stop="$event => editShapePoint($event, elementInfo, index)"
        @dblclick.stop="$event => smoothenShapePoint($event, elementInfo, index)"
      ><i></i></div>
    </template>
  </div>
</template>

<script lang="ts">
export default {
  inheritAttrs: false,
}
</script>

<script lang="ts" setup>
import { computed, type CSSProperties } from 'vue'
import { storeToRefs } from 'pinia'
import { useMainStore } from '@/store'
import type { PPTShapeElement } from '@/types/slides'
import type { OperateResizeHandlers } from '@/types/edit'
import { SHAPE_PATH_FORMULAS } from '@/configs/shapes'
import { getPathNodes, normalizePathToEditCommands, type EditCommand, type ShapePathNode } from '@/utils/svgPathParser'
import useCommonOperate from '../hooks/useCommonOperate'

import RotateHandler from './RotateHandler.vue'
import ResizeHandler from './ResizeHandler.vue'
import BorderLine from './BorderLine.vue'

const props = defineProps<{
  elementInfo: PPTShapeElement
  handlerVisible: boolean
  rotateElement: (e: MouseEvent, element: PPTShapeElement) => void
  scaleElement: (e: MouseEvent, element: PPTShapeElement, command: OperateResizeHandlers) => void
  moveShapeKeypoint: (e: MouseEvent, element: PPTShapeElement, index: number) => void
  editShapePoint: (e: MouseEvent, element: PPTShapeElement, nodeIndex: number) => void
  addShapePoint: (e: MouseEvent, element: PPTShapeElement) => void
  smoothenShapePoint: (e: MouseEvent, element: PPTShapeElement, nodeIndex: number) => void
}>()

const { canvasScale, editingShapePointsElementId, selectedEditPointNodeIndex } = storeToRefs(useMainStore())

const scaleWidth = computed(() => props.elementInfo.width * canvasScale.value)
const scaleHeight = computed(() => props.elementInfo.height * canvasScale.value)
const { resizeHandlers, borderLines } = useCommonOperate(scaleWidth, scaleHeight)

const keypoints = computed(() => {
  if (!props.elementInfo.pathFormula || props.elementInfo.keypoints === undefined) return []
  const pathFormula = SHAPE_PATH_FORMULAS[props.elementInfo.pathFormula]

  return props.elementInfo.keypoints.map((keypoint, index) => {
    const getBaseSize = pathFormula.getBaseSize![index]
    const relative = pathFormula.relative![index]
    const keypointPos = getBaseSize(props.elementInfo.width, props.elementInfo.height) * keypoint

    let styles: CSSProperties = {}
    if (relative === 'left') styles = { left: keypointPos * canvasScale.value + 'px' }
    else if (relative === 'right') styles = { left: (props.elementInfo.width - keypointPos) * canvasScale.value + 'px' }
    else if (relative === 'center') styles = { left: (props.elementInfo.width - keypointPos) / 2 * canvasScale.value + 'px' }
    else if (relative === 'top') styles = { top: keypointPos * canvasScale.value + 'px' }
    else if (relative === 'bottom') styles = { top: (props.elementInfo.height - keypointPos) * canvasScale.value + 'px' }
    else if (relative === 'left_bottom') styles = { left: keypointPos * canvasScale.value + 'px', top: props.elementInfo.height * canvasScale.value + 'px' }
    else if (relative === 'right_bottom') styles = { left: (props.elementInfo.width - keypointPos) * canvasScale.value + 'px', top: props.elementInfo.height * canvasScale.value + 'px' }
    else if (relative === 'top_right') styles = { left: props.elementInfo.width * canvasScale.value + 'px', top: keypointPos * canvasScale.value + 'px' }
    else if (relative === 'bottom_right') styles = { left: props.elementInfo.width * canvasScale.value + 'px', top: (props.elementInfo.height - keypointPos) * canvasScale.value + 'px' }

    return {
      keypoint,
      styles,
    }
  })
})

// --- Chế độ "Sửa điểm": node neo trên đường viền shape ---
// Chỉ shape đang bật chế độ mới hiện node (1 shape tại 1 thời điểm); trong
// chế độ này ẩn 8 tay cầm resize + tay xoay + node vàng keypoint.
const isEditingPoints = computed(() => editingShapePointsElementId.value === props.elementInfo.id)

// Tỉ lệ render: path sống trong hệ viewBox, hình vẽ ra scale theo width/viewBox
const renderScaleX = computed(() => props.elementInfo.width / (props.elementInfo.viewBox[0] || 1))
const renderScaleY = computed(() => props.elementInfo.height / (props.elementInfo.viewBox[1] || 1))

// Vị trí node trên màn hình: tọa độ viewBox → px shape → px canvas; flip thì
// đối xứng qua tâm (hình vẽ ra đã lật bằng rotateX/rotateY, lớp operate thì không)
const toScreenX = (x: number) => {
  const sx = x * renderScaleX.value * canvasScale.value
  return props.elementInfo.flipH ? scaleWidth.value - sx : sx
}
const toScreenY = (y: number) => {
  const sy = y * renderScaleY.value * canvasScale.value
  return props.elementInfo.flipV ? scaleHeight.value - sy : sy
}

const pathNodes = computed<ShapePathNode[]>(() => {
  if (!isEditingPoints.value) return []
  return getPathNodes(props.elementInfo.path)
})

// Đường outline của shape theo px màn hình (để overlay bắt click trên
// segment khi thêm điểm): chuẩn hóa path rồi đổi từng điểm qua
// toScreenX/toScreenY (đã bù flip, cùng hệ với node neo).
const screenPathD = computed(() => {
  if (!isEditingPoints.value) return ''
  let commands: EditCommand[] = []
  try {
    commands = normalizePathToEditCommands(props.elementInfo.path)
  }
  catch {
    return ''
  }
  return commands.map(cmd => {
    if (cmd.type === 'M') return `M ${toScreenX(cmd.x)} ${toScreenY(cmd.y)}`
    if (cmd.type === 'L') return `L ${toScreenX(cmd.x)} ${toScreenY(cmd.y)}`
    if (cmd.type === 'C') return `C ${toScreenX(cmd.x1)} ${toScreenY(cmd.y1)} ${toScreenX(cmd.x2)} ${toScreenY(cmd.y2)} ${toScreenX(cmd.x)} ${toScreenY(cmd.y)}`
    return 'Z'
  }).join(' ')
})

// Đường nối điểm điều khiển với đỉnh neo của nó (kiểu PowerPoint)
const pointLines = computed(() => {
  if (!isEditingPoints.value) return []
  let commands: EditCommand[] = []
  try {
    commands = normalizePathToEditCommands(props.elementInfo.path)
  }
  catch {
    return []
  }
  const lines: { x1: number, y1: number, x2: number, y2: number }[] = []
  let prevX = 0
  let prevY = 0
  let startX = 0
  let startY = 0
  commands.forEach(cmd => {
    if (cmd.type === 'M') {
      prevX = cmd.x
      prevY = cmd.y
      startX = cmd.x
      startY = cmd.y
    }
    else if (cmd.type === 'L') {
      prevX = cmd.x
      prevY = cmd.y
    }
    else if (cmd.type === 'C') {
      lines.push({ x1: toScreenX(prevX), y1: toScreenY(prevY), x2: toScreenX(cmd.x1), y2: toScreenY(cmd.y1) })
      lines.push({ x1: toScreenX(cmd.x2), y1: toScreenY(cmd.y2), x2: toScreenX(cmd.x), y2: toScreenY(cmd.y) })
      prevX = cmd.x
      prevY = cmd.y
    }
    else if (cmd.type === 'Z') {
      prevX = startX
      prevY = startY
    }
  })
  return lines
})
</script>

<style lang="scss" scoped>
.operate-keypoint-handler {
  position: absolute;
  width: 10px;
  height: 10px;
  left: 0;
  top: 0;
  margin: -5px 0 0 -5px;
  border: 1px solid $themeColor;
  background-color: #ffe873;
  border-radius: 1px;
}

.operate-point-lines {
  position: absolute;
  left: 0;
  top: 0;
  overflow: visible;
  pointer-events: none;

  line {
    stroke: $themeColor;
    stroke-width: 1;
    opacity: 0.6;
  }
}

// Overlay bắt click trên segment để thêm điểm: chỉ vùng nét vẽ (rộng 10px)
// bắt chuột, chỗ còn lại xuyên qua như cũ (svg cha đang pointer-events: none).
.operate-point-add-target {
  pointer-events: stroke;
  cursor: copy;
}

// Node neo: hộp bấm 16px trong suốt, hình vuông 10px hiện bên trong
.operate-point-node {
  position: absolute;
  width: 16px;
  height: 16px;
  left: 0;
  top: 0;
  margin: -8px 0 0 -8px;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;

  i {
    display: block;
    width: 10px;
    height: 10px;
    background-color: #fff;
    border: 1px solid $themeColor;
    border-radius: 1px;
  }

  &.control i {
    width: 8px;
    height: 8px;
    border-radius: 50%;
  }

  // Node đang chọn (để Delete xóa đúng điểm này): tô màu theme.
  &.selected i {
    background-color: $themeColor;
  }
}
</style>