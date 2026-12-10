<template>
  <div 
    class="canvas" 
    ref="canvasRef"
    @wheel="$event => handleMousewheelCanvas($event)"
    @mousedown="$event => handleClickBlankArea($event)"
    @dblclick="$event => handleDblClick($event)"
    v-contextmenu="contextmenus"
    v-click-outside="removeEditorAreaFocus"
  >
    <ElementCreateSelection
      v-if="creatingElement"
      :viewport="viewportRef"
      @created="data => insertElementFromCreateSelection(data)"
    />
    <ShapeCreateCanvas
      v-if="creatingCustomShape"
      @created="data => insertCustomShape(data)"
    />
    <SplitShapeLassoCanvas
      v-if="splittingShape"
      :elementId="activeElementIdList[0]"
      @created="data => handleSplitRegionCreated(data)"
      @cancelled="handleSplitRegionCancelled"
    />
    <div 
      class="viewport-wrapper"
      :style="{
        width: viewportStyles.width * canvasScale + 'px',
        height: viewportStyles.height * canvasScale + 'px',
        left: viewportStyles.left + 'px',
        top: viewportStyles.top + 'px',
      }"
    >
      <div class="operates">
        <LineConnectionPoint
          v-if="lineConnectionPoint"
          :x="lineConnectionPoint.x * canvasScale"
          :y="lineConnectionPoint.y * canvasScale"
        />
        <AlignmentLine 
          v-for="(line, index) in alignmentLines" 
          :key="index" 
          :type="line.type" 
          :axis="line.axis" 
          :length="line.length"
          :canvasScale="canvasScale"
        />
        <MultiSelectOperate 
          v-if="activeElementIdList.length > 1"
          :elementList="elementList"
          :scaleMultiElement="scaleMultiElement"
          :rotateGroupElement="rotateGroupElement"
        />
        <Operate
          v-for="element in elementList" 
          :key="element.id"
          :elementInfo="element"
          :isSelected="activeElementIdList.includes(element.id)"
          :isActive="handleElementId === element.id"
          :isActiveGroupElement="activeGroupElementId === element.id"
          :isMultiSelect="activeElementIdList.length > 1"
          :rotateElement="rotateElement"
          :scaleElement="scaleElement"
          :dragLineElement="dragLineElement"
          :moveShapeKeypoint="moveShapeKeypoint"
          :editShapePoint="editShapePoint"
          :addShapePoint="addShapePoint"
          :smoothenShapePoint="smoothenShapePoint"
          v-show="!hiddenElementIdList.includes(element.id)"
        />
        <ElementFloatLayer
          :elementList="elementList"
          :canvasRef="canvasRef"
          :viewportStyles="viewportStyles"
          :openLinkDialog="openLinkDialog"
        />
        <ViewportBackground />
      </div>

      <div 
        class="viewport" 
        ref="viewportRef"
        :style="{ transform: `scale(${canvasScale})` }"
      >
        <div class="master-layer" v-if="masterLayerElements.length">
          <ThumbnailElement
            v-for="(element, index) in masterLayerElements"
            :key="'master-' + element.id"
            :elementInfo="element"
            :elementIndex="index + 1"
          />
        </div>
        <MouseSelection 
          v-if="mouseSelectionVisible"
          :top="mouseSelection.top" 
          :left="mouseSelection.left" 
          :width="mouseSelection.width" 
          :height="mouseSelection.height" 
          :quadrant="mouseSelectionQuadrant"
        />
        <SplitRegionDisplay v-if="splitRegion" />      
        <EditableElement 
          v-for="(element, index) in elementList" 
          :key="element.id"
          :elementInfo="element"
          :elementIndex="index + 1"
          :isMultiSelect="activeElementIdList.length > 1"
          :selectElement="selectElement"
          :openLinkDialog="openLinkDialog"
          v-show="!hiddenElementIdList.includes(element.id)"
        />
      </div>
    </div>

    <div class="drag-mask" v-if="spaceKeyState"></div>

    <Ruler :viewportStyles="viewportStyles" :elementList="elementList" v-if="showRuler" />

    <Modal
      v-model:visible="linkDialogVisible" 
      :width="540"
    >
      <LinkDialog @close="linkDialogVisible = false" />
    </Modal>
  </div>
