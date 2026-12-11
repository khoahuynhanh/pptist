import { Plugin, PluginKey } from 'prosemirror-state'
import { Decoration, DecorationSet } from 'prosemirror-view'

// Giu vet boi den vung chon khi editor mat focus (bam vao o co chu/font tren
// toolbar thi trinh duyet xoa vet chon, user khong biet dang chon doan nao).
// Plugin ghi nho vung chon khong rong gan nhat trong luc dang focus; khi
// blur thi ve decoration gia lap vet chon tren vung do, focus lai thi go.
// Component ben ngoai gui meta 'clear' khi phan tu bi bo chon de khong sot
// vet den tren slide.
export const blurSelectionKey = new PluginKey<BlurSelectionState>('blurSelectionHighlight')

interface BlurSelectionState {
  blurred: boolean
  from: number
  to: number
}

export const blurSelectionPlugin = () => new Plugin<BlurSelectionState>({
  key: blurSelectionKey,
  state: {
    init: () => ({ blurred: false, from: 0, to: 0 }),
    apply(tr, value) {
      let { blurred, from, to } = value
      if (tr.docChanged && from !== to) {
        from = tr.mapping.map(from, 1)
        to = tr.mapping.map(to, -1)
      }
      // Chi cap nhat vung ghi nho khi transaction that su doi vung chon
      // (quet chon, bam dat con tro, go phim). Transaction meta blur/focus
      // khong doi vung chon nen vung cu duoc giu de ve vet khi mat focus.
      if (tr.selectionSet) {
        from = tr.selection.from
        to = tr.selection.to
      }
      const meta = tr.getMeta(blurSelectionKey) as { type: 'blur' | 'focus' | 'clear' } | undefined
      if (meta?.type === 'blur') blurred = true
      if (meta?.type === 'focus' || meta?.type === 'clear') blurred = false
      return { blurred, from, to }
    },
  },
  props: {
    decorations(state) {
      const s = blurSelectionKey.getState(state)
      if (!s || s.from === s.to) return null
      const size = state.doc.content.size
      const from = Math.min(s.from, size)
      const to = Math.min(s.to, size)
      if (from >= to) return null
      return DecorationSet.create(state.doc, [
        Decoration.inline(from, to, { class: 'blur-selection-highlight' }),
      ])
    },
    handleDOMEvents: {
      blur(view) {
        view.dispatch(view.state.tr.setMeta(blurSelectionKey, { type: 'blur' }))
        return false
      },
      focus(view) {
        view.dispatch(view.state.tr.setMeta(blurSelectionKey, { type: 'focus' }))
        return false
      },
    },
  },
})
