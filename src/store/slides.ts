import { defineStore, getActivePinia } from 'pinia'
import { nanoid } from 'nanoid'
import { omit } from 'lodash'
import type { Master, Slide, SlideTheme, PPTElement, PPTAnimation, SlideTemplate } from '@/types/slides'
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
  defaultMasterId: string
  editingMasterId: string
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

const cloneElements = (elements: PPTElement[]): PPTElement[] => {
  return JSON.parse(JSON.stringify(elements || []))
}

export const useSlidesStore = defineStore('slides', {
  state: (): SlidesState => {
    // Deck mới luôn có sẵn 1 master trống để slide mới có master mặc định áp vào.
    const firstMasterId = nanoid(10)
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
      masters: [{ id: firstMasterId, name: 'Master 1', elements: [] }], // Danh sách Slide Master
      defaultMasterId: firstMasterId, // Master mặc định áp cho slide mới / slide chưa chọn master
      editingMasterId: firstMasterId, // Master đang được sửa ở chế độ master
      templates: [
        { name: 'Sơn hà ánh đỏ', id: 'template_1', cover: './imgs/template_1.webp', origin: 'Chính thức' },
        { name: 'Nhịp điệu xanh đô thị', id: 'template_2', cover: './imgs/template_2.webp', origin: 'Chính thức' },
        { name: 'Hình học thông minh', id: 'template_3', cover: './imgs/template_3.webp', origin: 'Chính thức' },
        { name: 'Ánh sáng dịu Morandi', id: 'template_4', cover: './imgs/template_4.webp', origin: 'Chính thức' },
        { name: 'Xanh lá giản dị', id: 'template_5', cover: './imgs/template_5.webp', origin: 'Cộng đồng đóng góp + chính thức hoàn thiện chuyên sâu' },
        { name: 'Hoài cổ tông ấm', id: 'template_6', cover: './imgs/template_6.webp', origin: 'Cộng đồng đóng góp + chính thức hoàn thiện chuyên sâu' },
        { name: 'Trầm lắng sâu sắc', id: 'template_7', cover: './imgs/template_7.webp', origin: 'Cộng đồng đóng góp + chính thức hoàn thiện chuyên sâu' },
        { name: 'Xanh nhạt tươi mát', id: 'template_8', cover: './imgs/template_8.webp', origin: 'Cộng đồng đóng góp + chính thức hoàn thiện chuyên sâu' },
      ], // 模板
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

    // Master đang sửa (theo editingMasterId, fallback về master mặc định rồi master đầu tiên).
    editingMaster(state) {
      return state.masters.find(master => master.id === state.editingMasterId)
        || state.masters.find(master => master.id === state.defaultMasterId)
        || state.masters[0]
    },

    // Master mặc định (fallback về master đầu tiên khi default không còn tồn tại).
    defaultMaster(state) {
      return state.masters.find(master => master.id === state.defaultMasterId) || state.masters[0]
    },

    // Tương thích ngược: phần tử của master ĐANG SỬA. Các code cũ (kể cả
    // getter ở main.ts) đọc masterElements vẫn chạy được mà không cần sửa;
    // ghi thì đi qua setMasterElements / setEditingMasterElements.
    // Đây là getter (chỉ đọc) — không gán trực tiếp this.masterElements.
    masterElements(state): PPTElement[] {
      const editing = state.masters.find(master => master.id === state.editingMasterId)
        || state.masters.find(master => master.id === state.defaultMasterId)
        || state.masters[0]
      return editing ? editing.elements : []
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
        // Slide chưa chọn master thì áp master mặc định (nếu có).
        const withMaster = !slide.masterId && this.defaultMasterId && this.masters.some(master => master.id === this.defaultMasterId)
          ? { ...slide, masterId: this.defaultMasterId }
          : slide
        return { ...withMaster, elements: resolveLineConnections(withMaster.elements) }
      })
      if (themeProps) this.setTheme(themeProps)
    },
  
    setTemplates(templates: SlideTemplate[]) {
      this.templates = templates
    },

    // Ghi toàn bộ phần tử vào master ĐANG SỬA (fallback về master mặc định).
    // Chưa có master nào thì tạo 1 master mới chứa các phần tử này.
    setEditingMasterElements(elements: PPTElement[]) {
      const target = this.editingMaster || this.defaultMaster
      if (!target) {
        const id = nanoid(10)
        this.masters = [{ id, name: 'Master 1', elements }]
        this.defaultMasterId = id
        this.editingMasterId = id
        return
      }
      const index = this.masters.findIndex(master => master.id === target.id)
      if (index === -1) return
      this.masters.splice(index, 1, { ...target, elements })
    },

    // Tương thích ngược với code cũ: ghi phần tử vào master đang sửa.
    setMasterElements(elements: PPTElement[]) {
      this.setEditingMasterElements(elements)
    },

    // Khôi phục toàn bộ danh sách master (dùng khi nạp deck / hoàn tác).
    // defaultMasterId không hợp lệ thì về master đầu tiên; masters rỗng thì
    // default và editing đều về rỗng.
    setMasters(masters: Master[], defaultMasterId?: string) {
      const seen = new Set<string>()
      const list: Master[] = []
      for (const [index, raw] of (Array.isArray(masters) ? masters : []).entries()) {
        const id = typeof raw?.id === 'string' && raw.id ? raw.id : nanoid(10)
        if (seen.has(id)) continue
        seen.add(id)
        list.push({
          id,
          name: typeof raw?.name === 'string' && raw.name.trim() ? raw.name : `Master ${index + 1}`,
          elements: Array.isArray(raw?.elements) ? raw.elements : [],
        })
      }
      this.masters = list
      this.defaultMasterId = defaultMasterId && list.some(master => master.id === defaultMasterId)
        ? defaultMasterId
        : list[0]?.id || ''
      this.editingMasterId = list.some(master => master.id === this.editingMasterId)
        ? this.editingMasterId
        : this.defaultMasterId
    },

    // Tạo master trống tên "Master N", chuyển sang sửa nó ngay. Trả về id mới.
    addMaster(): string {
      const id = nanoid(10)
      this.masters.push({ id, name: nextMasterName(this.masters), elements: [] })
      this.editingMasterId = id
      return id
    },

    // Nhân bản 1 master (sao chép sâu phần tử), chuyển sang sửa bản sao. Trả về id mới, '' nếu không tìm thấy.
    duplicateMaster(id: string): string {
      const source = this.masters.find(master => master.id === id)
      if (!source) return ''
      const newId = nanoid(10)
      let name = `${source.name} (bản sao)`
      let n = 2
      while (this.masters.some(master => master.name === name)) {
        name = `${source.name} (bản sao ${n})`
        n++
      }
      this.masters.push({ id: newId, name, elements: cloneElements(source.elements) })
      this.editingMasterId = newId
      return newId
    },

    // Đổi tên master; tên rỗng (sau trim) thì bỏ qua.
    renameMaster(id: string, name: string) {
      const trimmed = (name || '').trim()
      if (!trimmed) return
      const master = this.masters.find(master => master.id === id)
      if (master) master.name = trimmed
    },

    // Xóa master. Từ chối (trả về false) khi chỉ còn 1 master hoặc không tìm thấy.
    // Xóa master mặc định thì default chuyển sang master còn lại đầu tiên;
    // xóa master đang sửa thì editing chuyển sang master mặc định mới.
    deleteMaster(id: string): boolean {
      if (this.masters.length <= 1) return false
      const index = this.masters.findIndex(master => master.id === id)
      if (index === -1) return false
      const wasDefault = id === this.defaultMasterId
      const wasEditing = id === this.editingMasterId
      this.masters.splice(index, 1)
      if (wasDefault) this.defaultMasterId = this.masters[0].id
      if (wasEditing) this.editingMasterId = this.defaultMasterId
      return true
    },

    setDefaultMaster(id: string) {
      if (this.masters.some(master => master.id === id)) this.defaultMasterId = id
    },

    // Chuyển master đang sửa; truyền '' để xóa lựa chọn (khi không còn master nào).
    setEditingMaster(id: string) {
      if (!id) {
        this.editingMasterId = ''
        return
      }
      if (this.masters.some(master => master.id === id)) this.editingMasterId = id
    },

    // Áp 1 master cho các slide chỉ định. Trả về false khi master không tồn tại.
    applyMasterToSlides(slideIds: string[], masterId: string): boolean {
      if (!this.masters.some(master => master.id === masterId)) return false
      const ids = new Set(slideIds)
      for (const slide of this.slides) {
        if (ids.has(slide.id)) slide.masterId = masterId
      }
      return true
    },

    // Về deck mới: đúng 1 slide trắng trống (nền trắng, không có phần tử nào),
    // masterId = master mặc định nếu đã có master. Không động vào danh sách master.
    // Dùng trong luồng khởi động (chưa có draft) và nút "Bài mới".
    resetToSingleBlankSlide() {
      const blankSlide: Slide = {
        id: nanoid(10),
        elements: [],
        background: {
          type: 'solid',
          color: '#fff',
        },
        ...(this.defaultMasterId ? { masterId: this.defaultMasterId } : {}),
      }
      this.setSlides([blankSlide])
      this.updateSlideIndex(0)
    },
  
    addSlide(slide: Slide | Slide[]) {
      const slides = Array.isArray(slide) ? slide : [slide]
      for (const slide of slides) {
        if (slide.sectionTag) delete slide.sectionTag
        // Slide mới chưa chọn master thì áp master mặc định.
        if (!slide.masterId && this.defaultMasterId && this.masters.some(master => master.id === this.defaultMasterId)) {
          slide.masterId = this.defaultMasterId
        }
        slide.elements = resolveLineConnections(slide.elements)
      }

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
