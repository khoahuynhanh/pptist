<template>
  <div 
    class="thumbnails"
    @mousedown="() => setThumbnailsFocus(true)"
    v-click-outside="() => setThumbnailsFocus(false)"
  >
    <template v-if="isEditingMaster">
      <div class="master-tree-head">Slide Master</div>
      <div class="master-tree-body">
        <template v-for="master in masters" :key="master.id">
          <div
            class="master-row"
            :class="{ active: master.id === editingMasterId && editingLayoutId === null }"
            @click="switchToMaster(master.id)"
            v-contextmenu="() => masterContextmenus(master)"
          >
            <span class="toggle" @click.stop="toggleMasterCollapse(master.id)">{{ isMasterCollapsed(master.id) ? '▸' : '▾' }}</span>
            <input
              :id="`master-name-input-${master.id}`"
              type="text"
              :value="master.name"
              v-if="editingName && editingName.kind === 'master' && editingName.id === master.id"
              @blur="saveEditingName"
              @keydown.enter.stop="saveEditingName"
              @keydown.esc.stop="cancelEditingName"
              @click.stop
            >
            <span class="master-row-name" v-else @dblclick="startRenameMaster(master)">{{ master.name }}</span>
            <span class="master-row-badge" v-if="masterContainsDefault(master)">Mặc định</span>
          </div>
          <div
            class="layout-row"
            :class="{ active: layout.id === editingLayoutId }"
            v-show="!isMasterCollapsed(master.id)"
            v-for="layout in master.layouts"
            :key="layout.id"
            @click="switchToLayout(master.id, layout.id)"
            v-contextmenu="() => layoutContextmenus(master, layout)"
          >
            <input
              :id="`layout-name-input-${layout.id}`"
              type="text"
              :value="layout.name"
              v-if="editingName && editingName.kind === 'layout' && editingName.id === layout.id"
              @blur="saveEditingName"
              @keydown.enter.stop="saveEditingName"
              @keydown.esc.stop="cancelEditingName"
              @click.stop
            >
            <span class="layout-row-name" v-else @dblclick="startRenameLayout(master, layout)">{{ layout.name }}</span>
            <span class="master-row-badge" v-if="layout.id === defaultLayoutId">Mặc định</span>
          </div>
        </template>
      </div>
      <div class="master-tree-add">
        <div class="master-tree-add-btn" @click="createMaster"><i-icon-park-outline:plus class="icon" /> Master mới</div>
        <div class="master-tree-add-btn" @click="createLayout"><i-icon-park-outline:plus class="icon" /> Layout mới</div>
      </div>
      <div class="master-library">
        <div class="master-library-head">Thư viện chung <span class="master-library-count" v-if="libraryMasters.length">({{ libraryMasters.length }})</span></div>
        <div class="master-library-body">
          <div class="master-library-empty" v-if="!libraryMasters.length">Chưa có master nào — master bạn tạo hoặc nhập vào sẽ tự lưu vào đây để dùng cho mọi bài.</div>
          <div class="master-library-row" v-for="item in libraryMasters" :key="item.id">
            <div class="master-library-info">
              <div class="master-library-name">{{ item.name }}</div>
              <div class="master-library-meta">{{ item.layouts.length }} bố cục · {{ formatLibraryDate(item.updatedAt) }}</div>
              <div class="master-library-src" v-if="item.sourceDeck">Từ bài: {{ item.sourceDeck }}</div>
            </div>
            <div class="master-library-actions">
              <div class="master-library-btn" @click="applyLibraryItem(item)">Dùng cho bài này</div>
              <div class="master-library-btn danger" @click="removeLibraryItem(item)">Xóa khỏi thư viện</div>
            </div>
          </div>
        </div>
      </div>
    </template>
    <template v-else>
    <div class="add-slide">
      <div class="btn" @click="createSlide()"><i-icon-park-outline:plus class="icon" />Thêm slide</div>
      <Popover trigger="click" placement="bottom-start" v-model:value="presetLayoutPopoverVisible" center>
        <template #content>
          <Templates 
            @select="slide => { createSlideByTemplate(slide); presetLayoutPopoverVisible = false }"
            @selectAll="({ slides, theme }) => { insertAllTemplates({ slides, theme }); presetLayoutPopoverVisible = false }"
          />
        </template>
        <div class="select-btn"><i-icon-park-outline:down /></div>
      </Popover>
    </div>

    <Draggable 
      class="thumbnail-list"
      ref="thumbnailsRef"
      :modelValue="slides"
      :animation="200"
      :scroll="true"
      :scrollSensitivity="50"
      :disabled="!!editingSectionId"
      :selectedKeys="selectedSlidesIndex.map(index => slides[index].id)"
      handle=".thumbnail-item"
      multiDrag
      @start="handleDragStart"
      @end="handleDragEnd"
      itemKey="id"
      v-contextmenu="contextmenusThumbnails"
    >
      <template #item="{ element, index }">
        <div class="thumbnail-container">
          <div class="section-title"
            :data-section-id="element?.sectionTag?.id || ''"
            v-if="element.sectionTag || (hasSection && index === 0)" 
            v-contextmenu="contextmenusSection"
            @dblclick="() => editSection(element?.sectionTag?.id || '')"
          >
            <input 
              :id="`section-title-input-${element?.sectionTag?.id || 'default'}`" 
              type="text"
              :value="element?.sectionTag?.title || ''"
              placeholder="Nhập tên mục"
              @blur="$event => saveSection($event)"
              @keydown.enter.stop="$event => saveSection($event)"
              v-if="editingSectionId === element?.sectionTag?.id || (index === 0 && editingSectionId === 'default')"
            >
            <span class="text" v-else>
              <div class="text-content">{{ element?.sectionTag ? (element?.sectionTag?.title || 'Mục không có tiêu đề') : 'Mục mặc định' }}</div>
            </span>
          </div>
          <div
            class="thumbnail-item"
            :class="{
              'active': slideIndex === index,
              'selected': selectedSlidesIndex.includes(index),
            }"
            @mousedown="$event => handleClickSlideThumbnail($event, index)"
            @click="$event => handleThumbnailClick($event, index)"
            @dblclick="enterScreening()"
            v-contextmenu="contextmenusThumbnailItem"
          >
            <div class="label" :class="{ 'offset-left': index >= 99 }">{{ fillDigit(index + 1, 2) }}</div>
            <ThumbnailSlide class="thumbnail" :slide="element" :size="thumbnailSize" :visible="index < slidesLoadLimit" :slideIndex="index" showMaster />
  
            <div class="note-flag" v-if="element.notes && element.notes.length" @click="openNotesPanel()">{{ element.notes.length }}</div>
          </div>
        </div>
      </template>
    </Draggable>

    <div class="page-number">Slide {{slideIndex + 1}} / {{slides.length}}</div>
    </template>
    <!-- Tay kéo đổi rộng panel: thumbnail to theo (xem thumbnailSize). -->
    <div class="panel-resize-handle" v-tooltip="'Kéo để đổi rộng panel slide'" @mousedown="startResizePanel"></div>
  </div>
