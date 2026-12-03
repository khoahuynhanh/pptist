import { storeToRefs } from 'pinia'
import { useSlidesStore } from '@/store'
import type { Slide } from '@/types/slides'
import { encrypt } from '@/utils/crypto'

// Nội dung file .pptist (chuỗi đã mã hóa) dùng chung cho xuất file và lưu
// đám mây. JSON phải giống hệt output của exportSpecificFile cũ
// (cả thứ tự key) để file tạo ra từ 2 đường là một.
export function buildSpecificFileJson(slides: Slide[]): string {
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
  return JSON.stringify(json)
}

// Hash nhanh (cyrb53) của chuỗi JSON plaintext — để so sánh nội dung đã
// đổi chưa mà không cần mã hóa/giải mã. CryptoJS AES trên bài ~13 MB tốn
// ~2,4 s mã hóa + ~3,4 s giải mã 2 bản mỗi lần lưu (đo thật); hash chuỗi
// 13 MB chỉ tốn vài chục ms. Hash chỉ dùng nội bộ để so sánh, không ghi
// vào file .pptist nên không đổi format file.
export function hashPlaintext(text: string): string {
  let h1 = 0xdeadbeef
  let h2 = 0x41c6ce57
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i)
    h1 = Math.imul(h1 ^ ch, 2654435761)
    h2 = Math.imul(h2 ^ ch, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return (h2 >>> 0).toString(16) + (h1 >>> 0).toString(16)
}

export function buildSpecificFileContent(slides: Slide[]): string {
  return encrypt(buildSpecificFileJson(slides))
}
