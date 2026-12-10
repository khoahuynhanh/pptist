import { splitListItem, liftListItem, sinkListItem } from 'prosemirror-schema-list'
import type { Schema } from 'prosemirror-model'
import { undo, redo } from 'prosemirror-history'
import { undoInputRule } from 'prosemirror-inputrules'
import type { Command } from 'prosemirror-state'
import {
  toggleMark,
  selectParentNode,
  joinUp,
  joinDown,
  chainCommands,
  newlineInCode,
  createParagraphNear,
  liftEmptyBlock,
  splitBlockKeepMarks,
} from 'prosemirror-commands'

export interface KeymapOptions {
  onUndoExhausted?: () => void
  onRedoExhausted?: () => void
}

// PM undo được thì dùng, cạn stack thì gọi callback (undo toàn cục) và chặn phím.
const undoOrFallback = (onExhausted?: () => void): Command => (state, dispatch, view) => {
  if (undo(state, dispatch, view)) return true
  if (onExhausted) {
    onExhausted()
    return true
  }
  return false
}

const redoOrFallback = (onExhausted?: () => void): Command => (state, dispatch, view) => {
  if (redo(state, dispatch, view)) return true
  if (onExhausted) {
    onExhausted()
    return true
  }
  return false
}

export const buildKeymap = (schema: Schema, options?: KeymapOptions) => {
  const keys: Record<string, Command> = {}
  const bind = (key: string, cmd: Command) => keys[key] = cmd

  bind('Alt-ArrowUp', joinUp)
  bind('Alt-ArrowDown', joinDown)
  bind('Mod-z', undoOrFallback(options?.onUndoExhausted))
  bind('Mod-y', redoOrFallback(options?.onRedoExhausted))
  bind('Mod-Shift-z', redoOrFallback(options?.onRedoExhausted))
  bind('Backspace', undoInputRule)
  bind('Escape', selectParentNode)
  bind('Mod-b', toggleMark(schema.marks.strong))
  bind('Mod-i', toggleMark(schema.marks.em))
  bind('Mod-u', toggleMark(schema.marks.underline))
  bind('Mod-d', toggleMark(schema.marks.strikethrough))
  bind('Mod-e', toggleMark(schema.marks.code))
  bind('Mod-;', toggleMark(schema.marks.superscript))
  bind(`Mod-'`, toggleMark(schema.marks.subscript))
  bind('Enter', chainCommands(
    splitListItem(schema.nodes.list_item),
    newlineInCode,
    createParagraphNear,
    liftEmptyBlock,
    splitBlockKeepMarks,
  ))
  bind('Mod-[', liftListItem(schema.nodes.list_item))
  bind('Mod-]', sinkListItem(schema.nodes.list_item))
  bind('Tab', sinkListItem(schema.nodes.list_item))

  return keys
}