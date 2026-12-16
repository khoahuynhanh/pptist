<template>
  <div 
    class="editable-element"
    ref="elementRef"
    :id="`editable-element-${elementInfo.id}`"
    :style="{
      zIndex: elementIndex,
    }"
  >
    <component
      :is="currentElementComponent"
      :elementInfo="elementInfo"
      :selectElement="selectElement"
      :contextmenus="contextmenus"
    ></component>
  </div>
</template>

<script lang="ts" setup>
import { computed } from 'vue'
import { storeToRefs } from 'pinia'
import { ElementTypes, type PPTElement, type PPTImageElement, type PPTShapeElement } from '@/types/slides'
import type { ContextmenuItem } from '@/components/Contextmenu/types'

import useLockElement from '@/hooks/useLockElement'
import useDeleteElement from '@/hooks/useDeleteElement'
import useCombineElement from '@/hooks/useCombineElement'
import useOrderElement from '@/hooks/useOrderElement'
import useAlignElementToCanvas from '@/hooks/useAlignElementToCanvas'
import useCopyAndPasteElement from '@/hooks/useCopyAndPasteElement'
import useSelectElement from '@/hooks/useSelectElement'
import useShapeImage from '@/hooks/useShapeImage'
import useDownloadImage from '@/hooks/useDownloadImage'
import useDownloadShapeSvg from '@/hooks/useDownloadShapeSvg'
import useDownloadGroupSvg from '@/hooks/useDownloadGroupSvg'
import useConvertImageToShape from '@/hooks/useConvertImageToShape'
import useMergeShapes from '@/hooks/useMergeShapes'
import { useMainStore, useSlidesStore } from '@/store'

import { ElementOrderCommands, ElementAlignCommands } from '@/types/edit'

import ImageElement from '@/views/components/element/ImageElement/index.vue'
import TextElement from '@/views/components/element/TextElement/index.vue'
import ShapeElement from '@/views/components/element/ShapeElement/index.vue'
import LineElement from '@/views/components/element/LineElement/index.vue'
import ChartElement from '@/views/components/element/ChartElement/index.vue'
import TableElement from '@/views/components/element/TableElement/index.vue'
import LatexElement from '@/views/components/element/LatexElement/index.vue'
import VideoElement from '@/views/components/element/VideoElement/index.vue'
import AudioElement from '@/views/components/element/AudioElement/index.vue'

const props = defineProps<{
  elementInfo: PPTElement
  elementIndex: number
  isMultiSelect: boolean
  selectElement: (e: MouseEvent | TouchEvent, element: PPTElement, canMove?: boolean) => void
  openLinkDialog: () => void
}>()

const currentElementComponent = computed<unknown>(() => {
  const elementTypeMap = {
    [ElementTypes.IMAGE]: ImageElement,
    [ElementTypes.TEXT]: TextElement,
    [ElementTypes.SHAPE]: ShapeElement,
    [ElementTypes.LINE]: LineElement,
    [ElementTypes.CHART]: ChartElement,
    [ElementTypes.TABLE]: TableElement,
    [ElementTypes.LATEX]: LatexElement,
    [ElementTypes.VIDEO]: VideoElement,
    [ElementTypes.AUDIO]: AudioElement,
  }
  return elementTypeMap[props.elementInfo.type] || null
})

const { orderElement } = useOrderElement()
const { alignElementToCanvas } = useAlignElementToCanvas()
const { combineElements, uncombineElements } = useCombineElement()
const { deleteElement } = useDeleteElement()
const { lockElement, unlockElement } = useLockElement()
const { copyElement, pasteElement, cutElement } = useCopyAndPasteElement()
const { selectAllElements } = useSelectElement()
const { insertImageIntoShape } = useShapeImage()
const { downloadElementImage, downloadElementVideo } = useDownloadImage()
const { downloadShapeSvg } = useDownloadShapeSvg()
const { downloadGroupSvg } = useDownloadGroupSvg()
const { convertImageToShape } = useConvertImageToShape()
const { canMergeShapes, mergeShapes, fragmentShapes, canSmoothShapes, smoothShapes } = useMergeShapes()
const slidesStore = useSlidesStore()
const mainStore = useMainStore()
const { activeElementList } = storeToRefs(mainStore)