</template>

<script lang="ts" setup>
import { computed, nextTick, ref, watch, useTemplateRef } from 'vue'
import { storeToRefs } from 'pinia'
import { useMainStore, useSlidesStore, useKeyboardStore } from '@/store'
import type { Master, Slide, SlideTheme } from '@/types/slides'
import type { DraggableEvent } from '@/types/draggable'
import { fillDigit } from '@/utils/common'
import { isElementInViewport } from '@/utils/element'
import { libraryMasters, removeLibraryMaster, type LibraryMaster } from '@/utils/globalMasters'
import type { ContextmenuItem } from '@/components/Contextmenu/types'
import message from '@/utils/message'
import useSlideHandler from '@/hooks/useSlideHandler'
import useHistorySnapshot from '@/hooks/useHistorySnapshot'
import useSectionHandler from '@/hooks/useSectionHandler'
import useScreening from '@/hooks/useScreening'
import useLoadSlides from '@/hooks/useLoadSlides'
import useAddSlidesOrElements from '@/hooks/useAddSlidesOrElements'

import ThumbnailSlide from '@/views/components/ThumbnailSlide/index.vue'
import Templates from './Templates.vue'
import Popover from '@/components/Popover.vue'
import Draggable from '@/components/Draggable.vue'

const props = withDefaults(defineProps<{
  // Rộng panel slide trái (px), do Editor/index.vue giữ, kéo tay đổi được.
  panelWidth?: number
}>(), {
  panelWidth: 160,
})

const emit = defineEmits<{
  (event: 'update:panelWidth', payload: number): void
}>()

const mainStore = useMainStore()
const slidesStore = useSlidesStore()
const keyboardStore = useKeyboardStore()
const { selectedSlidesIndex: _selectedSlidesIndex, thumbnailsFocus, isEditingMaster } = storeToRefs(mainStore)
const { slides, slideIndex, currentSlide, masters, defaultLayoutId, defaultLayout, editingMasterId, editingLayoutId } = storeToRefs(slidesStore)
const { ctrlKeyState, shiftKeyState } = storeToRefs(keyboardStore)

const { slidesLoadLimit } = useLoadSlides()

// Thumbnail to theo rộng panel (trừ số thứ tự + lề), kẹp 120–260px.
const thumbnailSize = computed(() => Math.min(Math.max(props.panelWidth - 40, 120), 260))

