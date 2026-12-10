<template>
  <div class="canvas-tool">
    <div class="left-handler">
      <span class="handler-item" :class="{ 'disable': !canUndo }" v-tooltip="'Hoàn tác (Ctrl + Z)'" @click="undo()">
        <i-icon-park-outline:back />
      </span>
      <span class="handler-item" :class="{ 'disable': !canRedo }" v-tooltip="'Làm lại (Ctrl + Y)'" @click="redo()">
        <i-icon-park-outline:next />
      </span>
      <div class="more">
        <Divider type="vertical" style="height: 20px;" />
        <Popover class="more-icon" trigger="click" v-model:value="moreVisible" :offset="10">
          <template #content>
            <PopoverMenuItem class="popover-menu-item" @click="toggleNotesPanel(); moreVisible = false"><i-icon-park-outline:comment class="icon" />Bảng ghi chú</PopoverMenuItem>
            <PopoverMenuItem class="popover-menu-item" @click="toggleSelectPanel(); moreVisible = false"><i-icon-park-outline:move-one class="icon" />Ngăn chọn</PopoverMenuItem>
            <PopoverMenuItem class="popover-menu-item" @click="toggleSraechPanel(); moreVisible = false"><i-icon-park-outline:search class="icon" />Tìm và thay thế</PopoverMenuItem>
          </template>
          <span class="handler-item" v-tooltip="'Thêm công cụ'">
            <i-icon-park-outline:more />
          </span>
        </Popover>
        <span class="handler-item" :class="{ 'active': showNotesPanel }" v-tooltip="'Bảng ghi chú'" @click="toggleNotesPanel()">
          <i-icon-park-outline:comment />
        </span>
        <span class="handler-item" :class="{ 'active': showSelectPanel }" v-tooltip="'Ngăn chọn'" @click="toggleSelectPanel()">
          <i-icon-park-outline:move-one />
        </span>
        <span class="handler-item" :class="{ 'active': showSearchPanel }" v-tooltip="'Tìm/Thay thế (Ctrl + F)'" @click="toggleSraechPanel()">
          <i-icon-park-outline:search />
        </span>
      </div>
    </div>

    <div class="add-element-handler">
      <div class="insert-handler-item group-btn" :class="{ 'active': creatingElement?.type === 'text' }" v-tooltip="'Chèn chữ'">
        <div class="group-btn-main" @click="drawText()"><i-icon-park-outline:font-size class="icon" /><span class="tool-label">Hộp chữ</span></div>
        
        <Popover trigger="click" v-model:value="textTypeSelectVisible" style="height: 100%;" :offset="10">
          <template #content>
            <PopoverMenuItem @click="() => { drawText(); textTypeSelectVisible = false }"><i-icon-park-outline:text-rotation-none class="icon" /> Hộp văn bản ngang</PopoverMenuItem>
            <PopoverMenuItem @click="() => { drawText(true); textTypeSelectVisible = false }"><i-icon-park-outline:text-rotation-down class="icon" /> Hộp văn bản dọc</PopoverMenuItem>
            <PopoverMenuItem @click="() => { textDummyVisible = true; textTypeSelectVisible = false }"><i-icon-park-outline:align-text-left class="icon" /> Text dummy</PopoverMenuItem>
          </template>
          <span class="arrow"><i-icon-park-outline:down /></span>
        </Popover>
      </div>
      <div class="insert-handler-item group-btn" :class="{ 'active': creatingCustomShape || splittingShape || creatingElement?.type === 'shape' }" v-tooltip="'Chèn hình'" :offset="10">
        <Popover trigger="click" style="height: 100%;" v-model:value="shapePoolVisible" :offset="10">
          <template #content>
            <ShapePool @select="shape => drawShape(shape)" />
          </template>
          <div class="group-btn-main"><i-icon-park-outline:graphic-design class="icon" /><span class="tool-label">Hình</span></div>
        </Popover>
        
        <Popover trigger="click" v-model:value="shapeMenuVisible" style="height: 100%;" :offset="10">
          <template #content>
            <PopoverMenuItem @click="shapeMenuVisible = false; shapePoolVisible = true"><i-icon-park-outline:graphic-design class="icon" />Hình có sẵn</PopoverMenuItem>
            <PopoverMenuItem @click="() => { svgPathEditorVisible = true; shapeMenuVisible = false }"><i-icon-park-outline:connection class="icon" />Vẽ đường</PopoverMenuItem>
            <PopoverMenuItem @click="() => { drawCustomShape(); shapeMenuVisible = false }"><i-icon-park-outline:writing-fluently class="icon" />Vẽ tự do</PopoverMenuItem>
          </template>
          <span class="arrow"><i-icon-park-outline:down /></span>
        </Popover>
      </div>
      <div class="insert-handler-item" :class="{ 'active': splittingShape }" v-tooltip="'Vẽ vùng chọn (tách hình)'" @click="startSplitShape()">
        <i-icon-park-outline:tailoring class="icon" />
      </div>
      <!-- Bấm thẳng icon Ảnh thì mở menu lựa chọn chèn (Tải ảnh lên / Thư viện
           / Tạo ảnh AI) thay vì mở ngay hộp chọn file — trước đây bấm icon là
           mở thẳng hộp chọn file, còn các lựa chọn khác giấu sau mũi tên nhỏ
           nên người mới không tìm thấy. -->
      <div class="insert-handler-item group-btn" v-tooltip="'Chèn ảnh'">
        <div class="group-btn-main" @click="imageMenuVisible = true"><i-icon-park-outline:picture class="icon" /><span class="tool-label">Ảnh</span></div>
        
        <Popover trigger="click" v-model:value="imageMenuVisible" style="height: 100%;" :offset="10">
          <template #content>
            <FileInput @change="files => { insertImageElement(files); imageMenuVisible = false }">
              <PopoverMenuItem><i-icon-park-outline:upload class="icon" /> Tải ảnh lên</PopoverMenuItem>
            </FileInput>
            <PopoverMenuItem @click="openImageLibPanel(); imageMenuVisible = false"><i-icon-park-outline:picture class="icon" /> Thư viện ảnh trực tuyến</PopoverMenuItem>
            <PopoverMenuItem @click="openIconLibPanel(); imageMenuVisible = false"><i-icon-park-outline:application class="icon" /> Thư viện icon</PopoverMenuItem>
            <PopoverMenuItem @click="openAiImagePanel(); imageMenuVisible = false"><i-icon-park-outline:magic class="icon" /> Tạo ảnh AI</PopoverMenuItem>
          </template>
          <span class="arrow"><i-icon-park-outline:down /></span>
        </Popover>
      </div>
      <Divider type="vertical" class="group-divider" />
      <Popover trigger="click" v-model:value="linePoolVisible" :offset="10">
        <template #content>
          <LinePool @select="line => drawLine(line)" />
        </template>
        <div class="insert-handler-item" :class="{ 'active': creatingElement?.type === 'line' }" v-tooltip="'Chèn đường thẳng'">
          <i-icon-park-outline:connection class="icon" />
        </div>
      </Popover>
      <Popover trigger="click" v-model:value="chartPoolVisible" :offset="10">
        <template #content>
          <ChartPool @select="chart => { createChartElement(chart); chartPoolVisible = false }" />
        </template>
        <div class="insert-handler-item" v-tooltip="'Chèn biểu đồ'">
          <i-icon-park-outline:chart-proportion class="icon" />
        </div>
      </Popover>
      <Popover trigger="click" v-model:value="tableGeneratorVisible" :offset="10">
        <template #content>
          <TableGenerator
            @close="tableGeneratorVisible = false"
            @insert="({ row, col }) => { createTableElement(row, col); tableGeneratorVisible = false }"
          />
        </template>
        <div class="insert-handler-item" v-tooltip="'Chèn bảng'">
          <i-icon-park-outline:insert-table class="icon" />
        </div>
      </Popover>
      <div class="insert-handler-item" v-tooltip="'Chèn công thức'" @click="latexEditorVisible = true">
        <i-icon-park-outline:formula class="icon" />
      </div>
      <Popover trigger="click" v-model:value="mediaInputVisible" :offset="10">
        <template #content>
          <MediaInput 
            @close="mediaInputVisible = false"
            @insertVideo="({ src, ext }) => { createVideoElement(src, ext); mediaInputVisible = false }"
            @insertAudio="({ src, ext }) => { createAudioElement(src, ext); mediaInputVisible = false }"
          />
        </template>
        <div class="insert-handler-item" v-tooltip="'Chèn âm thanh/video'">
          <i-icon-park-outline:video-two class="icon" />
        </div>
      </Popover>
      <div class="insert-handler-item" :class="{ 'active': showSymbolPanel }" v-tooltip="'Chèn ký tự'" @click="toggleSymbolPanel()">
        <i-icon-park-outline:symbol class="icon" />
      </div>
      <Divider type="vertical" class="group-divider" />
      <div class="insert-handler-item group-btn" v-tooltip="'Hợp nhất hình dạng'">
        <div class="group-btn-main" @click="canMergeShapes && mergeShapes()"><i-icon-park-outline:union-selection class="icon" /></div>
        <Popover trigger="click" v-model:value="mergeMenuVisible" style="height: 100%;" :offset="10">
          <template #content>
            <PopoverMenuItem @click="mergeShapes(); mergeMenuVisible = false"><i-icon-park-outline:union-selection class="icon" />Hợp nhất</PopoverMenuItem>
            <PopoverMenuItem @click="fragmentShapes(); mergeMenuVisible = false"><i-icon-park-outline:split class="icon" />Chia nhỏ</PopoverMenuItem>
          </template>
          <span class="arrow"><i-icon-park-outline:down /></span>
        </Popover>
      </div>
      <div class="insert-handler-item" v-tooltip="'Làm mượt hình dạng'" @click="smoothShapes()">
        <i-icon-park-outline:waves class="icon" />
      </div>
    </div>

    <div class="right-handler">
      <Divider type="vertical" style="height: 20px; margin: 0 4px;" />
      <Popover trigger="click" v-model:value="slideAnimationVisible" :offset="10">
        <template #content>
          <div class="animation-popover">
            <div class="popover-title">Chuyển slide</div>
            <SlideAnimationPanel />
          </div>
        </template>
        <span class="handler-item viewport-size anim-btn" :class="{ 'active': slideAnimationVisible }" v-tooltip="'Chuyển slide — hiệu ứng chuyển cảnh giữa các slide'">
          <i-icon-park-outline:slide-two />
          <span class="anim-label">Chuyển slide</span>
        </span>
      </Popover>
      <Popover trigger="click" v-model:value="elementAnimationVisible" :offset="10">
        <template #content>
          <div class="animation-popover animation-popover--element">
            <div class="popover-title">Hiệu ứng</div>
            <ElementAnimationPanel compact />
          </div>
        </template>
        <span class="handler-item viewport-size anim-btn" :class="{ 'active': elementAnimationVisible }" v-tooltip="'Hiệu ứng — hiệu ứng xuất hiện của phần tử đang chọn'">
          <i-icon-park-outline:effects />
          <span class="anim-label">Hiệu ứng</span>
        </span>
      </Popover>
      <Divider type="vertical" style="height: 20px; margin: 0 4px;" />
      <span class="handler-item viewport-size" v-tooltip="'Thu nhỏ khung vẽ (Ctrl + -)'" @click="scaleCanvas('-')">
        <i-icon-park-outline:minus />
      </span>
      <Popover trigger="click" v-model:value="canvasScaleVisible">
        <template #content>
          <PopoverMenuItem
            v-for="item in canvasScalePresetList" 
            :key="item" 
            @click="applyCanvasPresetScale(item)"
          >{{item}}%</PopoverMenuItem>
          <PopoverMenuItem @click="resetCanvas(); canvasScaleVisible = false">Vừa màn hình</PopoverMenuItem>
        </template>
        <span class="text">{{ canvasScalePercentage }}</span>
      </Popover>
      <span class="handler-item viewport-size" v-tooltip="'Phóng to khung vẽ (Ctrl + =)'" @click="scaleCanvas('+')">
        <i-icon-park-outline:plus />
      </span>
      <span class="handler-item viewport-size-adaptation" v-tooltip="'Vừa màn hình (Ctrl + 0)'" @click="resetCanvas()">
        <i-icon-park-outline:full-screen />
      </span>
    </div>

    <Modal
      v-model:visible="latexEditorVisible" 
      :width="880"
    >
      <LaTeXEditor 
        @close="latexEditorVisible = false"
        @update="data => { createLatexElement(data); latexEditorVisible = false }"
      />
    </Modal>

    <Modal
      v-model:visible="svgPathEditorVisible"
      :width="800"
    >
      <SVGPathEditor
        @close="svgPathEditorVisible = false"
        @insert="path => insertSvgPath(path)"
      />
    </Modal>

    <Modal
      v-model:visible="textDummyVisible"
      :width="520"
    >
      <TextDummyDialog
        @close="textDummyVisible = false"
        @insert="data => insertDummyText(data)"
      />
    </Modal>
  </div>
