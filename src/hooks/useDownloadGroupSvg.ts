// Lưu nhóm shape (hoặc nhiều shape đang chọn) về PC thành 1 file SVG
// (menu chuột phải "Lưu hình về PC").
// Theo mẫu useDownloadShapeSvg.ts: Blob + saveAs (file-saver) + toast.
// v1 bỏ chữ trong shape — khi lưu nhóm có shape mang chữ thì báo ngắn để user biết.
import { saveAs } from 'file-saver'
import type { PPTElement } from '@/types/slides'
import message from '@/utils/message'
import { groupToSvg } from '@/utils/groupToSvg'

const buildFileName = (slideNo: number): string => {
  const now = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`
  return `slide-${slideNo}-group-${stamp}.svg`
}

export default function useDownloadGroupSvg() {
  const downloadGroupSvg = (elements: PPTElement[], slideNo: number) => {
    const result = groupToSvg(elements)
    if (!result) {
      message.error('Không lưu được nhóm này')
      return
    }
    saveAs(new Blob([result.svg], { type: 'image/svg+xml' }), buildFileName(slideNo))
    if (result.droppedText) message.info('Đã lưu nhóm (không kèm chữ trong shape)')
    else message.success('Đã lưu nhóm về PC')
  }

  return {
    downloadGroupSvg,
  }
}