// Kéo mép phải panel để đổi rộng (140–320px); Editor giữ giá trị.
const startResizePanel = (e: MouseEvent) => {
  e.preventDefault()
  const startX = e.pageX
  const startWidth = props.panelWidth
  const onMove = (ev: MouseEvent) => {
    const next = startWidth + (ev.pageX - startX)
    emit('update:panelWidth', Math.min(Math.max(next, 140), 320))
  }
  const onUp = () => {
    document.removeEventListener('mousemove', onMove)
    document.removeEventListener('mouseup', onUp)
  }
  document.addEventListener('mousemove', onMove)
  document.addEventListener('mouseup', onUp)
}

const selectedSlidesIndex = computed(() => [...new Set([..._selectedSlidesIndex.value, slideIndex.value])]
  .filter(index => index >= 0 && index < slides.value.length).sort((a, b) => a - b))

const presetLayoutPopoverVisible = ref(false)

const hasSection = computed(() => {
  return slides.value.some(item => item.sectionTag)
})

const { addSlidesFromData } = useAddSlidesOrElements()
const { addHistorySnapshot } = useHistorySnapshot()

// Một layout con trong cây master (kiểu suy ra từ Master để khỏi phụ thuộc tên interface Layout)
type LayoutItem = Master['layouts'][number]

const {
  copySlide,
  pasteSlide,
  createSlide,
  createSlideByTemplate,
  copyAndPasteSlide,
  deleteSlide,
  cutSlide,
  selectAllSlide,
  sortSlides,
  isEmptySlide,
} = useSlideHandler()

const {
  createSection,
  removeSection,
  removeAllSection,
  removeSectionSlides,
  updateSectionTitle,
} = useSectionHandler()

// 页面被切换时
const thumbnailsRef = useTemplateRef<InstanceType<typeof Draggable>>('thumbnailsRef')
const dragging = ref(false)
let pendingClickIndex: number | null = null
let pendingDeselect = false

// 按下后发生撤销、切页或选择变化，本次点击不能继续使用旧的选择上下文。
watch([slides, slideIndex, _selectedSlidesIndex], () => {
  pendingClickIndex = null
  pendingDeselect = false
}, { flush: 'sync' })

watch(slides, () => mainStore.updateSelectedSlidesIndex([]), { flush: 'sync' })
watch(() => slideIndex.value, () => {

  // 清除多选状态的幻灯片
  if (selectedSlidesIndex.value.length) {
    mainStore.updateSelectedSlidesIndex([])
  }

  // 检查当前页缩略图是否在可视范围，不在的话需要滚动到对应的位置
  nextTick(() => {
    const activeThumbnailRef: HTMLElement = thumbnailsRef.value?.$el?.querySelector('.thumbnail-item.active')
    if (thumbnailsRef.value && activeThumbnailRef && !isElementInViewport(activeThumbnailRef, thumbnailsRef.value.$el)) {
      setTimeout(() => {
        activeThumbnailRef.scrollIntoView({ behavior: 'smooth' })
      }, 100)
    }
  })
}, { immediate: true, flush: 'sync' })

// 切换页面
const changeSlideIndex = (index: number) => {
  if (!slides.value[index]) return
  mainStore.setActiveElementIdList([])

  if (slideIndex.value === index) return
  slidesStore.updateSlideIndex(index)
}

// 点击缩略图
const handleClickSlideThumbnail = (e: MouseEvent, index: number) => {
  if (editingSectionId.value) return
  dragging.value = false
  pendingClickIndex = null
  pendingDeselect = false

  const isMultiSelected = selectedSlidesIndex.value.length > 1

  if (isMultiSelected && selectedSlidesIndex.value.includes(index) && e.button !== 0) return

  // 按住Ctrl键，点选幻灯片，再次点击已选中的页面则取消选中
  // 如果被取消选中的页面刚好是当前激活页面，则需要从其他被选中的页面中选择第一个作为当前激活页面
  if (ctrlKeyState.value) {
    if (selectedSlidesIndex.value.includes(index)) {
      // Ctrl 取消选择只在确认是点击后执行，拖拽起点始终留在移动集合中。
      if (slideIndex.value === index && !isMultiSelected) return
      pendingClickIndex = index
      pendingDeselect = true
    }
    else {
      const newSelectedSlidesIndex = [...selectedSlidesIndex.value, index]
      mainStore.updateSelectedSlidesIndex(newSelectedSlidesIndex)
    }
  }
  // 按住Shift键，选择范围内的全部幻灯片
  else if (shiftKeyState.value) {
    if (slideIndex.value === index && !isMultiSelected) return

    let minIndex = Math.min(...selectedSlidesIndex.value)
    let maxIndex = index

    if (index < minIndex) {
      maxIndex = Math.max(...selectedSlidesIndex.value)
      minIndex = index
    }

    const newSelectedSlidesIndex = []
    for (let i = minIndex; i <= maxIndex; i++) newSelectedSlidesIndex.push(i)
    mainStore.updateSelectedSlidesIndex(newSelectedSlidesIndex)
  }
  // 正常切换页面
  else {
    // 已选项按下时保留多选用于拖拽，只有最终产生点击才收起多选。
    if (isMultiSelected && selectedSlidesIndex.value.includes(index)) {
      pendingClickIndex = index
      return
    }
    mainStore.updateSelectedSlidesIndex([])
    changeSlideIndex(index)
  }
}