</template>

<script lang="ts" setup>
import { ref, nextTick, watch } from 'vue'
import { storeToRefs } from 'pinia'
import { useMainStore, useSlidesStore, useSnapshotStore } from '@/store'
import { compressImageFile } from '@/utils/imageCompress'
import type { ShapePoolItem } from '@/configs/shapes'
import type { LinePoolItem } from '@/configs/lines'
import type { PPTShapeElement } from '@/types/slides'
import useScaleCanvas from '@/hooks/useScaleCanvas'
import useHistorySnapshot from '@/hooks/useHistorySnapshot'
import useCreateElement from '@/hooks/useCreateElement'
import useMergeShapes from '@/hooks/useMergeShapes'
import useSplitShape from '@/hooks/useSplitShape'
import message from '@/utils/message'

import ShapePool from './ShapePool.vue'
import LinePool from './LinePool.vue'
import ChartPool from './ChartPool.vue'
import TableGenerator from './TableGenerator.vue'
import MediaInput from './MediaInput.vue'
import SlideAnimationPanel from '../Toolbar/SlideAnimationPanel.vue'
import ElementAnimationPanel from '../Toolbar/ElementAnimationPanel.vue'
import SVGPathEditor from './SVGPathEditor.vue'
import TextDummyDialog from './TextDummyDialog.vue'
import LaTeXEditor from '@/components/LaTeXEditor/index.vue'
import FileInput from '@/components/FileInput.vue'
import Modal from '@/components/Modal.vue'
import Divider from '@/components/Divider.vue'
import Popover from '@/components/Popover.vue'
import PopoverMenuItem from '@/components/PopoverMenuItem.vue'

