import { nanoid } from 'nanoid'
import type { Master, PPTElement, Slide } from '@/types/slides'

/**
 * Master áp cho 1 slide: ưu tiên slide.masterId nếu master đó còn tồn tại,
 * ngược lại dùng master mặc định; không có master nào thì trả về null.
 * Slide không có masterId cũng dùng master mặc định.
 */
export const getMasterForSlide = (masters: Master[], defaultMasterId: string, slide: Slide | null | undefined): Master | null => {
  if (!Array.isArray(masters) || !masters.length) return null
  if (slide?.masterId) {
    const own = masters.find(master => master.id === slide.masterId)
    if (own) return own
  }
  const fallback = masters.find(master => master.id === defaultMasterId)
  return fallback || masters[0] || null
}

export interface MigratedMasters {
  masters: Master[]
  defaultMasterId: string
}

const normalizeMaster = (raw: unknown, index: number): Master => {
  const data = (raw && typeof raw === 'object' ? raw : {}) as Partial<Master>
  return {
    id: typeof data.id === 'string' && data.id ? data.id : nanoid(10),
    name: typeof data.name === 'string' && data.name.trim() ? data.name : `Master ${index + 1}`,
    elements: Array.isArray(data.elements) ? data.elements : [],
  }
}

const singleMasterFromElements = (elements: PPTElement[], name = 'Master 1'): MigratedMasters => {
  const id = nanoid(10)
  return {
    masters: [{ id, name, elements: Array.isArray(elements) ? elements : [] }],
    defaultMasterId: id,
  }
}

/**
 * Chuyển dữ liệu deck cũ (chỉ có 1 master) sang danh sách masters.
 * - Đã có `masters` (mảng): giữ nguyên (chuẩn hóa id/tên/elements, default
 *   về master đầu tiên nếu default cũ không còn tồn tại).
 * - Chỉ có `masterElements` (mảng, dạng autosave/snapshot cũ) hoặc `master`
 *   (mảng phần tử hoặc 1 object master đơn, dạng xuất .pptist/JSON cũ):
 *   gom thành 1 master tên 'Master 1' (giữ tên gốc nếu object có name).
 * - Không có master gì: trả về masters rỗng, defaultMasterId rỗng.
 * Không sửa dữ liệu gốc.
 */
export const migrateLegacyMaster = (data: unknown): MigratedMasters => {
  const raw = (data && typeof data === 'object' ? data : {}) as {
    masters?: unknown
    defaultMasterId?: unknown
    masterElements?: unknown
    master?: unknown
  }

  if (Array.isArray(raw.masters)) {
    const masters = raw.masters.map((item, index) => normalizeMaster(item, index))
    // Bỏ master trùng id (giữ bản đầu tiên) để danh sách luôn hợp lệ.
    const seen = new Set<string>()
    const deduped = masters.filter(master => {
      if (seen.has(master.id)) return false
      seen.add(master.id)
      return true
    })
    const defaultMasterId = typeof raw.defaultMasterId === 'string' && deduped.some(master => master.id === raw.defaultMasterId)
      ? raw.defaultMasterId
      : deduped[0]?.id || ''
    return { masters: deduped, defaultMasterId }
  }

  if (Array.isArray(raw.masterElements)) {
    return singleMasterFromElements(raw.masterElements)
  }

  if (Array.isArray(raw.master)) {
    return singleMasterFromElements(raw.master)
  }

  if (raw.master && typeof raw.master === 'object') {
    const masterObj = raw.master as Partial<Master>
    const name = typeof masterObj.name === 'string' && masterObj.name.trim() ? masterObj.name : 'Master 1'
    const id = typeof masterObj.id === 'string' && masterObj.id ? masterObj.id : nanoid(10)
    return {
      masters: [{ id, name, elements: Array.isArray(masterObj.elements) ? masterObj.elements : [] }],
      defaultMasterId: id,
    }
  }

  return { masters: [], defaultMasterId: '' }
}

// Token dùng trong nội dung chữ của phần tử master (Slide Master giống PowerPoint).
// Khi master được áp lên từng slide, các token này được thay bằng giá trị thật của slide đó.
export const MASTER_PAGE_TOKEN = '{{page}}'
export const MASTER_TOTAL_TOKEN = '{{total}}'
export const MASTER_DATE_TOKEN = '{{date}}'

const replaceTokens = (text: string, pageIndex: number, totalSlides: number, dateStr: string): string => {
  // Dùng split/join thay cho replace/regex để thay TẤT CẢ lần xuất hiện
  // mà không lo ký tự đặc biệt trong token.
  return text
    .split(MASTER_PAGE_TOKEN).join(String(pageIndex + 1))
    .split(MASTER_TOTAL_TOKEN).join(String(totalSlides))
    .split(MASTER_DATE_TOKEN).join(dateStr)
}

/**
 * Trả về bản sao của mảng phần tử master, đã thay token trong nội dung chữ
 * theo slide đích (số thứ tự, tổng số slide, ngày hôm nay).
 * - Phần tử text: thay trong `content` (chuỗi HTML).
 * - Phần tử shape: thay trong `text.content` nếu có.
 * - Các loại phần tử khác giữ nguyên (chỉ clone).
 * Không sửa mảng gốc.
 */
export const resolveMasterElements = (elements: PPTElement[], pageIndex: number, totalSlides: number): PPTElement[] => {
  if (!elements || !elements.length) return []

  const dateStr = new Date().toLocaleDateString('vi-VN')

  return elements.map(el => {
    const cloned = JSON.parse(JSON.stringify(el)) as PPTElement

    if (cloned.type === 'text' && typeof cloned.content === 'string') {
      cloned.content = replaceTokens(cloned.content, pageIndex, totalSlides, dateStr)
    }
    else if (cloned.type === 'shape' && cloned.text && typeof cloned.text.content === 'string') {
      cloned.text.content = replaceTokens(cloned.text.content, pageIndex, totalSlides, dateStr)
    }

    return cloned
  })
}