const handleThumbnailClick = (event: MouseEvent, index: number) => {
  if (dragging.value || event.button !== 0 || pendingClickIndex !== index) return
  pendingClickIndex = null
  if (pendingDeselect) {
    pendingDeselect = false
    const indices = selectedSlidesIndex.value.filter(item => item !== index)
    if (!selectedSlidesIndex.value.includes(index) || !indices.length) return
    if (slideIndex.value === index) changeSlideIndex(indices[0])
    mainStore.updateSelectedSlidesIndex(indices)
    return
  }
  mainStore.updateSelectedSlidesIndex([])
  changeSlideIndex(index)
}

const handleDragStart = () => {
  dragging.value = true
  pendingClickIndex = null
  pendingDeselect = false
}

// 设置缩略图工具栏聚焦状态（只有聚焦状态下，该部分的快捷键才能生效）
const setThumbnailsFocus = (focus: boolean) => {
  if (dragging.value) return
  if (thumbnailsFocus.value === focus) return
  mainStore.setThumbnailsFocus(focus)

  if (!focus) {
    pendingClickIndex = null
    pendingDeselect = false
    mainStore.updateSelectedSlidesIndex([])
  }
}

// 拖拽调整顺序后进行数据的同步
const handleDragEnd = ({ newIndex, oldIndex, oldIndices, newIndices, keys, cancelled }: DraggableEvent) => {
  if (!cancelled) {
    sortSlides(newIndex, oldIndex, oldIndices, newIndices)
    const selectedIds = new Set(keys)
    const indices = slides.value.flatMap((slide, index) => selectedIds.has(slide.id) ? [index] : [])
    mainStore.updateSelectedSlidesIndex(indices.length > 1 ? indices : [])
  }
  // 原生拖拽后的 click 不应收起刚恢复的多选。
  setTimeout(() => dragging.value = false, 0)
}

// 打开批注面板
const openNotesPanel = () => {
  mainStore.setNotesPanelState(true)
}

const editingSectionId = ref('')

const editSection = (id: string) => {
  mainStore.setDisableHotkeysState(true)
  editingSectionId.value = id || 'default'

  nextTick(() => {
    const inputRef = document.querySelector(`#section-title-input-${id || 'default'}`) as HTMLInputElement
    inputRef.focus()
  })
}

const saveSection = (e: FocusEvent | KeyboardEvent) => {
  const title = (e.target as HTMLInputElement).value
  updateSectionTitle(editingSectionId.value, title)

  editingSectionId.value = ''
  mainStore.setDisableHotkeysState(false)
}

const insertAllTemplates = ({ slides, theme }: { slides: Slide[], theme: Partial<SlideTheme> }) => {
  if (isEmptySlide.value) slidesStore.setSlides(slides, theme)
  else addSlidesFromData(slides)
}

// ---- Cây Slide Master kiểu cha-con (cột trái khi ở chế độ sửa Master) ----

// Trạng thái thu/mở của từng master cha (state cục bộ, mặc định mở hết)
const collapsedMasterIds = ref<Set<string>>(new Set())
const isMasterCollapsed = (masterId: string) => collapsedMasterIds.value.has(masterId)
const toggleMasterCollapse = (masterId: string) => {
  const next = new Set(collapsedMasterIds.value)
  if (next.has(masterId)) next.delete(masterId)
  else next.add(masterId)
  collapsedMasterIds.value = next
}

// Master cha có chứa layout mặc định không (để gắn huy hiệu "Mặc định")
const masterContainsDefault = (master: Master) =>
  (master.layouts || []).some(layout => layout.id === defaultLayoutId.value)

// Bấm master cha → sửa phần tử cha; bấm layout con → sửa phần tử con
const switchToMaster = (masterId: string) => {
  if (masterId === editingMasterId.value && editingLayoutId.value === null) return
  mainStore.setActiveElementIdList([])
  slidesStore.setEditingMaster(masterId)
}
const switchToLayout = (masterId: string, layoutId: string) => {
  if (layoutId === editingLayoutId.value) return
  mainStore.setActiveElementIdList([])
  slidesStore.setEditingLayout(masterId, layoutId)
}

// Tạo master mới (kèm 1 layout trống) rồi chuyển sang sửa nó ngay
const createMaster = () => {
  const id = slidesStore.addMaster()
  mainStore.setActiveElementIdList([])
  slidesStore.setEditingMaster(id)
  addHistorySnapshot()
}