const mainStore = useMainStore()
const slidesStore = useSlidesStore()
const { creatingElement, creatingCustomShape, splittingShape, showSelectPanel, showSearchPanel, showNotesPanel, showSymbolPanel, showImageLibPanel, animationPanelRequest } = storeToRefs(mainStore)
const { canUndo, canRedo } = storeToRefs(useSnapshotStore())
const { theme, viewportRatio, viewportSize } = storeToRefs(slidesStore)

const { redo, undo } = useHistorySnapshot()

const {
  scaleCanvas,
  setCanvasScalePercentage,
  resetCanvas,
  canvasScalePercentage,
} = useScaleCanvas()

const canvasScalePresetList = [200, 150, 125, 100, 75, 50]
const canvasScaleVisible = ref(false)
const slideAnimationVisible = ref(false)
const elementAnimationVisible = ref(false)

// Menu chuột phải nhờ mở panel Chuyển slide / Hiệu ứng: popover nằm ở
// đây nên đọc yêu cầu từ store rồi mở, xong xóa yêu cầu.
watch(animationPanelRequest, kind => {
  if (!kind) return
  if (kind === 'slide') slideAnimationVisible.value = true
  else elementAnimationVisible.value = true
  mainStore.clearAnimationPanelRequest()
})

const applyCanvasPresetScale = (value: number) => {
  setCanvasScalePercentage(value)
  canvasScaleVisible.value = false
}

