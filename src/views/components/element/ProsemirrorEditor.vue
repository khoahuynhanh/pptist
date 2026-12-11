<template>
  <div 
    class="prosemirror-editor" 
    :class="{ 'format-painter': textFormatPainter }"
    ref="editorViewRef"
    @mousedown="$event => emit('mousedown', $event)"
  ></div>
</template>

<script lang="ts" setup>
import { computed, onMounted, onUnmounted, useTemplateRef, watch } from 'vue'
import { debounce } from 'lodash'
import { storeToRefs } from 'pinia'
import { useKeyboardStore, useMainStore, useSlidesStore } from '@/store'
import useHistorySnapshot from '@/hooks/useHistorySnapshot'
import type { EditorView } from 'prosemirror-view'
import { TextSelection } from 'prosemirror-state'
import { toggleMark, wrapIn, lift } from 'prosemirror-commands'
import type { Mark } from 'prosemirror-model'
import { initProsemirrorEditor, createDocument } from '@/utils/prosemirror'
import { blurSelectionKey } from '@/utils/prosemirror/plugins/blurSelection'
import { isActiveOfParentNodeType, findNodesWithSameMark, getTextAttrs, autoSelectAll, addMark, markActive, getFontsize, getWordRangeAt } from '@/utils/prosemirror/utils'
import emitter, { EmitterEvents, type RichTextAction, type RichTextCommand } from '@/utils/emitter'
import { alignmentCommand } from '@/utils/prosemirror/commands/setTextAlign'
import { indentCommand, textIndentCommand } from '@/utils/prosemirror/commands/setTextIndent'
import { toggleList } from '@/utils/prosemirror/commands/toggleList'
import { setListStyle } from '@/utils/prosemirror/commands/setListStyle'
import { replaceText } from '@/utils/prosemirror/commands/replaceText'
import type { TextFormatPainterKeys } from '@/types/edit'
import message from '@/utils/message'
import { isFontLoaded } from '@/utils/font'
import { KEYS } from '@/configs/hotkey'

const props = withDefaults(defineProps<{
  elementId: string
  defaultColor: string
  defaultFontName: string
  value: string
  editable?: boolean
  autoFocus?: boolean
}>(), {
  editable: false,
  autoFocus: false,
})

const emit = defineEmits<{
  (event: 'update', payload: { value: string; ignore: boolean }): void
  (event: 'focus'): void
  (event: 'blur'): void
  (event: 'mousedown', payload: MouseEvent): void
}>()

const mainStore = useMainStore()
const { handleElementId, textFormatPainter, richTextAttrs, activeElementIdList } = storeToRefs(mainStore)
const { ctrlOrShiftKeyActive } = storeToRefs(useKeyboardStore())

const editorViewRef = useTemplateRef<HTMLElement>('editorViewRef')
let editorView: EditorView

