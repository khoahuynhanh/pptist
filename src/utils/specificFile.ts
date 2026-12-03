import { storeToRefs } from 'pinia'
import { useSlidesStore } from '@/store'
import type { Slide } from '@/types/slides'
import { encrypt } from '@/utils/crypto'

// Nội dung file .pptist (chuỗi đã mã hóa) dùng chung cho xuất file và lưu
// đám mây. JSON phải giống hệt output của exportSpecificFile cũ
// (cả thứ tự key) để file tạo ra từ 2 đường là một.
export function buildSpecificFileContent(slides: Slide[]): string {
  const slidesStore = useSlidesStore()
  const { title, viewportSize, viewportRatio, theme } = storeToRefs(slidesStore)
  const json = {
    title: title.value,
    width: viewportSize.value,
    height: viewportSize.value * viewportRatio.value,
    theme: theme.value,
    // `master` (mảng phần tử của thứ đang sửa) giữ lại để bản cũ đọc được;
    // `masters` + `defaultLayoutId` là dạng mới (master cha-con).
    master: slidesStore.masterElements,
    masters: slidesStore.masters,
    defaultLayoutId: slidesStore.defaultLayoutId,
    slides,
  }
  return encrypt(JSON.stringify(json))
}