const contextmenus = (): ContextmenuItem[] => {
  if (props.elementInfo.lock) {
    return [{
      text: 'Mở khóa', 
      handler: () => unlockElement(props.elementInfo),
    }]
  }

  // "Lưu hình về PC": hiện khi chọn đúng 1 ảnh/shape, hoặc chọn ≥ 2 phần tử
  // mà tất cả đều là shape (group trace, chọn nhiều shape rời). Tính theo nội
  // dung danh sách đang chọn — bấm vào 1 thành viên của group thì cả group
  // được chọn nên isMultiSelect vẫn true, không dùng nó ở đây. Nhóm lẫn loại
  // khác (ảnh, chữ, bảng...) vẫn ẩn như cũ.
  const selected = activeElementList.value.length > 0 ? activeElementList.value : [props.elementInfo]
  const canDownloadToPC =
    (selected.length === 1 && (selected[0].type === ElementTypes.IMAGE || selected[0].type === ElementTypes.SHAPE)) ||
    (selected.length > 1 && selected.every(el => el.type === ElementTypes.SHAPE))
  // "Lưu clip về PC": hiện khi chọn đúng 1 clip video.
  const canDownloadClipToPC = selected.length === 1 && selected[0].type === ElementTypes.VIDEO

  return [
    {
      text: 'Cắt',
      subText: 'Ctrl + X',
      handler: cutElement,
    },
    {
      text: 'Sao chép',
      subText: 'Ctrl + C',
      handler: copyElement,
    },
    {
      text: 'Dán',
      subText: 'Ctrl + V',
      handler: pasteElement,
    },
    {
      text: 'Lưu hình về PC',
      hide: !canDownloadToPC,
      handler: () => {
        if (selected.length > 1) {
          downloadGroupSvg(selected, slidesStore.slideIndex + 1)
        } else if (props.elementInfo.type === ElementTypes.SHAPE && !(props.elementInfo as PPTShapeElement).pattern) {
          downloadShapeSvg(props.elementInfo as PPTShapeElement, slidesStore.slideIndex + 1)
        } else {
          downloadElementImage(props.elementInfo, slidesStore.slideIndex + 1)
        }
      },
    },
    {
      text: 'Lưu clip về PC',
      hide: !canDownloadClipToPC,
      handler: () => downloadElementVideo(selected[0], slidesStore.slideIndex + 1),
    },
    {
      text: 'Đổi thành shape',
      hide: props.isMultiSelect || props.elementInfo.type !== ElementTypes.IMAGE || (props.elementInfo as PPTImageElement).imageType === 'background',
      handler: () => convertImageToShape(props.elementInfo as PPTImageElement),
    },
    {
      text: 'Chèn hình từ PC',
      hide: props.elementInfo.type !== ElementTypes.SHAPE || props.isMultiSelect,
      handler: () => insertImageIntoShape(props.elementInfo.id),
    },
    { divider: true },
    {
      text: 'Căn giữa ngang',
      handler: () => alignElementToCanvas(ElementAlignCommands.HORIZONTAL),
      children: [
        { text: 'Căn giữa ngang và dọc', handler: () => alignElementToCanvas(ElementAlignCommands.CENTER), },
        { text: 'Căn giữa ngang', handler: () => alignElementToCanvas(ElementAlignCommands.HORIZONTAL) },
        { text: 'Căn trái', handler: () => alignElementToCanvas(ElementAlignCommands.LEFT) },
        { text: 'Căn phải', handler: () => alignElementToCanvas(ElementAlignCommands.RIGHT) },
      ],
    },
    {
      text: 'Căn giữa dọc',
      handler: () => alignElementToCanvas(ElementAlignCommands.VERTICAL),
      children: [
        { text: 'Căn giữa ngang và dọc', handler: () => alignElementToCanvas(ElementAlignCommands.CENTER) },
        { text: 'Căn giữa dọc', handler: () => alignElementToCanvas(ElementAlignCommands.VERTICAL) },
        { text: 'Căn trên', handler: () => alignElementToCanvas(ElementAlignCommands.TOP) },
        { text: 'Căn dưới', handler: () => alignElementToCanvas(ElementAlignCommands.BOTTOM) },
      ],
    },
    { divider: true },
    {
      text: 'Đưa lên trên cùng',
      disable: props.isMultiSelect && !props.elementInfo.groupId,
      handler: () => orderElement(props.elementInfo, ElementOrderCommands.TOP),
      children: [
        { text: 'Đưa lên trên cùng', handler: () => orderElement(props.elementInfo, ElementOrderCommands.TOP) },
        { text: 'Đưa lên một lớp', handler: () => orderElement(props.elementInfo, ElementOrderCommands.UP) },
      ],
    },
    {
      text: 'Đưa xuống dưới cùng',
      disable: props.isMultiSelect && !props.elementInfo.groupId,
      handler: () => orderElement(props.elementInfo, ElementOrderCommands.BOTTOM),
      children: [
        { text: 'Đưa xuống dưới cùng', handler: () => orderElement(props.elementInfo, ElementOrderCommands.BOTTOM) },
        { text: 'Đưa xuống một lớp', handler: () => orderElement(props.elementInfo, ElementOrderCommands.DOWN) },
      ],
    },
    { divider: true },
    {
      text: 'Đặt liên kết',
      handler: props.openLinkDialog,
    },
    {
      text: 'Hiệu ứng',
      handler: () => mainStore.requestAnimationPanel('element'),
    },
    {
      text: props.elementInfo.groupId ? 'Hủy nhóm' : 'Nhóm',
      subText: 'Ctrl + G',
      handler: props.elementInfo.groupId ? uncombineElements : combineElements,
      hide: !props.isMultiSelect,
    },
    {
      text: 'Hợp nhất hình dạng',
      handler: mergeShapes,
      hide: !canMergeShapes.value,
      children: [
        { text: 'Hợp nhất', handler: mergeShapes },
        { text: 'Chia nhỏ', handler: fragmentShapes },
      ],
    },
    {
      text: 'Làm mượt',
      handler: smoothShapes,
      hide: !canSmoothShapes.value,
    },
    {
      text: 'Chọn tất cả',
      subText: 'Ctrl + A',
      handler: selectAllElements,
    },
    {
      text: 'Khóa',
      subText: 'Ctrl + L',
      handler: lockElement,
    },
    {
      text: 'Xóa',
      subText: 'Delete',
      handler: deleteElement,
    },
  ]
}
</script>