</template>

<script lang="ts" setup>
import { computed, nextTick, onMounted, onUnmounted, provide, ref, watch, useTemplateRef } from 'vue'
import { throttle } from 'lodash'
import { storeToRefs } from 'pinia'
import { useMainStore, useSlidesStore, useKeyboardStore } from '@/store'
import type { ContextmenuItem } from '@/components/Contextmenu/types'
import type { PPTShapeElement, Slide } from '@/types/slides'
import type { AlignmentLineProps, CreateCustomShapeData } from '@/types/edit'
import { injectKeySlideScale } from '@/types/injectKey'
import { removeAllRanges } from '@/utils/selection'
import { resolveMasterElements, resolveLayoutElements } from '@/utils/master'
import { KEYS } from '@/configs/hotkey'

import useViewportSize from './hooks/useViewportSize'
import useMouseSelection from './hooks/useMouseSelection'
import useDrop from './hooks/useDrop'
import useRotateElement from './hooks/useRotateElement'
import useRotateGroupElement from './hooks/useRotateGroupElement'
import useScaleElement from './hooks/useScaleElement'
import useSelectAndMoveElement from './hooks/useSelectElement'
import useDragElement from './hooks/useDragElement'
import useDragLineElement from './hooks/useDragLineElement'
import useMoveShapeKeypoint from './hooks/useMoveShapeKeypoint'
import useEditShapePoints from './hooks/useEditShapePoints'
import useInsertFromCreateSelection from './hooks/useInsertFromCreateSelection'

import useDeleteElement from '@/hooks/useDeleteElement'
import useCopyAndPasteElement from '@/hooks/useCopyAndPasteElement'
import useSelectElement from '@/hooks/useSelectElement'
import useScaleCanvas from '@/hooks/useScaleCanvas'
import useScreening from '@/hooks/useScreening'
import useSlideHandler from '@/hooks/useSlideHandler'
import useCreateElement from '@/hooks/useCreateElement'
import useCanvasElementList from '@/hooks/useCanvasElementList'

import EditableElement from './EditableElement.vue'
import ThumbnailElement from '@/views/components/ThumbnailSlide/ThumbnailElement.vue'
import MouseSelection from './MouseSelection.vue'
import SplitShapeLassoCanvas from './SplitShapeLassoCanvas.vue'
import SplitRegionDisplay from './SplitRegionDisplay.vue'
import ViewportBackground from './ViewportBackground.vue'
import ElementFloatLayer from './ElementFloatLayer/index.vue'
import AlignmentLine from './AlignmentLine.vue'
import LineConnectionPoint from './LineConnectionPoint.vue'
import Ruler from './Ruler.vue'
import ElementCreateSelection from './ElementCreateSelection.vue'
import ShapeCreateCanvas from './ShapeCreateCanvas.vue'
import MultiSelectOperate from './Operate/MultiSelectOperate.vue'
import Operate from './Operate/index.vue'
import LinkDialog from './LinkDialog.vue'
import Modal from '@/components/Modal.vue'
import message from '@/utils/message'

const mainStore = useMainStore()
const {
  activeElementIdList,
  activeGroupElementId,
  handleElementId,
  hiddenElementIdList,
  editorAreaFocus,
  gridLineSize,
  showRuler,
  showBubbleMenu,
  creatingElement,
  creatingCustomShape,
  splittingShape,
  splitRegion,
  canvasScale,
  textFormatPainter,
  isEditingMaster,
} = storeToRefs(mainStore)
const slidesStore = useSlidesStore()
const { currentSlide, slides, slideIndex, masterElements, masters, defaultLayoutId, editingLayoutId, editingParentElements } = storeToRefs(slidesStore)
const { ctrlKeyState, spaceKeyState } = storeToRefs(useKeyboardStore())

const viewportRef = useTemplateRef<HTMLElement>('viewportRef')
const alignmentLines = ref<AlignmentLineProps[]>([])

