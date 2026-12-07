// Cài đặt dùng chung cho AIPPT (ngôn ngữ / phong cách / mô hình / ảnh
// minh họa / ghi đè slide). Trước đây các giá trị này là ref cục bộ trong
// AIPPTDialog nên panel Cài đặt (header) không sửa được; giờ đưa ra store
// dùng chung, lưu localStorage để lần sau mở app vẫn giữ nguyên.
//
// Key Gemini KHÔNG nằm ở đây — vẫn dùng cơ chế riêng qua
// getGeminiApiKey/setGeminiApiKey (localStorage 'pptist_gemini_api_key'),
// để tính năng dịch và Ảnh → Layout đọc chung như cũ.

import { ref, watch } from 'vue'
import { defineStore } from 'pinia'

const STORAGE_KEY = 'pptist_aippt_settings'

export interface AIPPTSettings {
  language: string
  style: string
  model: string
  img: string
  overwrite: boolean
}

const DEFAULTS: AIPPTSettings = {
  language: 'Tiếng Việt',
  style: '通用',
  model: 'gemini-3.5-flash-lite',
  img: '',
  overwrite: true,
}

const loadSettings = (): AIPPTSettings => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return { ...DEFAULTS }
    const parsed = JSON.parse(raw) as Partial<AIPPTSettings>
    return {
      language: typeof parsed.language === 'string' && parsed.language ? parsed.language : DEFAULTS.language,
      style: typeof parsed.style === 'string' && parsed.style ? parsed.style : DEFAULTS.style,
      model: typeof parsed.model === 'string' && parsed.model ? parsed.model : DEFAULTS.model,
      img: typeof parsed.img === 'string' ? parsed.img : DEFAULTS.img,
      overwrite: typeof parsed.overwrite === 'boolean' ? parsed.overwrite : DEFAULTS.overwrite,
    }
  }
  catch {
    return { ...DEFAULTS }
  }
}

export const useAIPPTSettingsStore = defineStore('aipptSettings', () => {
  const initial = loadSettings()
  const language = ref(initial.language)
  const style = ref(initial.style)
  const model = ref(initial.model)
  const img = ref(initial.img)
  const overwrite = ref(initial.overwrite)

  // Lưu lại mỗi khi đổi giá trị — panel Cài đặt sửa thì lần sau mở app
  // (kể cả mở lại dialog AIPPT) vẫn giữ đúng giá trị đó.
  watch(
    [language, style, model, img, overwrite],
    () => {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({
          language: language.value,
          style: style.value,
          model: model.value,
          img: img.value,
          overwrite: overwrite.value,
        }))
      }
      catch {
        // localStorage đầy/không dùng được: cài đặt vẫn chạy trong phiên
      }
    },
  )

  return { language, style, model, img, overwrite }
})
