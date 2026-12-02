import { nanoid } from 'nanoid'
import type { Layout, Master, PPTElement, Slide } from '@/types/slides'

export interface MasterLayoutRef {
  master: Master
  layout: Layout
}

/**
 * Layout áp cho 1 slide: ưu tiên slide.layoutId nếu layout đó còn tồn tại,
 * ngược lại dùng layout mặc định; không có layout nào thì trả về null.
 * Slide không có layoutId cũng dùng layout mặc định.
 */
export const getLayoutForSlide = (masters: Master[], defaultLayoutId: string, slide: Slide | null | undefined): MasterLayoutRef | null => {
  if (!Array.isArray(masters) || !masters.length) return null

  const findLayout = (layoutId: string): MasterLayoutRef | null => {
    for (const master of masters) {
      const layout = (master.layouts || []).find(item => item.id === layoutId)
      if (layout) return { master, layout }
    }
    return null
  }

  if (slide?.layoutId) {
    const own = findLayout(slide.layoutId)
    if (own) return own
  }
  if (defaultLayoutId) {
    const fallback = findLayout(defaultLayoutId)
    if (fallback) return fallback
  }
  // Layout đầu tiên còn tồn tại (master đầu tiên có layout).
  for (const master of masters) {
    const layout = (master.layouts || [])[0]
    if (layout) return { master, layout }
  }
  return null
}

/**
 * Tương thích ngược cho code hiển thị cũ (Canvas/Thumbnails/Screen...):
 * trả về master CHA chứa layout áp cho slide. Code mới nên dùng
 * getLayoutForSlide / resolveLayoutElements để lấy cả phần tử layout con.
 */
export const getMasterForSlide = (masters: Master[], defaultLayoutId: string, slide: Slide | null | undefined): Master | null => {
  return getLayoutForSlide(masters, defaultLayoutId, slide)?.master || null
}

/**
 * Đổi slide cũ (có masterId) sang layoutId theo map migrate; slide đã có
 * layoutId hợp lệ thì giữ nguyên. Không sửa mảng/slide gốc.
 * masterId cũ không có trong map thì về layout mặc định (nếu có).
 */
export const remapSlidesToLayouts = (slides: unknown, masterIdToLayoutId: Record<string, string>, defaultLayoutId: string): Slide[] => {
  if (!Array.isArray(slides)) return []
  return slides.map(rawSlide => {
    const raw = (rawSlide && typeof rawSlide === 'object' ? rawSlide : {}) as Slide & { masterId?: string }
    const { masterId: _masterId, ...rest } = raw
    const slide = { ...rest } as Slide
    if (typeof slide.layoutId === 'string' && slide.layoutId) return slide
    const mapped = typeof raw.masterId === 'string' ? masterIdToLayoutId[raw.masterId] : undefined
    if (mapped || defaultLayoutId) slide.layoutId = mapped || defaultLayoutId
    return slide
  })
}

export interface MigratedMasters {
  masters: Master[]
  defaultLayoutId: string
  // masterId cũ -> layoutId mới (để đổi slide cũ có masterId sang layoutId).
  masterIdToLayoutId: Record<string, string>
}

const normalizeLayout = (raw: unknown, index: number): Layout => {
  const data = (raw && typeof raw === 'object' ? raw : {}) as Partial<Layout>
  return {
    id: typeof data.id === 'string' && data.id ? data.id : nanoid(10),
    name: typeof data.name === 'string' && data.name.trim() ? data.name : `Bố cục ${index + 1}`,
    elements: Array.isArray(data.elements) ? data.elements : [],
  }
}

// Chuẩn hóa 1 master (đã có layouts hoặc phẳng) thành dạng cha-con.
// - Đã có layouts: giữ nguyên từng layout (chuẩn hóa id/tên/elements).
// - Phẳng (không có layouts): thành 1 master cha (giữ id/tên cũ, elements
//   của cha để rỗng) + ĐÚNG 1 layout con "Bố cục 1" chứa toàn bộ phần tử cũ.
// Trả về master đã chuẩn hóa và map oldMasterId -> firstLayoutId.
const normalizeMaster = (raw: unknown, index: number): { master: Master; masterIdToLayoutId: Record<string, string> } => {
  const data = (raw && typeof raw === 'object' ? raw : {}) as Partial<Master>
  const id = typeof data.id === 'string' && data.id ? data.id : nanoid(10)
  const name = typeof data.name === 'string' && data.name.trim() ? data.name : `Master ${index + 1}`
  const map: Record<string, string> = {}

  if (Array.isArray(data.layouts) && data.layouts.length) {
    const layouts = data.layouts.map((item, layoutIndex) => normalizeLayout(item, layoutIndex))
    map[id] = layouts[0].id
    return {
      master: {
        id,
        name,
        elements: Array.isArray(data.elements) ? data.elements : [],
        layouts,
      },
      masterIdToLayoutId: map,
    }
  }

  // Dạng phẳng: toàn bộ phần tử cũ xuống layout con "Bố cục 1", cha để rỗng.
  const layoutId = nanoid(10)
  map[id] = layoutId
  return {
    master: {
      id,
      name,
      elements: [],
      layouts: [{
        id: layoutId,
        name: 'Bố cục 1',
        elements: Array.isArray(data.elements) ? data.elements : [],
      }],
    },
    masterIdToLayoutId: map,
  }
}