// Master đích cho layout mới: đang sửa layout con → master cha của nó;
// đang sửa cha → master đó; chưa chọn gì → master đầu tiên
const targetMasterForNewLayout = (): Master | undefined => {
  if (editingLayoutId.value) {
    const owner = masters.value.find(master => (master.layouts || []).some(layout => layout.id === editingLayoutId.value))
    if (owner) return owner
  }
  if (editingMasterId.value) {
    const current = masters.value.find(master => master.id === editingMasterId.value)
    if (current) return current
  }
  return masters.value[0]
}

const createLayout = () => {
  const target = targetMasterForNewLayout()
  if (!target) return
  const layoutId = slidesStore.addLayout(target.id)
  mainStore.setActiveElementIdList([])
  slidesStore.setEditingLayout(target.id, layoutId)
  addHistorySnapshot()
}

const duplicateMasterItem = (master: Master) => {
  const beforeIds = new Set(masters.value.map(item => item.id))
  slidesStore.duplicateMaster(master.id)
  const created = masters.value.find(item => !beforeIds.has(item.id))
  if (created) switchToMaster(created.id)
  addHistorySnapshot()
}

const duplicateLayoutItem = (master: Master, layout: LayoutItem) => {
  const beforeIds = new Set((master.layouts || []).map(item => item.id))
  slidesStore.duplicateLayout(master.id, layout.id)
  const updated = masters.value.find(item => item.id === master.id)
  const created = updated?.layouts.find(item => !beforeIds.has(item.id))
  if (created) switchToLayout(master.id, created.id)
  addHistorySnapshot()
}

const deleteMasterItem = (master: Master) => {
  // deleteMaster trả về false khi từ chối xóa master cuối cùng
  const result: unknown = slidesStore.deleteMaster(master.id)
  if (result === false) {
    message.error('Không thể xóa master cuối cùng')
    return
  }
  // Xóa luôn các layout con theo master (store lo); nếu master đang sửa bị xóa
  // thì store chuyển sang master còn lại, phòng hờ thì về layout mặc định
  if (!masters.value.some(item => item.id === editingMasterId.value)) {
    mainStore.setActiveElementIdList([])
    const def = defaultLayout.value
    if (def) slidesStore.setEditingLayout(def.master.id, def.layout.id)
    else if (masters.value[0]) slidesStore.setEditingMaster(masters.value[0].id)
  }
  addHistorySnapshot()
}

const deleteLayoutItem = (master: Master, layout: LayoutItem) => {
  // deleteLayout trả về false khi từ chối xóa layout cuối cùng của master
  const result: unknown = slidesStore.deleteLayout(master.id, layout.id)
  if (result === false) {
    message.error('Không thể xóa layout cuối cùng của master')
    return
  }
  // Layout đang sửa bị xóa thì quay về sửa master cha của nó
  if (editingLayoutId.value === layout.id) {
    mainStore.setActiveElementIdList([])
    slidesStore.setEditingMaster(master.id)
  }
  addHistorySnapshot()
}

// ---- Thư viện Slide Master chung (dùng cho mọi bài, bền qua F5) ----

const formatLibraryDate = (timestamp: number): string => {
  try {
    return new Date(timestamp).toLocaleDateString('vi-VN')
  }
  catch {
    return ''
  }
}

// Thêm 1 master trong thư viện vào bài đang mở (sao chép sâu, id mới),
// chuyển sang sửa bản sao ngay. Bản sao thuộc về bài này, không dính
// với bản trong thư viện.
const applyLibraryItem = (item: LibraryMaster) => {
  const newId = slidesStore.applyLibraryMaster(item)
  if (!newId) return
  mainStore.setActiveElementIdList([])
  slidesStore.setEditingMaster(newId)
  addHistorySnapshot()
}

// Xóa 1 mục khỏi thư viện chung (chỉ xóa thư viện, bài đã sao chép giữ nguyên).
const removeLibraryItem = async (item: LibraryMaster) => {
  await removeLibraryMaster(item.id)
}

// Đổi tên master/layout: bấm đúp vào tên để nhập trực tiếp (giống pattern đổi tên mục ở cột thumbnail)
type EditingNameTarget = { kind: 'master' | 'layout', id: string, masterId: string }
const editingName = ref<EditingNameTarget | null>(null)

const startRenameMaster = (master: Master) => {
  mainStore.setDisableHotkeysState(true)
  editingName.value = { kind: 'master', id: master.id, masterId: master.id }

  nextTick(() => {
    const inputRef = document.querySelector(`#master-name-input-${master.id}`) as HTMLInputElement
    inputRef?.focus()
    inputRef?.select()
  })
}

const startRenameLayout = (master: Master, layout: LayoutItem) => {
  mainStore.setDisableHotkeysState(true)
  editingName.value = { kind: 'layout', id: layout.id, masterId: master.id }

  nextTick(() => {
    const inputRef = document.querySelector(`#layout-name-input-${layout.id}`) as HTMLInputElement
    inputRef?.focus()
    inputRef?.select()
  })
}