const {
  createImageElement,
  createChartElement,
  createTableElement,
  createTextElement,
  createLatexElement,
  createVideoElement,
  createAudioElement,
  createShapeElement,
} = useCreateElement()

const { canMergeShapes, mergeShapes, fragmentShapes, smoothShapes } = useMergeShapes()

const insertImageElement = (files: FileList) => {
  const imageFile = files[0]
  if (!imageFile) return
  // Chèn ảnh từ PC: nén trước khi tạo element (nén lỗi thì giữ gốc, không chặn chèn).
  compressImageFile(imageFile).then(({ dataUrl }) => {
    if (dataUrl) createImageElement(dataUrl)
  })
}

const shapePoolVisible = ref(false)
const linePoolVisible = ref(false)
const chartPoolVisible = ref(false)
const tableGeneratorVisible = ref(false)
const mediaInputVisible = ref(false)
const latexEditorVisible = ref(false)
const svgPathEditorVisible = ref(false)
const textDummyVisible = ref(false)
const textTypeSelectVisible = ref(false)
const shapeMenuVisible = ref(false)
const imageMenuVisible = ref(false)
const moreVisible = ref(false)
const mergeMenuVisible = ref(false)

// 绘制文字范围
const drawText = (vertical = false) => {
  mainStore.setCreatingElement({
    type: 'text',
    vertical,
  })
}