const linkDialogVisible = ref(false)
const openLinkDialog = () => linkDialogVisible.value = true

watch(handleElementId, () => {
  mainStore.setActiveGroupElementId('')
})

// Chế độ sửa master: canvas làm việc trên một slide giả chứa phần tử master,
// để toàn bộ công cụ canvas (chọn/kéo/xoay/tạo/xóa/sao chép) sửa thẳng master
// qua các action của slides store (đã rẽ nhánh khi isEditingMaster = true).
const masterSlide = computed<Slide | undefined>(() => {
  if (!isEditingMaster.value) return undefined
  return { id: 'master', elements: masterElements.value } as Slide
})
const editingSlide = computed(() => isEditingMaster.value ? masterSlide.value : currentSlide.value)

const { elementList } = useCanvasElementList(editingSlide)

// Lớp master chỉ đọc nằm dưới nội dung slide, thứ tự từ dưới lên: phần tử
// master cha → phần tử layout con → phần tử slide.
// - Chế độ thường: phần tử đã gộp (cha + con) của layout slide hiện tại đang
//   dùng, tôn trọng hideMaster; slide không có layout hợp lệ thì không hiện gì.
// - Chế độ sửa layout con: chỉ phần tử của master CHA (đã thay token theo
//   slide hiện tại làm ngữ cảnh); phần tử layout con nằm ở lớp sửa được phía
//   trên — canvas làm việc trên slide giả chứa masterElements, mà theo hợp
//   đồng store masterElements chính là phần tử của layout đang sửa, nên mọi
//   công cụ thêm/sửa/xóa/kéo-thả đều ghi vào LAYOUT, không ghi đè lên cha.
// - Chế độ sửa master cha: không có lớp này (phần tử cha sửa thẳng trên canvas).
const masterLayerElements = computed(() => {
  if (!isEditingMaster.value) {
    if (!currentSlide.value || currentSlide.value.hideMaster) return []
    return resolveLayoutElements(masters.value, defaultLayoutId.value, currentSlide.value, slideIndex.value, slides.value.length)
  }
  if (!editingLayoutId.value) return []
  if (!editingParentElements.value.length) return []
  return resolveMasterElements(editingParentElements.value, slideIndex.value, slides.value.length)
})

// Vào/ra chế độ master thì căn giữa lại khung làm việc: banner master cao
// 40 px hiện/khuất làm chiều cao vùng làm việc đổi, mà Canvas không remount
// nên không có lần đo lại nào — đo lại sau 1 nhịp để banner đã ổn định.
// Thoát chế độ master thì xóa lựa chọn phần tử đang chọn.
watch(isEditingMaster, (value) => {
  if (!value) mainStore.setActiveElementIdList([])
  nextTick(() => mainStore.requestCanvasFit())
})

const canvasRef = useTemplateRef<HTMLElement>('canvasRef')
const { dragViewport, viewportStyles } = useViewportSize(canvasRef)

useDrop(canvasRef)

const { mouseSelection, mouseSelectionVisible, mouseSelectionQuadrant, updateMouseSelection } = useMouseSelection(elementList, viewportRef)

const { dragElement } = useDragElement(elementList, alignmentLines, canvasScale)
const { dragLineElement, lineConnectionPoint } = useDragLineElement(elementList)
const { selectElement } = useSelectAndMoveElement(elementList, dragElement)
const { scaleElement, scaleMultiElement } = useScaleElement(elementList, alignmentLines, canvasScale)
const { rotateElement } = useRotateElement(elementList, viewportRef, canvasScale)
const { rotateGroupElement } = useRotateGroupElement(elementList, viewportRef, canvasScale)
const { moveShapeKeypoint } = useMoveShapeKeypoint(elementList, canvasScale)
const { editShapePoint, addShapePoint, smoothenShapePoint } = useEditShapePoints(elementList, canvasScale)

const { selectAllElements } = useSelectElement()
const { deleteAllElements } = useDeleteElement()
const { pasteElement } = useCopyAndPasteElement()
const { enterScreeningFromStart } = useScreening()
const { updateSlideIndex } = useSlideHandler()
const { createTextElement, createShapeElement } = useCreateElement()