// 富文本的各种交互事件监听：
// 聚焦时取消全局快捷键事件
// 输入文字时同步数据到vuex
// 点击鼠标和键盘时同步富文本状态到工具栏
const handleInput = debounce(function(isHanldeHistory = false) {
  if (props.value.replace(/ style=\"\"/g, '') === editorView.dom.innerHTML.replace(/ style=\"\"/g, '')) return
  emit('update', {
    value: editorView.dom.innerHTML,
    ignore: isHanldeHistory,
  })
}, 300, { trailing: true })

// Vet boi den vung chon khi editor mat focus do plugin blurSelection ve;
// bo chon phan tu (bam cho khac) thi gui meta clear de go vet, tranh sot
// vet den tren slide.
let clearBlurSelectionTimer: ReturnType<typeof setTimeout> | null = null
watch(activeElementIdList, list => {
  if (list.includes(props.elementId)) {
    if (clearBlurSelectionTimer) clearTimeout(clearBlurSelectionTimer)
    clearBlurSelectionTimer = null
    return
  }
  if (clearBlurSelectionTimer) clearTimeout(clearBlurSelectionTimer)
  clearBlurSelectionTimer = setTimeout(() => {
    if (editorView && !activeElementIdList.value.includes(props.elementId)) {
      editorView.dispatch(editorView.state.tr.setMeta(blurSelectionKey, { type: 'clear' }))
    }
  }, 300)
})

const handleFocus = () => {
  // Focus lai thi go vet gia lap vung chon (plugin blurSelection)
  if (editorView) editorView.dispatch(editorView.state.tr.setMeta(blurSelectionKey, { type: 'focus' }))
  // 多选且按下了ctrl或shift键时，不禁用全局快捷键
  if (!ctrlOrShiftKeyActive.value || activeElementIdList.value.length <= 1) {
    mainStore.setDisableHotkeysState(true)
  }
  emit('focus')
}

const handleBlur = () => {
  // Flush nội dung đang chờ (debounce 300ms) về store NGAY khi blur, để
  // Ctrl+Z bấm ngay sau đó hoàn tác đúng chữ vừa gõ, thay vì để handleInput
  // chạy muộn sau undo rồi emit lại chữ (chữ "hồi sinh", phải Undo lần 2).
  // Gọi lại với ignore=false TRƯỚC khi flush: lodash flush dùng args của
  // lần gọi cuối — lần cuối có thể là Ctrl+Z lúc đang gõ (isHanldeHistory=
  // true, từ history nội bộ của ProseMirror) thì emit sẽ mang ignore=true
  // và bỏ qua snapshot, chữ về store nhưng không có bước hoàn tác.
  // handleInput(false) chỉ re-arm debounce rồi flush chạy ngay; nếu DOM
  // bằng props.value thì hàm tự return nên không emit thừa.
  handleInput(false)
  handleInput.flush()
  mainStore.setDisableHotkeysState(false)
  // Mat focus (bam len toolbar) thi ve vet gia lap vung chon de user
  // van thay dang chon doan nao (plugin blurSelection ghi nho vung chon)
  if (editorView) editorView.dispatch(editorView.state.tr.setMeta(blurSelectionKey, { type: 'blur' }))
  emit('blur')
}

const slidesStore = useSlidesStore()
const { undo: globalHistoryUndo, redo: globalHistoryRedo } = useHistorySnapshot()

// Chọn lại element sau undo/redo toàn cục (chỉ khi element vẫn còn trên slide).
const reselectAfterGlobalHistory = () => {
  const exists = slidesStore.slides.some(slide => slide.elements.some(el => el.id === props.elementId))
  if (exists) mainStore.setHandleElementId(props.elementId)
}

const globalUndo = async () => {
  await globalHistoryUndo()
  reselectAfterGlobalHistory()
}

const globalRedo = async () => {
  await globalHistoryRedo()
  reselectAfterGlobalHistory()
}

const handleClick = debounce(function() {
  const attrs = getTextAttrs(editorView, {
    color: props.defaultColor,
    fontname: props.defaultFontName,
  })
  mainStore.setRichtextAttrs(attrs)
}, 30, { trailing: true })

const handleKeydown = (editorView: EditorView, e: KeyboardEvent) => {
  const { ctrlKey, shiftKey, metaKey } = e
  const ctrlActive = ctrlKey || shiftKey || metaKey
  const key = e.key.toUpperCase()
  
  const isHanldeHistory = ctrlActive && (key === KEYS.Z || key === KEYS.Y)

  handleInput(isHanldeHistory)
  handleClick()
}

// 将富文本内容同步到DOM
const textContent = computed(() => props.value)
watch(textContent, () => {
  if (!editorView) return
  // Chỉ bỏ qua khi DOM đã bằng nội dung mới (echo lần gõ của chính mình).
  // Trước đây editor đang focus thì bỏ qua MỌI lần thay doc — sau Undo,
  // editor đang focus giữ nguyên DOM cũ (vẫn đậm/đỏ) rồi lúc blur còn emit
  // lại nội dung cũ, làm sống lại thay đổi vừa hoàn tác. Nội dung khác DOM
  // thì thay doc kể cả khi đang focus (Undo/setSlides từ bên ngoài).
  if (editorView.dom.innerHTML.replace(/ style=""/g, '') === textContent.value.replace(/ style=""/g, '')) return

  const { doc, selection } = editorView.state
  // Giữ lại vùng chọn qua lần thay toàn bộ doc: replaceRangeWith map mọi vị
  // trí trong vùng bị thay về cuối doc (StepMap gộp các vị trí trong vùng
  // replace về biên), nên selection 1..10 sẽ collapse thành cursor cuối doc;
  // sau đó lệnh fontsize thấy selection rỗng -> autoSelectAll -> áp cả hộp.
  // Doc mới thường cùng nội dung nên vị trí cũ vẫn đúng, chỉ cần clamp
  // vào doc mới (không dùng tr.mapping vì nó chính là thứ làm collapse).
  const { from: oldFrom, to: oldTo } = selection
  const tr = editorView.state.tr
  tr.setMeta('addToHistory', false)
  tr.replaceRangeWith(0, doc.content.size, createDocument(textContent.value))
  const newSize = tr.doc.content.size
  const clamp = (pos: number) => Math.max(0, Math.min(pos, newSize))
  tr.setSelection(TextSelection.create(tr.doc, clamp(oldFrom), clamp(oldTo)))
  editorView.dispatch(tr)
})

// 打开/关闭编辑器的编辑模式
watch(() => props.editable, () => {
  editorView.setProps({ editable: () => props.editable })
})

// 暴露 focus 方法
const focus = () => editorView.focus()

// Double-click lên vùng phủ ngoài editor (VD drag-handler 10px trên/dưới
// hộp chữ trong TextElement) không tới được ProseMirror nên hộp chữ ngắn
// không vào được chế độ sửa: focus + đặt vùng chọn đúng từ tại điểm click,
// mô phỏng hành vi double-click mặc định của trình duyệt trên
// contenteditable (chọn từ thì bôi từ, bấm trúng dấu câu/khoảng trắng thì
// chỉ đặt con trỏ). Dùng posAtCoords để đổi tọa độ chuột thành vị trí
// trong doc; bấm hơi lệch khỏi chữ thì lấy vị trí gần nhất.
const focusAtPoint = (clientX: number, clientY: number) => {
  if (!editorView) return
  editorView.focus()
  const coords = editorView.posAtCoords({ left: clientX, top: clientY })
  if (!coords) return
  const { pos } = coords
  const $pos = editorView.state.doc.resolve(pos)
  const block = $pos.parent
  if (!block.isTextblock) {
    editorView.dispatch(editorView.state.tr.setSelection(TextSelection.create(editorView.state.doc, pos, pos)))
    return
  }
  const blockStart = $pos.start($pos.depth)
  const text = block.textContent
  const offset = Math.max(0, Math.min(pos - blockStart, text.length))
  const word = getWordRangeAt(text, offset)
  const from = word ? blockStart + word.from : pos
  const to = word ? blockStart + word.to : pos
  editorView.dispatch(editorView.state.tr.setSelection(TextSelection.create(editorView.state.doc, from, to)))
}

defineExpose({ focus, focusAtPoint })

// 执行富文本命令（可以是一个或多个）
// 部分命令在执行前先判断当前选区是否为空，如果选区为空先进行全选操作
const execCommand = ({ target, action }: RichTextCommand) => {
  if (!target && handleElementId.value !== props.elementId) return
  if (target && target !== props.elementId) return

  const actions = ('command' in action) ? [action] : action

  for (const item of actions) {
    if (item.command === 'fontname' && item.value !== undefined) {
      const mark = editorView.state.schema.marks.fontname.create({ fontname: item.value })
      autoSelectAll(editorView)
      addMark(editorView, mark)

      if (item.value && !isFontLoaded(item.value)) {
        message.warning('Font chữ cần chờ tải xong mới áp dụng được, vui lòng đợi chút')
      }
    }
    else if (item.command === 'fontsize' && item.value) {
      const mark = editorView.state.schema.marks.fontsize.create({ fontsize: item.value })
      autoSelectAll(editorView)
      addMark(editorView, mark)
      setListStyle(editorView, { key: 'fontsize', value: item.value })
    }
    else if (item.command === 'fontsize-add') {
      const step = item.value ? +item.value : 2
      autoSelectAll(editorView)
      const fontsize = getFontsize(editorView) + step + 'px'
      const mark = editorView.state.schema.marks.fontsize.create({ fontsize })
      addMark(editorView, mark)
      setListStyle(editorView, { key: 'fontsize', value: fontsize })
    }
    else if (item.command === 'fontsize-reduce') {
      const step = item.value ? +item.value : 2
      autoSelectAll(editorView)
      let fontsize = getFontsize(editorView) - step
      if (fontsize < 12) fontsize = 12
      const mark = editorView.state.schema.marks.fontsize.create({ fontsize: fontsize + 'px' })
      addMark(editorView, mark)
      setListStyle(editorView, { key: 'fontsize', value: fontsize + 'px' })
    }
    else if (item.command === 'color' && item.value) {
      const mark = editorView.state.schema.marks.forecolor.create({ color: item.value })
      autoSelectAll(editorView)
      addMark(editorView, mark)
      setListStyle(editorView, { key: 'color', value: item.value })
    }
    else if (item.command === 'backcolor' && item.value) {
      const mark = editorView.state.schema.marks.backcolor.create({ backcolor: item.value })
      autoSelectAll(editorView)
      addMark(editorView, mark)
    }
    else if (item.command === 'bold') {
      autoSelectAll(editorView)
      toggleMark(editorView.state.schema.marks.strong)(editorView.state, editorView.dispatch)
    }
    else if (item.command === 'em') {
      autoSelectAll(editorView)
      toggleMark(editorView.state.schema.marks.em)(editorView.state, editorView.dispatch)
    }
    else if (item.command === 'underline') {
      autoSelectAll(editorView)
      toggleMark(editorView.state.schema.marks.underline)(editorView.state, editorView.dispatch)
    }
    else if (item.command === 'strikethrough') {
      autoSelectAll(editorView)
      toggleMark(editorView.state.schema.marks.strikethrough)(editorView.state, editorView.dispatch)
    }
    else if (item.command === 'subscript') {
      toggleMark(editorView.state.schema.marks.subscript)(editorView.state, editorView.dispatch)
    }
    else if (item.command === 'superscript') {
      toggleMark(editorView.state.schema.marks.superscript)(editorView.state, editorView.dispatch)
    }
    else if (item.command === 'uppercase') {
      // Viết hoa toàn bộ chữ trong vùng chọn; nếu không có vùng chọn thì
      // viết hoa toàn bộ hộp chữ (autoSelectAll). Đổi nội dung chữ thật
      // (không phải CSS text-transform) nên xuất PPTX cũng ra chữ in hoa,
      // và đi qua handleInput() bên dưới nên có trong lịch sử hoàn tác.
      autoSelectAll(editorView)
      const { state } = editorView
      const { $from, $to } = state.selection
      const ranges: { from: number; to: number; text: string; marks: readonly Mark[] }[] = []
      state.doc.nodesBetween($from.pos, $to.pos, (node, pos) => {
        if (node.isText) {
          const from = Math.max(pos, $from.pos)
          const to = Math.min(pos + node.nodeSize, $to.pos)
          if (from < to) {
            ranges.push({
              from,
              to,
              text: (node.text || '').slice(from - pos, to - pos),
              marks: node.marks,
            })
          }
        }
      })
      // Thay từ cuối lên đầu để vị trí các đoạn trước không bị lệch
      // (toUpperCase của JS giữ đúng dấu tiếng Việt: đ→Đ, à→À, ố→Ố...)
      const tr = state.tr
      for (let i = ranges.length - 1; i >= 0; i--) {
        const range = ranges[i]
        const upper = range.text.toUpperCase()
        if (upper !== range.text) {
          tr.replaceWith(range.from, range.to, state.schema.text(upper, range.marks))
        }
      }
      editorView.dispatch(tr)
    }
    else if (item.command === 'lowercase') {
      // Viết thường toàn bộ chữ trong vùng chọn; nếu không có vùng chọn thì
      // viết thường toàn bộ hộp chữ (autoSelectAll). Đổi nội dung chữ thật
      // (không phải CSS text-transform) nên xuất PPTX cũng ra chữ thường,
      // và đi qua handleInput() bên dưới nên có trong lịch sử hoàn tác.
      autoSelectAll(editorView)
      const { state } = editorView
      const { $from, $to } = state.selection
      const ranges: { from: number; to: number; text: string; marks: readonly Mark[] }[] = []
      state.doc.nodesBetween($from.pos, $to.pos, (node, pos) => {
        if (node.isText) {
          const from = Math.max(pos, $from.pos)
          const to = Math.min(pos + node.nodeSize, $to.pos)
          if (from < to) {
            ranges.push({
              from,
              to,
              text: (node.text || '').slice(from - pos, to - pos),
              marks: node.marks,
            })
          }
        }
      })
      // Thay từ cuối lên đầu để vị trí các đoạn trước không bị lệch
      // (toLowerCase của JS giữ đúng dấu tiếng Việt: Đ→đ, À→à, Ố→ố...)
      const tr = state.tr
      for (let i = ranges.length - 1; i >= 0; i--) {
        const range = ranges[i]
        const lower = range.text.toLowerCase()
        if (lower !== range.text) {
          tr.replaceWith(range.from, range.to, state.schema.text(lower, range.marks))
        }
      }
      editorView.dispatch(tr)
    }
    else if (item.command === 'blockquote') {
      const isBlockquote = isActiveOfParentNodeType('blockquote', editorView.state)
      if (isBlockquote) lift(editorView.state, editorView.dispatch)
      else wrapIn(editorView.state.schema.nodes.blockquote)(editorView.state, editorView.dispatch)
    }
    else if (item.command === 'code') {
      toggleMark(editorView.state.schema.marks.code)(editorView.state, editorView.dispatch)
    }
    else if (item.command === 'align' && item.value) {
      alignmentCommand(editorView, item.value)
    }
    else if (item.command === 'indent' && item.value) {
      indentCommand(editorView, +item.value)
    }
    else if (item.command === 'textIndent' && item.value) {
      textIndentCommand(editorView, +item.value)
    }
    else if (item.command === 'bulletList') {
      const listStyleType = item.value || ''
      const { bullet_list: bulletList, list_item: listItem } = editorView.state.schema.nodes
      const textStyle = {
        color: richTextAttrs.value.color,
        fontsize: richTextAttrs.value.fontsize
      }
      toggleList(bulletList, listItem, listStyleType, textStyle)(editorView.state, editorView.dispatch)
    }
    else if (item.command === 'orderedList') {
      const listStyleType = item.value || ''
      const { ordered_list: orderedList, list_item: listItem } = editorView.state.schema.nodes
      const textStyle = {
        color: richTextAttrs.value.color,
        fontsize: richTextAttrs.value.fontsize
      }
      toggleList(orderedList, listItem, listStyleType, textStyle)(editorView.state, editorView.dispatch)
    }
    else if (item.command === 'clear') {
      autoSelectAll(editorView)
      const { $from, $to } = editorView.state.selection
      editorView.dispatch(editorView.state.tr.removeMark($from.pos, $to.pos))
      setListStyle(editorView, [
        { key: 'fontsize', value: '' },
        { key: 'color', value: '' },
      ])
    }
    else if (item.command === 'link') {
      const markType = editorView.state.schema.marks.link
      const { from, to } = editorView.state.selection
      const result = findNodesWithSameMark(editorView.state.doc, from, to, markType)
      if (result) {
        if (item.value) {
          const mark = editorView.state.schema.marks.link.create({ href: item.value, title: item.value })
          addMark(editorView, mark, { from: result.from.pos, to: result.to.pos + 1 })
        }
        else editorView.dispatch(editorView.state.tr.removeMark(result.from.pos, result.to.pos + 1, markType))
      }
      else if (markActive(editorView.state, markType)) {
        if (item.value) {
          const mark = editorView.state.schema.marks.link.create({ href: item.value, title: item.value })
          addMark(editorView, mark)
        }
        else toggleMark(markType)(editorView.state, editorView.dispatch)
      }
      else if (item.value) {
        autoSelectAll(editorView)
        toggleMark(markType, { href: item.value, title: item.value })(editorView.state, editorView.dispatch)
      }
    }
    else if (item.command === 'insert' && item.value) {
      editorView.dispatch(editorView.state.tr.insertText(item.value))
    }
    else if (item.command === 'replace' && item.value) {
      replaceText(editorView, item.value)
    }
  }

  editorView.focus()
  // Đồng bộ về store NGAY sau lệnh (flush handleInput) thay vì chờ debounce
  // 300ms: khi lệnh áp cho nhiều hộp (panel chọn nhiều), mỗi editor đồng bộ
  // lệch nhau đúng 1 nhịp debounce thì snapshot chung cũng tách làm 2 (mỗi
  // hộp 1 bước hoàn tác). Flush ngay thì mọi hộp cùng về store trong 1 tick,
  // debounce snapshot chung gộp thành đúng 1 snapshot.
  handleInput()
  handleInput.flush()
  handleClick()
}

// 鼠标抬起时，执行格式刷命令
const handleMouseup = () => {
  if (!textFormatPainter.value) return
  const { keep, ...newProps } = textFormatPainter.value

  const actions: RichTextAction[] = [{ command: 'clear' }]
  for (const key of Object.keys(newProps) as TextFormatPainterKeys[]) {
    const command = key
    const value = textFormatPainter.value[key]
    if (value === true) actions.push({ command })
    else if (value) actions.push({ command, value })
  }
  execCommand({ action: actions })
  if (!keep) mainStore.setTextFormatPainter(null)
}

// Prosemirror编辑器的初始化和卸载
onMounted(() => {
  editorView = initProsemirrorEditor((editorViewRef.value as Element), textContent.value, {
    handleDOMEvents: {
      focus: handleFocus,
      blur: handleBlur,
      keydown: handleKeydown,
      click: handleClick,
      mouseup: handleMouseup,
    },
    editable: () => props.editable,
  }, {
    onUndoExhausted: globalUndo,
    onRedoExhausted: globalRedo,
  })
  if (props.autoFocus) editorView.focus()
})
onUnmounted(() => {
  editorView && editorView.destroy()
})

const syncAttrsToStore = () => {
  if (handleElementId.value !== props.elementId) return
  handleClick()
}

emitter.on(EmitterEvents.RICH_TEXT_COMMAND, execCommand)
emitter.on(EmitterEvents.SYNC_RICH_TEXT_ATTRS_TO_STORE, syncAttrsToStore)
onUnmounted(() => {
  emitter.off(EmitterEvents.RICH_TEXT_COMMAND, execCommand)
  emitter.off(EmitterEvents.SYNC_RICH_TEXT_ATTRS_TO_STORE, syncAttrsToStore)
})
</script>

<style lang="scss" scoped>
.prosemirror-editor {
  cursor: text;

  // Vet gia lap vung chon khi editor mat focus (xem showBlurSelection)
  :deep(.blur-selection-highlight) {
    background: rgba(26, 115, 232, 0.45) !important;
  }
  :deep(.blur-selection-highlight *) {
    background: transparent !important;
  }

  &.format-painter {
    cursor: url(data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMjYiIGhlaWdodD0iMTYiIGZpbGw9Im5vbmUiIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyI+PHBhdGggZD0iTTcuMzUuMDEybC0uMDY2Ljk5OGE1LjI3MSA1LjI3MSAwIDAwLTEuMTg0LjA2IDMuOCAzLjggMCAwMC0uOTMzLjQ3MmMtLjQ0LjM1Ni0uNzgzLjgxMS0uOTk4IDEuMzI0bC4wMTgtLjAzNnY1LjEyaDEuMDR2Ljk4aC0xLjA0bC0uMDAyIDQuMTVjLjE4Ny40MjYuNDYuODEuNzkxIDEuMTE3bC4xNzUuMTUyYy4yOTMuMjA4LjYxNS4zNzMuODkuNDcyLjQxLjA4Mi44My4xMTIgMS4yNDkuMDlsLjA1Ny45OTlhNi4wNjMgNi4wNjMgMCAwMS0xLjU4OC0uMTI5IDQuODM2IDQuODM2IDAgMDEtMS4yNS0uNjQ3IDQuNDYzIDQuNDYzIDAgMDEtLjgzOC0uODgzYy0uMjI0LjMzMi0uNS42NDItLjgyNC45MjdhNC4xMSA0LjExIDAgMDEtMS4zMDUuNjMzQTYuMTI2IDYuMTI2IDAgMDEwIDE1LjkwOWwuMDY4LS45OTdjLjQyNC4wMjYuODUtLjAwMSAxLjIxNy0uMDcuMzM2LS4wOTkuNjUxLS4yNTQuODk0LS40My40My0uMzguNzY1LS44NDcuOTgyLTEuMzY4bC0uMDA1LjAxNFY4LjkzSDIuMTE1di0uOThoMS4wNFYyLjg2MmEzLjc3IDMuNzcgMCAwMC0uNzc0LTEuMTY3bC0uMTY1LS4xNTZhMy4wNjQgMy4wNjQgMCAwMC0uODgtLjQ0OEE1LjA2MiA1LjA2MiAwIDAwLjA2NyAxLjAxTDAgLjAxMmE2LjE0IDYuMTQgMCAwMTEuNTkyLjExYy40NTMuMTM1Ljg3Ny4zNDUgMS4yOS42NS4zLjI2NS41NjUuNTY0Ljc4Ny44OS4yMzMtLjMzMS41Mi0uNjM0Ljg1My0uOTA0YTQuODM1IDQuODM1IDAgMDExLjMtLjY0OEE2LjE1NSA2LjE1NSAwIDAxNy4zNS4wMTJ6IiBmaWxsPSIjMEQwRDBEIi8+PHBhdGggZD0iTTE3LjM1IDE0LjVsNC41LTQuNS02LTZjLTIgMi0zIDItNS41IDIuNS40IDMuMiA0LjgzMyA2LjY2NyA3IDh6bTQuNTg4LTQuNDkzYS4zLjMgMCAwMC40MjQgMGwuNjgtLjY4YTEuNSAxLjUgMCAwMDAtMi4xMjJMMjEuNjkgNS44NTNsMi4wMjUtMS41ODNhMS42MjkgMS42MjkgMCAxMC0yLjI3OS0yLjI5NmwtMS42MDMgMi4wMjItMS4zNTctMS4zNTdhMS41IDEuNSAwIDAwLTIuMTIxIDBsLS42OC42OGEuMy4zIDAgMDAwIC40MjVsNi4yNjMgNi4yNjN6IiBmaWxsPSIjZmZmIi8+PHBhdGggZD0iTTE1Ljg5MiAzLjk2MnMtMS4wMyAxLjIwMi0yLjQ5NCAxLjg5Yy0xLjAwNi40NzQtMi4xOC41ODYtMi43MzQuNjI3LS4yLjAxNS0uMzQ0LjIxLS4yNzYuMzk5LjI5Mi44MiAxLjExMiAyLjggMi42NTggNC4zNDYgMi4xMjYgMi4xMjcgMy42NTggMi45NjggNC4xNDIgMy4yMDMuMS4wNDguMjE0LjAzLjI5OC0uMDQyLjM4Ni0uMzI1IDEuNS0xLjI3NyAyLjIxLTEuOTg2Ljg5Mi0uODg5IDIuMTg3LTIuNDQ3IDIuMTg3LTIuNDQ3bS40NzkuMDU1YS4zLjMgMCAwMS0uNDI0IDBsLTYuMjY0LTYuMjYzYS4zLjMgMCAwMTAtLjQyNWwuNjgtLjY4YTEuNSAxLjUgMCAwMTIuMTIyIDBsMS4zNTcgMS4zNTcgMS42MDMtMi4wMjJhMS42MjkgMS42MjkgMCAxMTIuMjggMi4yOTZMMjEuNjkgNS44NTNsMS4zNTIgMS4zNTJhMS41IDEuNSAwIDAxMCAyLjEyMmwtLjY4LjY4eiIgc3Ryb2tlPSIjMzMzIiBzdHJva2Utd2lkdGg9IjEuNSIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIi8+PC9zdmc+) 2 5, default !important;
  }
}
</style>