// Chèn hộp chữ giả (Text dummy): hộp ngang 800x56 căn giữa slide, chiều cao
// tự nở theo nội dung; 1 lần chèn = 1 Ctrl+Z.
const insertDummyText = (data: { html: string, fontName: string }) => {
  const width = 800
  const height = 56
  const position = {
    width,
    height,
    left: (viewportSize.value - width) / 2,
    top: (viewportSize.value * viewportRatio.value - height) / 2,
  }
  createTextElement(position, { content: data.html, fontName: data.fontName })
  textDummyVisible.value = false
}

// 绘制形状范围
const drawShape = (shape: ShapePoolItem) => {
  mainStore.setCreatingElement({
    type: 'shape',
    data: shape,
  })
  shapePoolVisible.value = false
}
// 绘制自定义任意多边形
const drawCustomShape = () => {
  mainStore.setCreatingCustomShapeState(true)
  shapePoolVisible.value = false
}
// Vẽ vùng chọn để tách shape: chỉ khi đang chọn đúng 1 shape; bấm lại để tắt.
const { getTargetShape } = useSplitShape()
const startSplitShape = () => {
  if (splittingShape.value) {
    mainStore.setSplittingShapeState(false)
    return
  }
  if (!getTargetShape()) {
    message.warning('Hãy chọn đúng 1 hình (shape) rồi mới vẽ vùng chọn.')
    return
  }
  mainStore.setSplitRegion(null)
  mainStore.setSplittingShapeState(true)
}
// 根据路径插入形状
const insertSvgPath = (path: string) => {
  const width = 400
  const height = 400
  const isClosedPath = /z\s*$/i.test(path)
  const position = {
    width,
    height,
    left: (viewportSize.value - width) / 2,
    top: (viewportSize.value * viewportRatio.value - height) / 2,
  }
  const supplement: Partial<PPTShapeElement> = isClosedPath
    ? { fill: theme.value.themeColors[0] }
    : {
      fill: 'rgba(0, 0, 0, 0)',
      outline: {
        width: 2,
        color: theme.value.themeColors[0],
        style: 'solid',
      },
    }

  createShapeElement(position, {
    path,
    viewBox: [width, height],
  }, supplement)
  svgPathEditorVisible.value = false
}

// 绘制线条路径
const drawLine = (line: LinePoolItem) => {
  mainStore.setCreatingElement({
    type: 'line',
    data: line,
  })
  linePoolVisible.value = false
}

// 打开选择面板
const toggleSelectPanel = () => {
  mainStore.setSelectPanelState(!showSelectPanel.value)
}

// 打开搜索替换面板
const toggleSraechPanel = () => {
  mainStore.setSearchPanelState(!showSearchPanel.value)
}

// 打开批注面板
const toggleNotesPanel = () => {
  mainStore.setNotesPanelState(!showNotesPanel.value)
}

// 打开符号面板
const toggleSymbolPanel = () => {
  mainStore.setSymbolPanelState(!showSymbolPanel.value)
}

// 打开图库面板（tab Tìm ảnh）
const openImageLibPanel = () => openImageLibPanelWithTab('search')

// 打开图库面板并 chọn sẵn tab Tạo ảnh AI
const openAiImagePanel = () => openImageLibPanelWithTab('ai')

// 打开图标库面板
const openIconLibPanel = () => {
  mainStore.setIconLibPanelState(true)
}

// Mở panel thư viện ảnh với tab chỉ định; panel đang mở thì đóng rồi mở
// lại để đọc đúng tab (panel mount bằng v-if nên đọc tab lúc mount).
const openImageLibPanelWithTab = (tab: 'search' | 'ai') => {
  mainStore.setImageLibPanelTab(tab)
  if (showImageLibPanel.value) {
    mainStore.setImageLibPanelState(false)
    nextTick(() => mainStore.setImageLibPanelState(true))
  }
  else mainStore.setImageLibPanelState(true)
}
</script>

