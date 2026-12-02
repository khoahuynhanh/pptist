import { defineStore, getActivePinia } from 'pinia'
import { omit } from 'lodash'
import type { Slide, SlideTheme, PPTElement, PPTAnimation, SlideTemplate } from '@/types/slides'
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
  masterElements: PPTElement[]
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

export const useSlidesStore = defineStore('slides', {
  state: (): SlidesState => ({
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
    masterElements: [], // Slide Master（母版）元素：显示在所有未 ẩn母版的页面之下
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
  }),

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
      this.slides = slides.map(slide => ({ ...slide, elements: resolveLineConnections(slide.elements) }))
      if (themeProps) this.setTheme(themeProps)
    },
  
    setTemplates(templates: SlideTemplate[]) {
      this.templates = templates
    },

    setMasterElements(elements: PPTElement[]) {
      this.masterElements = elements
    },
  
    addSlide(slide: Slide | Slide[]) {
      const slides = Array.isArray(slide) ? slide : [slide]
      for (const slide of slides) {
        if (slide.sectionTag) delete slide.sectionTag
        slide.elements = resolveLineConnections(slide.elements)
      }

      const addIndex = this.slideIndex + 1
      this.slides.splice(addIndex, 0, ...slides)
      this.slideIndex = addIndex
    },
  
    updateSlide(props: Partial<Slide>, slideId?: string) {
      // Chế độ master: trường elements thuộc về masterElements, không thuộc slide.
      // Ghi elements vào master (qua setMasterElements + resolveLineConnections);
      // các trường còn lại (nếu có) vẫn áp cho slide như cũ.
      if (isEditingMaster() && props.elements) {
        this.setMasterElements(resolveLineConnections(props.elements))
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
        this.masterElements = resolveLineConnections(newEls)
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
        this.masterElements = resolveLineConnections(newEls)
        return
      }
      const currentSlideEls = this.slides[this.slideIndex].elements
      const newEls = currentSlideEls.filter(item => !elementIdList.includes(item.id))
      this.slides[this.slideIndex].elements = resolveLineConnections(newEls)
    },
  
    updateElement(data: UpdateElementData) {
      const { id, props, slideId } = data
      const elIdList = typeof id === 'string' ? [id] : id

      // Chế độ master: bỏ qua slideId, thao tác trên masterElements.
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
        this.masterElements = connectionsChanged ? resolveLineConnections(nextElements) : nextElements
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
        this.masterElements = connectionsChanged ? resolveLineConnections(elements as PPTElement[]) : elements as PPTElement[]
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