const saveEditingName = (e: FocusEvent | KeyboardEvent) => {
  const target = editingName.value
  if (!target) return
  const name = (e.target as HTMLInputElement).value.trim()
  if (name) {
    if (target.kind === 'master') {
      const master = masters.value.find(item => item.id === target.id)
      if (master && name !== master.name) {
        slidesStore.renameMaster(master.id, name)
        addHistorySnapshot()
      }
    }
    else {
      const master = masters.value.find(item => item.id === target.masterId)
      const layout = master?.layouts.find(item => item.id === target.id)
      if (master && layout && name !== layout.name) {
        slidesStore.renameLayout(master.id, layout.id, name)
        addHistorySnapshot()
      }
    }
  }
  editingName.value = null
  mainStore.setDisableHotkeysState(false)
}

const cancelEditingName = () => {
  editingName.value = null
  mainStore.setDisableHotkeysState(false)
}

// Menu chuột phải trên 1 master cha (dùng đúng directive v-contextmenu như menu thumbnail slide)
const masterContextmenus = (master: Master): ContextmenuItem[] => {
  const isDefault = masterContainsDefault(master)
  const firstLayout = (master.layouts || [])[0]
  return [
    {
      text: 'Đặt làm mặc định',
      subText: isDefault ? '√' : '',
      disable: isDefault || !firstLayout,
      handler: () => {
        if (!firstLayout) return
        // Đặt layout đầu tiên của master này làm mặc định
        slidesStore.setDefaultLayout(firstLayout.id)
        addHistorySnapshot()
      },
    },
    {
      text: 'Nhân bản',
      handler: () => duplicateMasterItem(master),
    },
    {
      text: 'Đổi tên',
      handler: () => startRenameMaster(master),
    },
    { divider: true },
    {
      text: 'Xóa',
      handler: () => deleteMasterItem(master),
    },
  ]
}

// Menu chuột phải trên 1 layout con
const layoutContextmenus = (master: Master, layout: LayoutItem): ContextmenuItem[] => {
  const isDefault = layout.id === defaultLayoutId.value
  return [
    {
      text: 'Đặt làm mặc định',
      subText: isDefault ? '√' : '',
      disable: isDefault,
      handler: () => {
        slidesStore.setDefaultLayout(layout.id)
        addHistorySnapshot()
      },
    },
    {
      text: 'Nhân bản',
      handler: () => duplicateLayoutItem(master, layout),
    },
    {
      text: 'Đổi tên',
      handler: () => startRenameLayout(master, layout),
    },
    { divider: true },
    {
      text: 'Xóa',
      handler: () => deleteLayoutItem(master, layout),
    },
  ]
}

const contextmenusSection = (el: HTMLElement): ContextmenuItem[] => {
  const sectionId = el.dataset.sectionId!

  return [
    {
      text: 'Xóa mục',
      handler: () => removeSection(sectionId),
    },
    {
      text: 'Xóa mục và các slide',
      handler: () => {
        mainStore.setActiveElementIdList([])
        removeSectionSlides(sectionId)
      },
    },
    {
      text: 'Xóa tất cả các mục',
      handler: removeAllSection,
    },
    {
      text: 'Đổi tên mục',
      handler: () => editSection(sectionId),
    },
  ]
}

const { enterScreening, enterScreeningFromStart } = useScreening()

const contextmenusThumbnails = (): ContextmenuItem[] => {
  return [
    {
      text: 'Dán',
      subText: 'Ctrl + V',
      handler: pasteSlide,
    },
    {
      text: 'Chọn tất cả',
      subText: 'Ctrl + A',
      handler: selectAllSlide,
    },
    {
      text: 'Trang mới',
      subText: 'Enter',
      handler: createSlide,
    },
    {
      text: 'Trình chiếu',
      subText: 'F5',
      handler: enterScreeningFromStart,
    },
  ]
}

