import { storeToRefs } from 'pinia'
import { useSlidesStore, useMainStore } from '@/store'

export default () => {
  const slidesStore = useSlidesStore()
  const mainStore = useMainStore()
  const { currentSlide, masterElements } = storeToRefs(slidesStore)
  const { activeElementIdList, hiddenElementIdList, isEditingMaster } = storeToRefs(mainStore)

  const toggleHideElement = (id: string) => {
    if (hiddenElementIdList.value.includes(id)) {
      mainStore.setHiddenElementIdList(hiddenElementIdList.value.filter(item => item !== id))
    }
    else mainStore.setHiddenElementIdList([...hiddenElementIdList.value, id])
  
    if (activeElementIdList.value.includes(id)) mainStore.setActiveElementIdList([])
  }
  
  const showAllElements = () => {
    // Chế độ master: chỉ hiện lại phần tử master, không động vào phần tử của slide hiện tại.
    const editingElIdList = (isEditingMaster.value ? masterElements.value : (currentSlide.value?.elements || [])).map(item => item.id)
    const needHiddenElementIdList = hiddenElementIdList.value.filter(item => !editingElIdList.includes(item))
    mainStore.setHiddenElementIdList(needHiddenElementIdList)
  }
  const hideAllElements = () => {
    // Chế độ master: chỉ ẩn phần tử master, không động vào phần tử của slide hiện tại.
    const editingElIdList = (isEditingMaster.value ? masterElements.value : (currentSlide.value?.elements || [])).map(item => item.id)
    mainStore.setHiddenElementIdList([...hiddenElementIdList.value, ...editingElIdList])
    if (activeElementIdList.value.length) mainStore.setActiveElementIdList([])
  }

  return {
    toggleHideElement,
    showAllElements,
    hideAllElements,
  }
}