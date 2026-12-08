import { SHAPE_PATH_FORMULAS } from '@/configs/shapes'
import type { PPTElement } from '@/types/slides'

// 设置形状宽高/keypoints 时，按 pathFormula 重算 path/viewBox；
// 非 formula shape 返回 null（调用方只改宽高，不碰路径）
export const updateShapePathData = (el: PPTElement, width: number, height: number, keypoints?: number[]): { viewBox: [number, number]; path: string } | null => {
  if (el && el.type === 'shape' && 'pathFormula' in el && el.pathFormula) {
    const pathFormula = SHAPE_PATH_FORMULAS[el.pathFormula]

    let path = ''
    if ('editable' in pathFormula && pathFormula.editable) path = pathFormula.formula(width, height, keypoints ?? el.keypoints!)
    else path = pathFormula.formula(width, height)

    return {
      viewBox: [width, height],
      path,
    }
  }
  return null
}