const contextmenusThumbnailItem = (): ContextmenuItem[] => {
  // Layout đang áp cho slide hiện tại (để đánh dấu tick); khi chọn nhiều slide
  // thì tick theo slide đang đứng, còn lệnh áp sẽ áp cho tất cả slide đang chọn.
  // Slide chưa có layout nào thì không tick gì.
  const currentLayoutId = currentSlide.value?.layoutId || ''
  const applyLayoutChildren: ContextmenuItem[] = masters.value.length
    ? masters.value.map(master => ({
        text: master.name,
        children: (master.layouts || []).length
          ? master.layouts.map(layout => ({
              text: `${layout.id === currentLayoutId ? '✓ ' : ''}${layout.name}${layout.id === defaultLayoutId.value ? ' (Mặc định)' : ''}`,
              handler: () => applyLayoutToSelectedSlides(layout.id),
            }))
          : [{ text: 'Chưa có layout nào', disable: true }],
      }))
    : [{ text: 'Chưa có layout nào', disable: true }]

  return [
    {
      text: 'Cắt',
      subText: 'Ctrl + X',
      handler: cutSlide,
    },
    {
      text: 'Sao chép',
      subText: 'Ctrl + C',
      handler: copySlide,
    },
    {
      text: 'Dán',
      subText: 'Ctrl + V',
      handler: pasteSlide,
    },
    {
      text: 'Chọn tất cả',
      subText: 'Ctrl + A',
      handler: selectAllSlide,
    },
    { divider: true },
    {
      text: 'Trang mới',
      subText: 'Enter',
      handler: createSlide,
    },
    {
      text: 'Sao chép trang',
      subText: 'Ctrl + D',
      handler: copyAndPasteSlide,
    },
    {
      text: 'Xóa trang',
      subText: 'Delete',
      handler: () => deleteSlide(),
    },
    {
      text: 'Áp dụng Layout',
      children: applyLayoutChildren,
    },
    {
      text: 'Thêm mục',
      handler: createSection,
      disable: !!currentSlide.value.sectionTag,
    },
    { divider: true },
    {
      text: 'Chiếu từ đây',
      subText: 'Shift + F5',
      handler: enterScreening,
    },
  ]
}

// Áp layout cho slide vừa chuột phải; nếu nhiều slide đang được chọn thì áp cho
// tất cả slide đang chọn. Không tự áp cho cả deck.
const applyLayoutToSelectedSlides = (layoutId: string) => {
  const indices = selectedSlidesIndex.value.length > 1 ? selectedSlidesIndex.value : [slideIndex.value]
  const slideIds = indices
    .map(index => slides.value[index]?.id)
    .filter((id): id is string => !!id)
  if (!slideIds.length) return
  slidesStore.applyLayoutToSlides(slideIds, layoutId)
  addHistorySnapshot()
}
</script>

