import { computed } from 'vue'
import { storeToRefs } from 'pinia'
import { useMainStore, useSlidesStore } from '@/store'
import type { PPTElement } from '@/types/slides'
import useHistorySnapshot from '@/hooks/useHistorySnapshot'

export default () => {
  const mainStore = useMainStore()
  const slidesStore = useSlidesStore()
  const { activeElementIdList, activeGroupElementId } = storeToRefs(mainStore)
  const { currentSlide, masterElements } = storeToRefs(slidesStore)
  const { isEditingMaster } = storeToRefs(mainStore)

  // Nguồn phần tử đang sửa: phần tử master khi ở chế độ master, phần tử của
  // slide hiện tại khi ở chế độ thường. Ghi lại qua updateSlide (đã rẽ nhánh
  // sang master khi isEditingMaster).
  const editingElements = computed(() => isEditingMaster.value ? masterElements.value : currentSlide.value.elements)

  const { addHistorySnapshot } = useHistorySnapshot()

  // 删除全部选中元素
  // 组合元素成员中，存在被选中可独立操作的元素时，优先删除该元素。否则默认删除所有被选中的元素
  const deleteElement = () => {
    if (!activeElementIdList.value.length) return

    let newElementList: PPTElement[] = []
    if (activeGroupElementId.value) {
      newElementList = editingElements.value.filter(el => el.id !== activeGroupElementId.value)
    }
    else {
      newElementList = editingElements.value.filter(el => !activeElementIdList.value.includes(el.id))
    }

    mainStore.setActiveElementIdList([])
    slidesStore.updateSlide({ elements: newElementList })
    addHistorySnapshot()
  }

  // 删除内面内全部元素(无论是否选中)
  const deleteAllElements = () => {
    if (!editingElements.value.length) return
    mainStore.setActiveElementIdList([])
    slidesStore.updateSlide({ elements: [] })
    addHistorySnapshot()
  }

  return {
    deleteElement,
    deleteAllElements,
  }
}