const singleMasterFromElements = (elements: PPTElement[], name = 'Master 1', oldMasterId?: string): MigratedMasters => {
  const masterId = nanoid(10)
  const layoutId = nanoid(10)
  const map: Record<string, string> = { [masterId]: layoutId }
  if (oldMasterId) map[oldMasterId] = layoutId
  return {
    masters: [{
      id: masterId,
      name,
      elements: [],
      layouts: [{ id: layoutId, name: 'Bố cục 1', elements: Array.isArray(elements) ? elements : [] }],
    }],
    defaultLayoutId: layoutId,
    masterIdToLayoutId: map,
  }
}

/**
 * Chuyển dữ liệu deck cũ sang dạng master cha-con.
 * - Đã có `masters` (mảng): mỗi master chuẩn hóa thành cha-con — master đã có
 *   `layouts` thì giữ nguyên; master phẳng thì thành cha (elements rỗng) +
 *   1 layout "Bố cục 1" chứa toàn bộ phần tử cũ. `defaultLayoutId` ưu tiên
 *   theo layout còn tồn tại, rồi `defaultMasterId` cũ (layout đầu của master
 *   đó), rồi layout đầu tiên. `masterIdToLayoutId` map masterId cũ sang
 *   layout đầu của master đó.
 * - Chỉ có `masterElements` (mảng, dạng autosave/snapshot cũ) hoặc `master`
 *   (mảng phần tử hoặc 1 object master đơn, dạng xuất .pptist/JSON cũ):
 *   gom thành 1 master tên 'Master 1' (giữ tên gốc nếu object có name) +
 *   1 layout "Bố cục 1".
 * - Không có master gì: trả về masters rỗng, defaultLayoutId rỗng.
 * Không sửa dữ liệu gốc.
 */
export const migrateLegacyMaster = (data: unknown): MigratedMasters => {
  const raw = (data && typeof data === 'object' ? data : {}) as {
    masters?: unknown
    defaultMasterId?: unknown
    defaultLayoutId?: unknown
    masterElements?: unknown
    master?: unknown
  }

  if (Array.isArray(raw.masters)) {
    const masters: Master[] = []
    const masterIdToLayoutId: Record<string, string> = {}
    const seenMasterIds = new Set<string>()
    const seenLayoutIds = new Set<string>()

    for (const [index, item] of raw.masters.entries()) {
      const { master, masterIdToLayoutId: itemMap } = normalizeMaster(item, index)
      // Bỏ master trùng id (giữ bản đầu tiên) để danh sách luôn hợp lệ.
      if (seenMasterIds.has(master.id)) continue
      seenMasterIds.add(master.id)
      Object.assign(masterIdToLayoutId, itemMap)
      // Layout trùng id với layout khác thì cấp id mới (giữ map đồng bộ).
      for (const layout of master.layouts) {
        if (seenLayoutIds.has(layout.id)) {
          const newId = nanoid(10)
          if (masterIdToLayoutId[master.id] === layout.id) masterIdToLayoutId[master.id] = newId
          layout.id = newId
        }
        seenLayoutIds.add(layout.id)
      }
      masters.push(master)
    }

    const layoutExists = (layoutId: unknown): layoutId is string =>
      typeof layoutId === 'string' && !!layoutId &&
      masters.some(master => master.layouts.some(layout => layout.id === layoutId))

    let defaultLayoutId = ''
    if (layoutExists(raw.defaultLayoutId)) defaultLayoutId = raw.defaultLayoutId as string
    else if (typeof raw.defaultMasterId === 'string' && masterIdToLayoutId[raw.defaultMasterId]) {
      defaultLayoutId = masterIdToLayoutId[raw.defaultMasterId]
    }
    else defaultLayoutId = masters[0]?.layouts[0]?.id || ''

    return { masters, defaultLayoutId, masterIdToLayoutId }
  }

  if (Array.isArray(raw.masterElements)) {
    return singleMasterFromElements(raw.masterElements)
  }

  if (Array.isArray(raw.master)) {
    return singleMasterFromElements(raw.master)
  }

  if (raw.master && typeof raw.master === 'object') {
    const masterObj = raw.master as Partial<Master>
    // Master đơn đã có layouts thì chuẩn hóa như master trong mảng.
    if (Array.isArray(masterObj.layouts) && masterObj.layouts.length) {
      const { master, masterIdToLayoutId } = normalizeMaster(masterObj, 0)
      return { masters: [master], defaultLayoutId: master.layouts[0]?.id || '', masterIdToLayoutId }
    }
    const name = typeof masterObj.name === 'string' && masterObj.name.trim() ? masterObj.name : 'Master 1'
    const oldMasterId = typeof masterObj.id === 'string' && masterObj.id ? masterObj.id : undefined
    return singleMasterFromElements(
      Array.isArray(masterObj.elements) ? masterObj.elements : [],
      name,
      oldMasterId,
    )
  }

  return { masters: [], defaultLayoutId: '', masterIdToLayoutId: {} }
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

/**
 * Phần tử master áp cho 1 slide: phần tử master CHA trước, rồi phần tử
 * layout con, đã thay token theo số trang. Không sửa mảng gốc.
 * Không có layout nào thì trả về mảng rỗng.
 */
export const resolveLayoutElements = (masters: Master[], defaultLayoutId: string, slide: Slide | null | undefined, pageIndex: number, totalSlides: number): PPTElement[] => {
  const found = getLayoutForSlide(masters, defaultLayoutId, slide)
  if (!found) return []
  const parentElements = Array.isArray(found.master.elements) ? found.master.elements : []
  const layoutElements = Array.isArray(found.layout.elements) ? found.layout.elements : []
  return resolveMasterElements([...parentElements, ...layoutElements], pageIndex, totalSlides)
}