<style lang="scss" scoped>
.thumbnails {
  position: relative;
  border-right: solid 1px $borderColor;
  background-color: #fff;
  display: flex;
  flex-direction: column;
  user-select: none;
}
// Tay kéo đổi rộng panel ở mép phải.
.panel-resize-handle {
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  width: 6px;
  cursor: ew-resize;
  z-index: 5;

  &:hover {
    background-color: rgba($themeColor, .3);
  }
}
.add-slide {
  height: 40px;
  font-size: 12px;
  display: flex;
  flex-shrink: 0;
  border-bottom: 1px solid $borderColor;
  cursor: pointer;

  .btn {
    flex: 1;
    display: flex;
    justify-content: center;
    align-items: center;

    &:hover {
      background-color: $lightGray;
    }
  }
  .select-btn {
    width: 30px;
    height: 100%;
    display: flex;
    justify-content: center;
    align-items: center;
    border-left: 1px solid $borderColor;

    &:hover {
      background-color: $lightGray;
    }
  }

  .icon {
    margin-right: 3px;
    font-size: 12px;
  }
}
.thumbnail-list {
  padding: 5px 0;
  flex: 1;
  overflow: auto;
}
.thumbnail-item {
  display: flex;
  justify-content: center;
  align-items: center;
  padding: 5px 0;
  position: relative;
  // Bỏ qua layout/paint cho thumbnail ngoài viewport (bài nhiều slide):
  // thumbnail là bản sao DOM đầy đủ với ảnh full-res nên render lại cả
  // cột mỗi lần slides đổi khá tốn.
  content-visibility: auto;
  contain-intrinsic-size: 120px 78px;

  .thumbnail {
    border-radius: $borderRadius;
    outline: 2px solid rgba($color: $themeColor, $alpha: .15);
    transition: transform .15s ease, box-shadow .15s ease;
  }

  &:hover .thumbnail {
    transform: translateY(-1px);
    box-shadow: 0 4px 12px rgba(15, 23, 42, .12);
  }

  &.active {
    .label {
      color: $themeColor;
    }
    .thumbnail {
      outline-color: $themeColor;
    }
  }
  &.selected {
    .thumbnail {
      outline-color: $themeColor;
    }
    .note-flag {
      background-color: $themeColor;

      &::after {
        border-top-color: $themeColor;
      }
    }
  }

  .note-flag {
    width: 16px;
    height: 12px;
    border-radius: 1px;
    position: absolute;
    left: 8px;
    top: 13px;
    font-size: 8px;
    background-color: rgba($color: $themeColor, $alpha: .75);
    color: #fff;
    text-align: center;
    line-height: 12px;
    cursor: pointer;

    &::after {
      content: '';
      width: 0;
      height: 0;
      position: absolute;
      top: 10px;
      left: 4px;
      border: 4px solid transparent;
      border-top-color: rgba($color: $themeColor, $alpha: .75);
    }
  }
}
.label {
  font-size: 13px;
  font-weight: 600;
  color: $textColorSecondary;
  width: 20px;
  cursor: grab;

  &.offset-left {
    position: relative;
    left: -4px;
  }

  &:active {
    cursor: grabbing;
  }
}
.page-number {
  height: 40px;
  font-size: 12px;
  border-top: 1px solid $borderColor;
  line-height: 40px;
  text-align: center;
  color: #666;
}
.section-title {
  height: 26px;
  font-size: 12px;
  padding: 6px 8px 2px 18px;
  color: #555;

  &.contextmenu-active {
    color: $themeColor;

    .text::before {
      border-bottom-color: $themeColor;
      border-right-color: $themeColor;
    }
  }

  .text {
    display: flex;
    align-items: center;
    position: relative;

    &::before {
      content: '';
      width: 0;
      height: 0;
      border-top: 3px solid transparent;
      border-left: 3px solid transparent;
      border-bottom: 3px solid #555;
      border-right: 3px solid #555;
      margin-right: 5px;
    }

    .text-content {
      display: inline-block;
      @include ellipsis-oneline();
    }
  }

  input {
    width: 100%;
    border: 0;
    outline: 0;
    padding: 0;
    font-size: 12px;
  }
}
.master-tree-head {
  height: 40px;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  padding: 0 12px;
  font-size: 13px;
  font-weight: 700;
  border-bottom: 1px solid $borderColor;
}
.master-tree-body {
  flex: 1;
  overflow: auto;
  padding: 6px 8px;
}
.master-row,
.layout-row {
  display: flex;
  align-items: center;
  gap: 6px;
  min-height: 34px;
  padding: 6px 8px;
  font-size: 13px;
  border-radius: $borderRadius;
  cursor: pointer;

  &:hover {
    background-color: $lightGray;
  }
  &.active {
    background-color: rgba($color: $themeColor, $alpha: .1);
    color: $themeColor;
    font-weight: 700;
  }
  input {
    flex: 1;
    min-width: 0;
    border: 0;
    outline: 0;
    padding: 0;
    font-size: 13px;
    background: transparent;
  }
}
.master-row {
  .toggle {
    flex-shrink: 0;
    width: 14px;
    text-align: center;
    color: $textColorSecondary;
    cursor: pointer;
  }
  .master-row-name {
    flex: 1;
    @include ellipsis-oneline();
  }
}
.layout-row {
  margin-left: 20px;
  min-height: 30px;
  font-size: 12px;

  .layout-row-name {
    flex: 1;
    @include ellipsis-oneline();
  }
}
.master-row-badge {
  flex-shrink: 0;
  font-size: 11px;
  font-weight: 400;
  padding: 1px 6px;
  border-radius: 10px;
  background-color: $themeColor;
  color: #fff;
}
.master-tree-add {
  flex-shrink: 0;
  display: flex;
  border-top: 1px solid $borderColor;
}
.master-tree-add-btn {
  flex: 1;
  height: 40px;
  display: flex;
  justify-content: center;
  align-items: center;
  font-size: 12px;
  cursor: pointer;

  &:hover {
    background-color: $lightGray;
  }
  & + & {
    border-left: 1px solid $borderColor;
  }
  .icon {
    margin-right: 3px;
    font-size: 12px;
  }
}
.master-library {
  flex-shrink: 0;
  border-top: 1px solid $borderColor;
  max-height: 45%;
  display: flex;
  flex-direction: column;
}
.master-library-head {
  height: 36px;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  padding: 0 12px;
  font-size: 13px;
  font-weight: 700;
}
.master-library-count {
  margin-left: 4px;
  font-weight: 400;
  color: $textColorSecondary;
}
.master-library-body {
  overflow: auto;
  padding: 0 8px 8px;
}
.master-library-empty {
  padding: 6px 4px;
  font-size: 12px;
  color: $textColorSecondary;
  line-height: 1.5;
}
.master-library-row {
  padding: 8px;
  border-radius: $borderRadius;

  &:hover {
    background-color: $lightGray;
  }
}
.master-library-info {
  min-width: 0;
}
.master-library-name {
  font-size: 13px;
  font-weight: 700;
  @include ellipsis-oneline();
}
.master-library-meta,
.master-library-src {
  font-size: 11px;
  color: $textColorSecondary;
  @include ellipsis-oneline();
}
.master-library-actions {
  display: flex;
  gap: 6px;
  margin-top: 6px;
}
.master-library-btn {
  flex: 1;
  height: 28px;
  display: flex;
  justify-content: center;
  align-items: center;
  font-size: 12px;
  border: 1px solid $borderColor;
  border-radius: $borderRadius;
  background-color: #fff;
  cursor: pointer;

  &:hover {
    border-color: $themeColor;
    color: $themeColor;
  }
  &.danger:hover {
    border-color: #e02424;
    color: #e02424;
  }
}
</style>