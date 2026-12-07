import { defineStore, getActivePinia } from 'pinia'
import { nanoid } from 'nanoid'
import { omit } from 'lodash'
import type { Layout, Master, Slide, SlideTheme, PPTElement, PPTAnimation, SlideTemplate } from '@/types/slides'
import { migrateLegacyMaster } from '@/utils/master'
import {
  cloneMasterWithNewIds,
  scheduleMasterSync,
  syncMasterToLibrary,
  syncMastersToLibrary,
  type LibraryMaster,
} from '@/utils/globalMasters'
import { detachMovedLineConnections, hasLineConnectionChanges, resolveLineConnections } from '@/utils/element'

interface RemovePropData {
  id: string
  propName: string | string[]
}

interface UpdateElementData {
  id: string | string[]
  props: Partial<PPTElement>
  slideId?: string
}

interface FormatedAnimation {
  animations: PPTAnimation[]
  autoNext: boolean
}

export interface SlidesState {
  title: string
  theme: SlideTheme
  slides: Slide[]
  slideIndex: number
  viewportSize: number
  viewportRatio: number
  templates: SlideTemplate[]
  masters: Master[]
  defaultLayoutId: string
  editingMasterId: string
  // Layout đang sửa trong master cha (null = đang sửa master cha).
  editingLayoutId: string | null
}

// Đọc cờ chế độ chỉnh sửa Slide Master qua registry của Pinia thay vì import
// useMainStore trực tiếp: main.ts đã import useSlidesStore (dùng trong getters),
// import ngược ở đầu file sẽ tạo import vòng tròn slides <-> main. Đọc qua
// pinia.state thì không cần import main, action vẫn chạy đồng bộ như cũ,
// và trả về false an toàn khi main store chưa được khởi tạo.
const isEditingMaster = (): boolean => {
  const pinia = getActivePinia()
  return !!pinia?.state.value.main?.isEditingMaster
}

// Tên tự động cho master mới: "Master N" với N lớn hơn mọi số đã có
// (xóa rồi tạo lại cũng không trùng tên với master còn lại).
const nextMasterName = (masters: Master[]): string => {
  let max = 0
  for (const master of masters) {
    const match = /^Master (\d+)$/.exec(master.name)
    if (match) max = Math.max(max, parseInt(match[1], 10))
  }
  return `Master ${Math.max(max, masters.length) + 1}`
}

// Tên tự động cho layout mới trong 1 master: "Bố cục N" với N lớn hơn mọi
// số đã có trong master đó.
const nextLayoutName = (layouts: Layout[]): string => {
  let max = 0
  for (const layout of layouts) {
    const match = /^Bố cục (\d+)$/.exec(layout.name)
    if (match) max = Math.max(max, parseInt(match[1], 10))
  }
  return `Bố cục ${Math.max(max, layouts.length) + 1}`
}

// Tìm layout trong mọi master, trả về cả master cha chứa nó.
const findLayoutEverywhere = (masters: Master[], layoutId: string): { master: Master; layout: Layout } | null => {
  for (const master of masters) {
    const layout = (master.layouts || []).find(item => item.id === layoutId)
    if (layout) return { master, layout }
  }
  return null
}

// Map masterId cũ -> layoutId mới sau lần migrate gần nhất (setMasters).
// Dùng để đổi slide cũ có masterId sang layoutId khi nạp deck (setSlides /
// addSlide) mà không cần caller truyền map theo.
let lastMasterIdToLayoutId: Record<string, string> = {}

// Chuẩn hóa layoutId cho 1 slide nạp vào / slide mới:
// - layoutId hợp lệ (còn tồn tại) thì giữ;
// - có masterId cũ thì đổi sang layout tương ứng qua map migrate;
// - không có gì (hoặc masterId cũ không còn) thì gán layout mặc định.
// Đồng thời bỏ key masterId cũ khỏi slide.
const normalizeSlideLayout = (slide: Slide, masters: Master[], defaultLayoutId: string): Slide => {
  const raw = slide as Slide & { masterId?: string }
  const { masterId: _masterId, ...rest } = raw
  const next = { ...rest } as Slide
  if (typeof next.layoutId === 'string' && next.layoutId && findLayoutEverywhere(masters, next.layoutId)) {
    return next
  }
  const mapped = typeof raw.masterId === 'string' ? lastMasterIdToLayoutId[raw.masterId] : undefined
  next.layoutId = mapped || defaultLayoutId || undefined
  return next
}