// 组件渲染时，如果存在元素焦点，需要清除
// 这种情况存在于：有焦点元素的情况下进入了放映模式，再退出时，需要清除原先的焦点（因为可能已经切换了页面）
onMounted(() => {
  if (activeElementIdList.value.length) {
    nextTick(() => mainStore.setActiveElementIdList([]))
  }
})

// 点击画布的空白区域：清空焦点元素、设置画布焦点、清除文字选区、清空格式刷状态
const handleClickBlankArea = (e: MouseEvent) => {
  if (activeElementIdList.value.length) mainStore.setActiveElementIdList([])

  if (!spaceKeyState.value) updateMouseSelection(e)
  else dragViewport(e)

  if (!editorAreaFocus.value) mainStore.setEditorareaFocus(true)
  if (textFormatPainter.value) mainStore.setTextFormatPainter(null)
  removeAllRanges()
}

// 双击空白处插入文本
const handleDblClick = (e: MouseEvent) => {
  if (activeElementIdList.value.length || creatingElement.value || creatingCustomShape.value) return
  if (!viewportRef.value) return

  const viewportRect = viewportRef.value.getBoundingClientRect()
  const left = (e.pageX - viewportRect.x) / canvasScale.value
  const top = (e.pageY - viewportRect.y) / canvasScale.value

  createTextElement({
    left,
    top,
    width: 200 / canvasScale.value, // 除以 canvasScale 是为了与点击选区创建的形式保持相同的宽度
    height: 0,
  })
}

// 画布注销时清空格式刷状态
onUnmounted(() => {
  if (textFormatPainter.value) mainStore.setTextFormatPainter(null)
})

// 移除画布编辑区域焦点
const removeEditorAreaFocus = () => {
  if (editorAreaFocus.value) mainStore.setEditorareaFocus(false)
}

// 滚动鼠标
const { scaleCanvas } = useScaleCanvas()
const throttleScaleCanvas = throttle(scaleCanvas, 100, { leading: true, trailing: false })
const throttleUpdateSlideIndex = throttle(updateSlideIndex, 300, { leading: true, trailing: false })

const handleMousewheelCanvas = (e: WheelEvent) => {
  e.preventDefault()

  // 按住Ctrl键时：缩放画布
  if (ctrlKeyState.value) {
    if (e.deltaY > 0) throttleScaleCanvas('-')
    else if (e.deltaY < 0) throttleScaleCanvas('+')
  }
  // 上下翻页
  else {
    if (e.deltaY > 0) throttleUpdateSlideIndex(KEYS.DOWN)
    else if (e.deltaY < 0) throttleUpdateSlideIndex(KEYS.UP)
  }
}

// 开关标尺
const toggleRuler = () => {
  mainStore.setRulerState(!showRuler.value)
}

// 开关浮动菜单
const toggleBubbleMenu = () => {
  mainStore.setBubbleMenuState(!showBubbleMenu.value)
  message.success(`Menu bong bóng của phần tử đã ${showBubbleMenu.value ? 'bật' : 'tắt'}`)
}

// 在鼠标绘制的范围插入元素
const { insertElementFromCreateSelection, formatCreateSelection } = useInsertFromCreateSelection(viewportRef)

// 插入自定义任意多边形
const insertCustomShape = (data: CreateCustomShapeData) => {
  const {
    start,
    end,
    path,
    viewBox,
  } = data
  const position = formatCreateSelection({ start, end })
  if (position) {
    const supplement: Partial<PPTShapeElement> = {}
    if (data.fill) supplement.fill = data.fill
    if (data.outline) supplement.outline = data.outline
    createShapeElement(position, { path, viewBox }, supplement)
  }

  mainStore.setCreatingCustomShapeState(false)
}

