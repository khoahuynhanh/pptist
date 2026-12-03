import type { CSSProperties } from 'vue'
import type { PPTElementOutline, TableCellStyle } from '@/types/slides'

export const getTableRowHeight = (rowHeights: number[] | undefined, rowIndex: number, cellMinHeight: number) => {
  return Math.max(rowHeights?.[rowIndex] || cellMinHeight, cellMinHeight)
}

/**
 * 计算单元格样式
 * @param style 单元格文本样式原数据
 */
export const getCellStyle = (outline: PPTElementOutline, style?: TableCellStyle): CSSProperties => {
  const border = style?.border
  const side = (name: 'top' | 'bottom' | 'left' | 'right') => border?.[name]
  return {
    backgroundColor: style?.backcolor || '',
    borderTopStyle: side('top')?.style || outline.style,
    borderTopColor: side('top')?.color || outline.color,
    borderTopWidth: (side('top')?.width ?? outline.width) + 'px',
    borderBottomStyle: side('bottom')?.style || outline.style,
    borderBottomColor: side('bottom')?.color || outline.color,
    borderBottomWidth: (side('bottom')?.width ?? outline.width) + 'px',
    borderLeftStyle: side('left')?.style || outline.style,
    borderLeftColor: side('left')?.color || outline.color,
    borderLeftWidth: (side('left')?.width ?? outline.width) + 'px',
    borderRightStyle: side('right')?.style || outline.style,
    borderRightColor: side('right')?.color || outline.color,
    borderRightWidth: (side('right')?.width ?? outline.width) + 'px',
  }
}

/**
 * 计算单元格文本样式
 * @param style 单元格文本样式原数据
 */
export const getTextStyle = (cellMinHeight: number, style?: TableCellStyle): CSSProperties => {
  const {
    color,
    fontsize,
    fontname,
    align,
    vAlign,
  } = style || {}

  const vAlignMap = {
    'top': 'flex-start',
    'middle': 'center',
    'bottom': 'flex-end',
  }

  return {
    color: color || '#000',
    fontSize: fontsize || '14px',
    fontFamily: fontname || '',
    justifyContent: vAlignMap[vAlign || 'top'],
    textAlign: align || 'left',
    minHeight: (cellMinHeight - 4) + 'px',
  }
}
