// Lưu shape về PC thành file SVG (menu chuột phải "Lưu hình về PC").
// Theo mẫu useDownloadImage.ts: Blob + saveAs (file-saver) + toast.
// v1 bỏ chữ trong shape — khi lưu shape có chữ thì báo ngắn để user biết.
import { saveAs } from 'file-saver'
import type { PPTShapeElement } from '@/types/slides'
import message from '@/utils/message'
import { shapeToSvg } from '@/utils/shapeToSvg'

const buildFileName = (element: PPTShapeElement, slideNo: number): string => {
  const name = (element.name || '').replace(/[\\/:*?"<>|]/g, '').trim().slice(0, 50)
  if (name) return `${name}.svg`
  const now = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`
  return `slide-${slideNo}-shape-${stamp}.svg`
}

export default function useDownloadShapeSvg() {
  const downloadShapeSvg = (element: PPTShapeElement, slideNo: number) => {
    const result = shapeToSvg(element)
    if (!result) {
      message.error('Không lưu được shape này')
      return
    }
    saveAs(new Blob([result.svg], { type: 'image/svg+xml' }), buildFileName(element, slideNo))
    if (result.droppedText) message.info('Đã lưu shape (không kèm chữ trong shape)')
    else message.success('Đã lưu shape về PC')
  }

  return {
    downloadShapeSvg,
  }
}
