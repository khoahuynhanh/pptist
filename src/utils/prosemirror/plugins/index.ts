import { keymap } from 'prosemirror-keymap'
import type { Schema } from 'prosemirror-model'
import { history } from 'prosemirror-history'
import { baseKeymap } from 'prosemirror-commands'
import { dropCursor } from 'prosemirror-dropcursor'
import { gapCursor } from 'prosemirror-gapcursor'

import { buildKeymap, type KeymapOptions } from './keymap'
import { buildInputRules } from './inputrules'
import { placeholderPlugin } from './placeholder'
import { blurSelectionPlugin } from './blurSelection'

export interface PluginOptions extends KeymapOptions {
  placeholder?: string
}

export const buildPlugins = (schema: Schema, options?: PluginOptions) => {
  const placeholder = options?.placeholder

  const plugins = [
    buildInputRules(schema),
    keymap(buildKeymap(schema, options)),
    keymap(baseKeymap),
    dropCursor(),
    gapCursor(),
    history(),
    blurSelectionPlugin(),
  ]

  if (placeholder) plugins.push(placeholderPlugin(placeholder))

  return plugins
}