// Tên không trùng cho bản sao (trong cùng danh sách master hoặc cùng master cha).
const uniqueCopyName = (baseName: string, existingNames: string[]): string => {
  let name = `${baseName} (bản sao)`
  let n = 2
  while (existingNames.includes(name)) {
    name = `${baseName} (bản sao ${n})`
    n++
  }
  return name
}

const cloneElements = (elements: PPTElement[]): PPTElement[] => {
  return JSON.parse(JSON.stringify(elements || []))
}

export const useSlidesStore = defineStore('slides', {
  state: (): SlidesState => {
    // Deck mới luôn có sẵn 1 master trống (kèm 1 layout trống) để slide mới
    // có layout mặc định áp vào.
    const firstMasterId = nanoid(10)
    const firstLayoutId = nanoid(10)
    return {
      title: 'Bản trình bày chưa đặt tên', // 幻灯片标题
      theme: {
        themeColors: ['#5b9bd5', '#ed7d31', '#a5a5a5', '#ffc000', '#4472c4', '#70ad47'],
        fontColor: '#333',
        fontName: '',
        backgroundColor: '#fff',
        shadow: {
          h: 3,
          v: 3,
          blur: 2,
          color: '#808080',
        },
        outline: {
          width: 2,
          color: '#525252',
          style: 'solid',
        },
      }, // 主题样式
      slides: [], // 幻灯片页面数据
      slideIndex: 0, // 当前页面索引
      viewportSize: 1000, // 可视区域宽度基数
      viewportRatio: 0.5625, // 可视区域比例，默认16:9
      masters: [{ id: firstMasterId, name: 'Master 1', elements: [], layouts: [{ id: firstLayoutId, name: 'Bố cục 1', elements: [] }] }], // Danh sách Slide Master (cha-con)
      defaultLayoutId: firstLayoutId, // Layout mặc định áp cho slide mới / slide chưa chọn layout
      editingMasterId: firstMasterId, // Master đang được sửa ở chế độ master
      editingLayoutId: null, // Layout con đang sửa (null = đang sửa master cha)
      templates: [], // 模板
    }
  },

  getters: {
    currentSlide(state) {
      return state.slides[state.slideIndex]
    },
  
    currentSlideAnimations(state) {
      const currentSlide = state.slides[state.slideIndex]
      if (!currentSlide?.animations) return []

      const els = currentSlide.elements
      const elIds = els.map(el => el.id)
      return currentSlide.animations.filter(animation => elIds.includes(animation.elId))
    },

    // 格式化的当前页动画
    // 将触发条件为“与上一动画同时”的项目向上合并到序列中的同一位置
    // 为触发条件为“上一动画之后”项目的上一项添加自动向下执行标记
    formatedAnimations(state) {
      const currentSlide = state.slides[state.slideIndex]
      if (!currentSlide?.animations) return []

      const els = currentSlide.elements
      const elIds = els.map(el => el.id)
      const animations = currentSlide.animations.filter(animation => elIds.includes(animation.elId))

      const formatedAnimations: FormatedAnimation[] = []
      for (const animation of animations) {
        if (animation.trigger === 'click' || !formatedAnimations.length) {
          formatedAnimations.push({ animations: [animation], autoNext: false })
        }
        else if (animation.trigger === 'meantime') {
          const last = formatedAnimations[formatedAnimations.length - 1]
          last.animations = last.animations.filter(item => item.elId !== animation.elId)
          last.animations.push(animation)
          formatedAnimations[formatedAnimations.length - 1] = last
        }
        else if (animation.trigger === 'auto') {
          const last = formatedAnimations[formatedAnimations.length - 1]
          last.autoNext = true
          formatedAnimations[formatedAnimations.length - 1] = last
          formatedAnimations.push({ animations: [animation], autoNext: false })
        }
      }
      return formatedAnimations
    },

    // Master đang sửa (theo editingMasterId, fallback về master chứa layout
    // mặc định rồi master đầu tiên).
    editingMaster(state) {
      return state.masters.find(master => master.id === state.editingMasterId)
        || state.masters.find(master => master.layouts.some(layout => layout.id === state.defaultLayoutId))
        || state.masters[0]
    },

    // Layout con đang sửa (null khi đang sửa master cha).
    editingLayout(state): Layout | null {
      if (!state.editingLayoutId) return null
      const editing = state.masters.find(master => master.id === state.editingMasterId)
      const inEditingMaster = editing?.layouts.find(layout => layout.id === state.editingLayoutId)
      if (inEditingMaster) return inEditingMaster
      return findLayoutEverywhere(state.masters, state.editingLayoutId)?.layout || null
    },

    // Master mặc định = master cha chứa layout mặc định (fallback về master đầu tiên).
    defaultMaster(state) {
      return state.masters.find(master => master.layouts.some(layout => layout.id === state.defaultLayoutId)) || state.masters[0]
    },

    // Layout mặc định (kèm master cha chứa nó; fallback về layout đầu tiên).
    defaultLayout(state): { master: Master; layout: Layout } | null {
      if (state.defaultLayoutId) {
        const found = findLayoutEverywhere(state.masters, state.defaultLayoutId)
        if (found) return found
      }
      const first = state.masters[0]
      const layout = first?.layouts[0]
      return first && layout ? { master: first, layout } : null
    },

    // Tương thích ngược: phần tử của "thứ ĐANG SỬA" — layout con nếu đang
    // sửa layout, ngược lại phần tử master cha. Các code cũ (kể cả getter
    // ở main.ts và các hook thao tác phần tử) đọc masterElements vẫn chạy
    // được mà không cần sửa; ghi thì đi qua setMasterElements /
    // setEditingMasterElements.
    // Đây là getter (chỉ đọc) — không gán trực tiếp this.masterElements.
    masterElements(state): PPTElement[] {
      const editing = state.masters.find(master => master.id === state.editingMasterId)
        || state.masters.find(master => master.layouts.some(layout => layout.id === state.defaultLayoutId))
        || state.masters[0]
      if (!editing) return []
      if (state.editingLayoutId) {
        const layout = editing.layouts.find(item => item.id === state.editingLayoutId)
          || findLayoutEverywhere(state.masters, state.editingLayoutId)?.layout
        if (layout) return layout.elements
      }
      return editing.elements
    },

    // Phần tử của master CHA đang sửa (để Canvas hiển thị lớp cha).
    editingParentElements(state): PPTElement[] {
      const editing = state.masters.find(master => master.id === state.editingMasterId)
        || state.masters.find(master => master.layouts.some(layout => layout.id === state.defaultLayoutId))
        || state.masters[0]
      return editing ? editing.elements : []
    },

    // Phần tử của layout con đang sửa ([] nếu đang sửa master cha).
    editingLayoutElements(state): PPTElement[] {
      if (!state.editingLayoutId) return []
      return findLayoutEverywhere(state.masters, state.editingLayoutId)?.layout.elements || []
    },
  },

  actions: {
    setTitle(title: string) {
      if (!title) this.title = 'Bản trình bày chưa đặt tên'
      else this.title = title
    },

    setTheme(themeProps: Partial<SlideTheme>) {
      this.theme = { ...this.theme, ...themeProps }
    },
  
    setViewportSize(size: number) {
      this.viewportSize = size
    },
  
    setViewportRatio(viewportRatio: number) {
      this.viewportRatio = viewportRatio
    },
  
    setSlides(slides: Slide[], themeProps?: Partial<SlideTheme>) {
      this.slides = slides.map(slide => {
        // Slide chưa chọn layout hợp lệ thì áp layout mặc định (nếu có);
        // slide cũ có masterId thì đổi sang layout tương ứng qua map migrate.
        const withLayout = normalizeSlideLayout(slide, this.masters, this.defaultLayoutId)
        return { ...withLayout, elements: resolveLineConnections(withLayout.elements) }
      })
      if (themeProps) this.setTheme(themeProps)
    },
  
    setTemplates(templates: SlideTemplate[]) {
      this.templates = templates
    },

    // Ghi toàn bộ phần tử vào "thứ ĐANG SỬA": layout con nếu đang sửa layout,
    // ngược lại master cha (fallback về layout mặc định).
    // Chưa có master nào thì tạo 1 master mới chứa các phần tử này ở master cha.
    setEditingMasterElements(elements: PPTElement[]) {
      const target = this.editingMaster || this.defaultMaster
      if (!target) {
        const masterId = nanoid(10)
        const layoutId = nanoid(10)
        this.masters = [{ id: masterId, name: 'Master 1', elements, layouts: [{ id: layoutId, name: 'Bố cục 1', elements: [] }] }]
        this.defaultLayoutId = layoutId
        this.editingMasterId = masterId
        this.editingLayoutId = null
        void syncMasterToLibrary(this.masters[0], this.title)
        return
      }
      const index = this.masters.findIndex(master => master.id === target.id)
      if (index === -1) return
      if (this.editingLayoutId) {
        const layoutIndex = target.layouts.findIndex(layout => layout.id === this.editingLayoutId)
        if (layoutIndex === -1) return
        const layouts = target.layouts.map((layout, i) => i === layoutIndex ? { ...layout, elements } : layout)
        this.masters.splice(index, 1, { ...target, layouts })
        // Sửa phần tử master (gõ/kéo...) → cập nhật bản trong thư viện chung
        // (debounce: gom các lần sửa liên tiếp thành 1 lần ghi).
        scheduleMasterSync(this.masters[index], this.title)
        return
      }
      this.masters.splice(index, 1, { ...target, elements })
      scheduleMasterSync(this.masters[index], this.title)
    },

    // Tương thích ngược với code cũ: ghi phần tử vào thứ đang sửa.
    setMasterElements(elements: PPTElement[]) {
      this.setEditingMasterElements(elements)
    },

    // Khôi phục toàn bộ danh sách master (dùng khi nạp deck / hoàn tác).
    // Nhận cả dạng cha-con mới lẫn dạng phẳng/cũ (chuẩn hóa qua
    // migrateLegacyMaster). defaultLayoutId không hợp lệ thì về layout đầu
    // tiên; masters rỗng thì default và editing đều về rỗng.
    setMasters(masters: Master[], defaultLayoutId?: string) {
      const migrated = migrateLegacyMaster({ masters, defaultLayoutId })
      lastMasterIdToLayoutId = migrated.masterIdToLayoutId
      this.masters = migrated.masters
      this.defaultLayoutId = migrated.defaultLayoutId
      // Giữ vị trí đang sửa nếu master/layout đó còn tồn tại, ngược lại về default.
      const editingMasterExists = this.masters.some(master => master.id === this.editingMasterId)
      const editingLayoutFound = this.editingLayoutId ? findLayoutEverywhere(this.masters, this.editingLayoutId) : null
      if (!editingMasterExists || (this.editingLayoutId && !editingLayoutFound)) {
        const def = this.defaultLayout
        if (def) {
          this.editingMasterId = def.master.id
          this.editingLayoutId = def.layout.id
        }
        else {
          this.editingMasterId = this.masters[0]?.id || ''
          this.editingLayoutId = null
        }
      }
      else if (editingLayoutFound) {
        // Layout đang sửa còn nhưng thuộc master khác (sau migrate) thì đồng bộ master cha.
        this.editingMasterId = editingLayoutFound.master.id
      }
      // Thu thập vào Thư viện Master chung: nạp bài / chuyển tab / nhập
      // file / hoàn tác đều đi qua đây nên mọi master có trong app đều vào
      // thư viện (ghi ngay, không chờ autosave của bài).
      void syncMastersToLibrary(this.masters, this.title)
    },

    // Tạo master cha trống (kèm 1 layout "Bố cục 1" trống), chuyển sang sửa
    // master cha mới ngay. Trả về id master mới.
    addMaster(): string {
      const id = nanoid(10)
      const layoutId = nanoid(10)
      const created: Master = { id, name: nextMasterName(this.masters), elements: [], layouts: [{ id: layoutId, name: 'Bố cục 1', elements: [] }] }
      this.masters.push(created)
      this.editingMasterId = id
      this.editingLayoutId = null
      void syncMasterToLibrary(created, this.title)
      return id
    },

    // Tạo layout con trống dưới 1 master, tên "Bố cục N", chuyển sang sửa
    // layout mới ngay. Trả về id layout mới, '' nếu không tìm thấy master.
    addLayout(masterId: string): string {
      const master = this.masters.find(item => item.id === masterId)
      if (!master) return ''
      const layoutId = nanoid(10)
      master.layouts.push({ id: layoutId, name: nextLayoutName(master.layouts), elements: [] })
      this.editingMasterId = masterId
      this.editingLayoutId = layoutId
      void syncMasterToLibrary(master, this.title)
      return layoutId
    },

    // Layout trống để gán cho slide nhập từ PPTX đã mang sẵn phần tử layout
    // (header/footer/logo...) trong elements: slide dùng layout trống thì
    // master/layout của deck hiện tại không vẽ thêm 1 lớp trang trí nữa.
    // Ưu tiên layout trống đã có (master cha trống + layout con trống);
    // chưa có thì tạo mới dưới master đầu tiên. Không đổi layout mặc định,
    // không đổi vị trí đang sửa.
    ensureBlankLayout(): string {
      for (const master of this.masters) {
        if ((master.elements || []).length) continue
        const blank = (master.layouts || []).find(layout => !(layout.elements || []).length)
        if (blank) return blank.id
      }
      if (!this.masters.length) {
        const masterId = nanoid(10)
        const layoutId = nanoid(10)
        this.masters = [{ id: masterId, name: 'Master 1', elements: [], layouts: [{ id: layoutId, name: 'Bố cục trống (nhập PPTX)', elements: [] }] }]
        return layoutId
      }
      const layoutId = nanoid(10)
      const first = this.masters[0]
      if (!first.layouts) first.layouts = []
      first.layouts.push({ id: layoutId, name: 'Bố cục trống (nhập PPTX)', elements: [] })
      return layoutId
    },

    // Nhân bản 1 master (sao chép sâu cha + toàn bộ layout con, id mới cho
    // cha và từng layout), chuyển sang sửa bản sao. Trả về id mới, '' nếu
    // không tìm thấy. KHÔNG đổi layout mặc định.
    duplicateMaster(id: string): string {
      const source = this.masters.find(master => master.id === id)
      if (!source) return ''
      const newId = nanoid(10)
      const name = uniqueCopyName(source.name, this.masters.map(master => master.name))
      // Sao chép sâu từng layout con, cấp id mới cho mỗi layout.
      const newLayouts = (source.layouts || []).map(layout => ({
        ...JSON.parse(JSON.stringify(layout)),
        id: nanoid(10),
      }))
      const created: Master = { id: newId, name, elements: cloneElements(source.elements), layouts: newLayouts }
      this.masters.push(created)
      this.editingMasterId = newId
      this.editingLayoutId = null
      void syncMasterToLibrary(created, this.title)
      return newId
    },

    // Nhân bản 1 layout con (sao chép sâu), tên không trùng trong cùng master,
    // chuyển sang sửa bản sao. Trả về id mới, '' nếu không tìm thấy.
    duplicateLayout(masterId: string, layoutId: string): string {
      const master = this.masters.find(item => item.id === masterId)
      const source = master?.layouts.find(layout => layout.id === layoutId)
      if (!master || !source) return ''
      const newId = nanoid(10)
      const name = uniqueCopyName(source.name, master.layouts.map(layout => layout.name))
      master.layouts.push({ ...JSON.parse(JSON.stringify(source)), id: newId, name })
      this.editingMasterId = masterId
      this.editingLayoutId = newId
      void syncMasterToLibrary(master, this.title)
      return newId
    },

    // Đổi tên master; tên rỗng (sau trim) thì bỏ qua.
    renameMaster(id: string, name: string) {
      const trimmed = (name || '').trim()
      if (!trimmed) return
      const master = this.masters.find(master => master.id === id)
      if (master) {
        master.name = trimmed
        void syncMasterToLibrary(master, this.title)
      }
    },

    // Đổi tên layout con; tên rỗng (sau trim) thì bỏ qua.
    renameLayout(masterId: string, layoutId: string, name: string) {
      const trimmed = (name || '').trim()
      if (!trimmed) return
      const master = this.masters.find(item => item.id === masterId)
      const layout = master?.layouts.find(item => item.id === layoutId)
      if (layout) layout.name = trimmed
    },

    // Xóa master. Từ chối (trả về false) khi chỉ còn 1 master hoặc không tìm thấy.
    // Xóa master chứa layout mặc định thì default chuyển sang layout đầu tiên
    // của master còn lại đầu tiên; xóa master đang sửa thì editing chuyển
    // sang layout mặc định mới. Slide đang dùng layout của master bị xóa sẽ
    // tự về layout mặc định (qua normalizeSlideLayout khi nạp lại).
    deleteMaster(id: string): boolean {
      if (this.masters.length <= 1) return false
      const index = this.masters.findIndex(master => master.id === id)
      if (index === -1) return false
      const wasDefault = this.masters[index].layouts.some(layout => layout.id === this.defaultLayoutId)
      const wasEditing = id === this.editingMasterId
      this.masters.splice(index, 1)
      if (wasDefault) this.defaultLayoutId = this.masters[0].layouts[0]?.id || ''
      if (wasEditing) {
        const def = this.defaultLayout
        if (def) {
          this.editingMasterId = def.master.id
          this.editingLayoutId = def.layout.id
        }
        else {
          this.editingMasterId = this.masters[0]?.id || ''
          this.editingLayoutId = null
        }
      }
      return true
    },

    // Xóa layout con. Từ chối (trả về false) khi là layout cuối cùng của
    // master đó hoặc không tìm thấy. Xóa layout mặc định thì default chuyển
    // sang layout đầu tiên còn lại của cùng master; xóa layout đang sửa thì
    // editing chuyển sang layout đầu tiên còn lại của cùng master.
    deleteLayout(masterId: string, layoutId: string): boolean {
      const master = this.masters.find(item => item.id === masterId)
      if (!master || master.layouts.length <= 1) return false
      const index = master.layouts.findIndex(layout => layout.id === layoutId)
      if (index === -1) return false
      const wasDefault = layoutId === this.defaultLayoutId
      const wasEditing = layoutId === this.editingLayoutId
      master.layouts.splice(index, 1)
      if (wasDefault) this.defaultLayoutId = master.layouts[0].id
      if (wasEditing) this.editingLayoutId = master.layouts[0].id
      void syncMasterToLibrary(master, this.title)
      return true
    },

    // Thêm 1 master từ Thư viện Master chung vào bài đang mở: sao chép sâu
    // với id MỚI cho master và từng layout (tránh đụng id với master sẵn có),
    // tên giữ nguyên trừ khi trùng tên trong bài thì thêm hậu tố " (bản sao)".
    // Bản sao thuộc về bài này: sửa nó không đổi bản trong thư viện, sửa
    // thư viện cũng không đổi bản sao. Chuyển sang sửa bản sao ngay.
    // Trả về id mới, '' nếu mục thư viện không hợp lệ. KHÔNG đổi layout mặc định.
    applyLibraryMaster(item: LibraryMaster): string {
      if (!item || !item.id || !Array.isArray(item.layouts)) return ''
      // Quy ước: áp master từ thư viện KHÔNG đổi kích thước slide của bài
      // (viewportSize/viewportRatio giữ nguyên) — master thư viện đến từ
      // bài khác có thể có kích thước khác, nhưng trong PowerPoint
      // master/layout/slide dùng chung một kích thước của bài đang mở.
      const cloned = cloneMasterWithNewIds(item)
      let name = cloned.name
      if (this.masters.some(master => master.name === name)) {
        name = uniqueCopyName(name, this.masters.map(master => master.name))
      }
      const created: Master = { ...cloned, name }
      this.masters.push(created)
      this.editingMasterId = created.id
      this.editingLayoutId = null
      return created.id
    },

    // Đặt layout mặc định (tìm trong mọi master); layout không tồn tại thì bỏ qua.
    setDefaultLayout(layoutId: string) {
      if (findLayoutEverywhere(this.masters, layoutId)) this.defaultLayoutId = layoutId
    },

    // Chuyển master đang sửa (về sửa master cha: editingLayoutId = null);
    // truyền '' để xóa lựa chọn (khi không còn master nào).
    setEditingMaster(id: string) {
      if (!id) {
        this.editingMasterId = ''
        this.editingLayoutId = null
        return
      }
      if (this.masters.some(master => master.id === id)) {
        this.editingMasterId = id
        this.editingLayoutId = null
      }
    },

    // Chuyển sang sửa 1 layout con (đặt cả master cha và layout).
    setEditingLayout(masterId: string, layoutId: string) {
      const master = this.masters.find(item => item.id === masterId)
      if (master?.layouts.some(layout => layout.id === layoutId)) {
        this.editingMasterId = masterId
        this.editingLayoutId = layoutId
      }
    },

    // Áp 1 layout cho các slide chỉ định. Trả về false khi layout không tồn tại.
    applyLayoutToSlides(slideIds: string[], layoutId: string): boolean {
      if (!findLayoutEverywhere(this.masters, layoutId)) return false
      const ids = new Set(slideIds)
      for (const slide of this.slides) {
        if (ids.has(slide.id)) slide.layoutId = layoutId
      }
      return true
    },

    // Về deck mới: đúng 1 slide trắng trống (nền trắng, không có phần tử nào),
    // layoutId = layout mặc định nếu đã có. Không động vào danh sách master.
    // Dùng trong luồng khởi động (chưa có draft) và nút "Bài mới".
    resetToSingleBlankSlide() {
      const blankSlide: Slide = {
        id: nanoid(10),
        elements: [],
        background: {
          type: 'solid',
          color: '#fff',
        },
        ...(this.defaultLayoutId ? { layoutId: this.defaultLayoutId } : {}),
      }
      this.setSlides([blankSlide])
      this.updateSlideIndex(0)
    },
  
    addSlide(slide: Slide | Slide[]) {
      const slides = (Array.isArray(slide) ? slide : [slide]).map(item => {
        // Slide mới chưa chọn layout hợp lệ thì áp layout mặc định;
        // slide cũ có masterId thì đổi sang layout tương ứng qua map migrate.
        const normalized = normalizeSlideLayout(item, this.masters, this.defaultLayoutId)
        if (normalized.sectionTag) delete normalized.sectionTag
        normalized.elements = resolveLineConnections(normalized.elements)
        return normalized
      })

      const addIndex = this.slideIndex + 1
      this.slides.splice(addIndex, 0, ...slides)
      this.slideIndex = addIndex
    },
  
    updateSlide(props: Partial<Slide>, slideId?: string) {
      // Chế độ master: trường elements thuộc về master đang sửa, không thuộc slide.
      // Ghi elements vào master đang sửa (qua setEditingMasterElements +
      // resolveLineConnections); các trường còn lại (nếu có) vẫn áp cho slide như cũ.
      if (isEditingMaster() && props.elements) {
        this.setEditingMasterElements(resolveLineConnections(props.elements))
        const { elements: _elements, ...restProps } = props
        if (Object.keys(restProps).length) {
          const slideIndex = slideId ? this.slides.findIndex(item => item.id === slideId) : this.slideIndex
          this.slides[slideIndex] = { ...this.slides[slideIndex], ...restProps }
        }
        return
      }
      const slideIndex = slideId ? this.slides.findIndex(item => item.id === slideId) : this.slideIndex
      const newProps = props.elements ? { ...props, elements: resolveLineConnections(props.elements) } : props
      this.slides[slideIndex] = { ...this.slides[slideIndex], ...newProps }
    },
  
    removeSlideProps(data: RemovePropData) {
      const { id, propName } = data

      const slides = this.slides.map(slide => {
        return slide.id === id ? omit(slide, propName) : slide
      }) as Slide[]
      this.slides = slides
    },
  
    deleteSlide(slideId: string | string[]) {
      const slidesId = Array.isArray(slideId) ? slideId : [slideId]
      const slides: Slide[] = JSON.parse(JSON.stringify(this.slides))
  
      const deleteSlidesIndex = []
      for (const deletedId of slidesId) {
        const index = slides.findIndex(item => item.id === deletedId)
        deleteSlidesIndex.push(index)

        const deletedSlideSection = slides[index].sectionTag
        if (deletedSlideSection) {
          const handleSlideNext = slides[index + 1]
          if (handleSlideNext && !handleSlideNext.sectionTag) {
            delete slides[index].sectionTag
            slides[index + 1].sectionTag = deletedSlideSection
          }
        }

        slides.splice(index, 1)
      }
      let newIndex = Math.min(...deleteSlidesIndex)
  
      const maxIndex = slides.length - 1
      if (newIndex > maxIndex) newIndex = maxIndex
  
      this.slideIndex = newIndex
      this.slides = slides
    },
  
    updateSlideIndex(index: number) {
      this.slideIndex = index
    },
  
    addElement(element: PPTElement | PPTElement[]) {
      const elements = Array.isArray(element) ? element : [element]
      if (isEditingMaster()) {
        const newEls = [...this.masterElements, ...elements]
        this.setEditingMasterElements(resolveLineConnections(newEls))
        return
      }
      const currentSlideEls = this.slides[this.slideIndex].elements
      const newEls = [...currentSlideEls, ...elements]
      this.slides[this.slideIndex].elements = resolveLineConnections(newEls)
    },

    deleteElement(elementId: string | string[]) {
      const elementIdList = Array.isArray(elementId) ? elementId : [elementId]
      if (isEditingMaster()) {
        const newEls = this.masterElements.filter(item => !elementIdList.includes(item.id))
        this.setEditingMasterElements(resolveLineConnections(newEls))
        return
      }
      const currentSlideEls = this.slides[this.slideIndex].elements
      const newEls = currentSlideEls.filter(item => !elementIdList.includes(item.id))
      this.slides[this.slideIndex].elements = resolveLineConnections(newEls)
    },
  
    updateElement(data: UpdateElementData) {
      const { id, props, slideId } = data
      const elIdList = typeof id === 'string' ? [id] : id

      // Chế độ master: bỏ qua slideId, thao tác trên master đang sửa.
      if (isEditingMaster()) {
        const propNames = Object.keys(props)
        let connectionsChanged = false
        const elements = this.masterElements.map(el => {
          if (!elIdList.includes(el.id)) return el
          if (hasLineConnectionChanges(el, propNames)) connectionsChanged = true
          return { ...el, ...props }
        })
        const nextElements = 'left' in props || 'top' in props
          ? detachMovedLineConnections(elements as PPTElement[], this.masterElements) : elements as PPTElement[]
        this.setEditingMasterElements(connectionsChanged ? resolveLineConnections(nextElements) : nextElements)
        return
      }

      const slideIndex = slideId ? this.slides.findIndex(item => item.id === slideId) : this.slideIndex
      const slide = this.slides[slideIndex]
      const propNames = Object.keys(props)
      let connectionsChanged = false
      const elements = slide.elements.map(el => {
        if (!elIdList.includes(el.id)) return el
        if (hasLineConnectionChanges(el, propNames)) connectionsChanged = true
        return { ...el, ...props }
      })
      // 面板主动改变线条位置时解除外部绑定；随动产生的坐标由整批提交入口处理。
      const nextElements = 'left' in props || 'top' in props
        ? detachMovedLineConnections(elements as PPTElement[], slide.elements) : elements as PPTElement[]
      this.slides[slideIndex].elements = connectionsChanged ? resolveLineConnections(nextElements) : nextElements
    },
  
    removeElementProps(data: RemovePropData) {
      const { id, propName } = data
      const propsNames = typeof propName === 'string' ? [propName] : propName
  
      if (isEditingMaster()) {
        let connectionsChanged = false
        const elements = this.masterElements.map(el => {
          if (el.id !== id) return el
          if (hasLineConnectionChanges(el, propsNames)) connectionsChanged = true
          return omit(el, propsNames)
        })
        this.setEditingMasterElements(connectionsChanged ? resolveLineConnections(elements as PPTElement[]) : elements as PPTElement[])
        return
      }

      const slideIndex = this.slideIndex
      const slide = this.slides[slideIndex]
      let connectionsChanged = false
      const elements = slide.elements.map(el => {
        if (el.id !== id) return el
        if (hasLineConnectionChanges(el, propsNames)) connectionsChanged = true
        return omit(el, propsNames)
      })
      this.slides[slideIndex].elements = connectionsChanged ? resolveLineConnections(elements as PPTElement[]) : elements as PPTElement[]
    },
  },
})