// Vẽ xong vùng chọn để tách shape: đổi các điểm từ tọa độ trang sang tọa
// độ slide rồi lưu vào store (không kẹp vào trong slide — shape có thể thò
// ra ngoài slide, kẹp sẽ làm lệch phép cắt).
const handleSplitRegionCreated = (data: { elementId: string, points: [number, number][] }) => {
  mainStore.setSplittingShapeState(false)
  if (!viewportRef.value) return
  const viewportRect = viewportRef.value.getBoundingClientRect()
  const slidePoints: [number, number][] = data.points.map(([x, y]) => [
    (x - viewportRect.x) / canvasScale.value,
    (y - viewportRect.y) / canvasScale.value,
  ])
  // Bỏ điểm trùng liên tiếp; vùng quá nhỏ (bấm nhầm) thì bỏ qua.
  const cleaned: [number, number][] = []
  for (const p of slidePoints) {
    const last = cleaned[cleaned.length - 1]
    if (!last || Math.hypot(p[0] - last[0], p[1] - last[1]) > 0.5) cleaned.push(p)
  }
  if (cleaned.length < 3) return
  const xs = cleaned.map(p => p[0])
  const ys = cleaned.map(p => p[1])
  if (Math.max(...xs) - Math.min(...xs) < 2 || Math.max(...ys) - Math.min(...ys) < 2) return
  mainStore.setSplitRegion({ elementId: data.elementId, points: cleaned })
}

const handleSplitRegionCancelled = () => {
  mainStore.setSplittingShapeState(false)
}

// Đổi lựa chọn sang shape khác (hoặc bỏ chọn) thì vùng chọn cũ không còn
// ý nghĩa → xóa để khỏi cắt nhầm.
watch(activeElementIdList, () => {
  if (splitRegion.value && (activeElementIdList.value.length !== 1 || activeElementIdList.value[0] !== splitRegion.value.elementId)) {
    mainStore.setSplitRegion(null)
  }
})

const contextmenus = (): ContextmenuItem[] => {
  return [
    {
      text: 'Dán',
      subText: 'Ctrl + V',
      handler: pasteElement,
    },
    {
      text: 'Chọn tất cả',
      subText: 'Ctrl + A',
      handler: selectAllElements,
    },
    {
      text: 'Thước',
      subText: showRuler.value ? '√' : '',
      handler: toggleRuler,
    },
    {
      text: 'Đường lưới',
      handler: () => mainStore.setGridLineSize(gridLineSize.value ? 0 : 50),
      children: [
        {
          text: 'Không có',
          subText: gridLineSize.value === 0 ? '√' : '',
          handler: () => mainStore.setGridLineSize(0),
        },
        {
          text: 'Nhỏ',
          subText: gridLineSize.value === 25 ? '√' : '',
          handler: () => mainStore.setGridLineSize(25),
        },
        {
          text: 'Vừa',
          subText: gridLineSize.value === 50 ? '√' : '',
          handler: () => mainStore.setGridLineSize(50),
        },
        {
          text: 'Lớn',
          subText: gridLineSize.value === 100 ? '√' : '',
          handler: () => mainStore.setGridLineSize(100),
        },
      ],
    },
    {
      text: 'Đặt lại trang hiện tại',
      handler: deleteAllElements,
    },
    {
      text: 'Menu bong bóng',
      subText: showBubbleMenu.value ? '√' : '',
      handler: toggleBubbleMenu,
    },
    { divider: true },
    {
      text: 'Trình chiếu',
      subText: 'F5',
      handler: enterScreeningFromStart,
    },
    { divider: true },
    {
      text: 'Chuyển slide',
      handler: () => mainStore.requestAnimationPanel('slide'),
    },
    {
      text: 'Hiệu ứng',
      handler: () => mainStore.requestAnimationPanel('element'),
    },
  ]
}

provide(injectKeySlideScale, canvasScale)
</script>

<style lang="scss" scoped>
.canvas {
  height: 100%;
  user-select: none;
  overflow: hidden;
  background-color: $canvasBg;
  position: relative;
}
.drag-mask {
  cursor: grab;
  @include absolute-0();
}
.viewport-wrapper {
  position: absolute;
  box-shadow: 0 1px 3px rgba(15, 23, 42, .08), 0 8px 24px rgba(15, 23, 42, .12);
}
.viewport {
  position: absolute;
  top: 0;
  left: 0;
  transform-origin: 0 0;
}
.master-layer {
  pointer-events: none;
}
</style>
