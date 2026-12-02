import { computed } from 'vue'
import { storeToRefs } from 'pinia'
import { useMainStore, useSlidesStore } from '@/store'

export default () => {
  const mainStore = useMainStore()
  const slidesStore = useSlidesStore()
  const { currentSlide, masterElements } = storeToRefs(slidesStore)
  const { isEditingMaster } = storeToRefs(mainStore)
  const { hiddenElementIdList, handleElementId } = storeToRefs(mainStore)

  // Danh sách phần tử đang sửa: phần tử master khi ở chế độ master, phần tử của
  // slide hiện tại khi ở chế độ thường (Ctrl+A, chọn một phần tử đều dùng chung).
  const editingElements = computed(() => isEditingMaster.value ? masterElements.value : currentSlide.value.elements)

  // 将当前页面全部元素设置为被选择状态
  const selectAllElements = () => {
    const unlockedElements = editingElements.value.filter(el => !el.lock && !hiddenElementIdList.value.includes(el.id))
    const newActiveElementIdList = unlockedElements.map(el => el.id)
    mainStore.setActiveElementIdList(newActiveElementIdList)
  }
  
  // 将指定元素设置为被选择状态
  const selectElement = (id: string) => {
    if (handleElementId.value === id) return
    if (hiddenElementIdList.value.includes(id)) return
    
    const lockedElements = editingElements.value.filter(el => el.lock)
    if (lockedElements.some(el => el.id === id)) return
  
    mainStore.setActiveElementIdList([id])
  }

  return {
    selectAllElements,
    selectElement,
  }
}