<style lang="scss" scoped>
.canvas-tool {
  position: relative;
  border-bottom: 1px solid $borderColor;
  background-color: #fff;
  display: flex;
  justify-content: space-between;
  padding: 0 10px;
  font-size: 13px;
  user-select: none;
}
.left-handler, .more {
  display: flex;
  align-items: center;
}
.more-icon {
  display: none;
}
.popover-menu-item {
  display: flex;
  padding: 8px 10px;

  .icon {
    font-size: 18px;
    margin-right: 8px;
  }
}
.add-element-handler {
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  display: flex;

  & > div {
    flex-shrink: 0;
  }

  .insert-handler-item {
    height: 30px;
    font-size: 14px;
    margin: 0 2px;
    padding: 0 6px;
    display: flex;
    justify-content: center;
    align-items: center;
    border-radius: $borderRadius;
    overflow: hidden;
    cursor: pointer;

    // Nhãn chữ cho công cụ chính (Hộp chữ / Hình / Ảnh) để người mới
    // biết icon nào làm gì mà không cần chờ tooltip; màn hẹp thì ẩn
    // nhãn để khỏi chật thanh công cụ.
    .tool-label {
      font-size: 12px;
      margin-left: 4px;
      white-space: nowrap;
    }

    &:not(.group-btn):hover {
      background-color: rgba(37, 99, 235, .08);
    }

    &.active {
      background-color: $primarySoft;
      color: $themeColor;
    }


    .icon {
      margin-right: 0;
    }

    &.group-btn {
      margin-right: 6px;
      padding: 0;

      &:hover {
        background-color: rgba(37, 99, 235, .08);
      }

      .group-btn-main {
        height: 100%;
        display: flex;
        justify-content: center;
        align-items: center;
        padding: 0 5px;

        &:hover {
          background-color: rgba(37, 99, 235, .12);
        }
      }

      .arrow {
        height: 100%;
        display: flex;
        justify-content: center;
        align-items: center;
        font-size: 12px;
        padding: 0 1px;
  
        &:hover {
          background-color: rgba(37, 99, 235, .12);
        }
      }
    }
  }
  // Vạch phân nhóm chức năng trong cụm chèn: [Hộp chữ/Hình/Ảnh] |
  // [Đường/Biểu đồ/Bảng/Công thức/Media/Ký tự] | [Hợp nhất/Làm mượt].
  .group-divider {
    align-self: center;
    height: 20px;
    margin: 0 4px;
  }
}
.handler-item {
  height: 30px;
  font-size: 14px;
  margin: 0 2px;
  display: flex;
  justify-content: center;
  align-items: center;
  border-radius: $borderRadius;
  overflow: hidden;
  cursor: pointer;

  &.disable {
    opacity: .5;
  }
}
.left-handler, .right-handler {
  .handler-item {
    padding: 0 8px;

    &.active {
      background-color: $primarySoft;
      color: $themeColor;
    }
    &:not(.disable):hover {
      background-color: rgba(37, 99, 235, .08);
    }
  }
}
.right-handler {
  display: flex;
  align-items: center;

  .animation-popover {
    width: 228px;
    max-height: min(70vh, 640px);
    overflow-y: auto;
    overflow-x: hidden;
    text-align: left;
  }
  .animation-popover--element {
    max-height: min(70vh, 560px);
  }
  .popover-title {
    font-size: 13px;
    font-weight: 700;
    text-align: left;
    margin-bottom: 8px;
  }

  .text {
    display: inline-block;
    width: 40px;
    text-align: center;
    cursor: pointer;
  }

  .viewport-size {
    font-size: 13px;
  }

  // Nhãn chữ cạnh 2 icon Chuyển slide / Hiệu ứng để người mới biết đó
  // là gì (trước đây chỉ có icon không chữ). Màn hẹp thì ẩn nhãn, chỉ
  // giữ icon + tooltip như cũ để khỏi tràn thanh công cụ.
  .anim-btn .anim-label {
    font-size: 12px;
    margin-left: 5px;
    white-space: nowrap;
  }
}

@media screen and (width <= 1366px) {
  .add-element-handler {
    .insert-handler-item {
      padding: 0 6px;
    }
    // Màn hẹp: ẩn nhãn chữ, chỉ giữ icon + tooltip để khỏi chật.
    .tool-label {
      display: none;
    }
  }
}
@media screen and (width <= 1200px) {
  .right-handler .text {
    display: none;
  }
  .right-handler .anim-label {
    display: none;
  }
  .more > .handler-item {
    display: none;
  }
  .more-icon {
    display: block;
  }
}
@media screen and (width <= 1000px) {
  .left-handler, .right-handler {
    display: none;
  }
}
</style>