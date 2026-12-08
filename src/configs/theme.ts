import type { PPTElementOutline, PPTElementShadow } from '@/types/slides'

export interface PresetTheme {
  background: string
  fontColor: string
  fontname: string
  colors: string[]
  borderColor?: string
  outline?: PPTElementOutline
  shadow?: PPTElementShadow
}
