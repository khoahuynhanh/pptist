// Lưu hình về PC từ menu chuột phải (yêu cầu user 2026-12-03):
// bấm "Lưu hình về PC" khi chuột phải vào ảnh thì tải ảnh đó về máy.
// - Ảnh data URL / blob URL (nhập PPTX, chèn từ PC, pattern trong shape):
//   fetch ra blob rồi tải trực tiếp bằng file-saver (cùng đường tải với xuất file).
// - Ảnh URL ngoài (kho ảnh Wikimedia, ảnh web): fetch → blob rồi tải;
//   nếu CORS chặn thì mở ảnh ở tab mới để user tự lưu, không báo lỗi câm.
// - Tên file: ảnh URL ngoài lấy tên gốc từ đường dẫn; còn lại đặt
//   slide-<số slide>-hinh-<giờ>.png (đuôi đúng định dạng ảnh).
import { saveAs } from 'file-saver'
import { ElementTypes, type PPTElement, type PPTImageElement, type PPTShapeElement, type PPTVideoElement } from '@/types/slides'
import message from '@/utils/message'

const MIME_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/svg+xml': 'svg',
  'image/bmp': 'bmp',
  'image/avif': 'avif',
}

const mimeFromDataURL = (src: string): string => {
  const m = /^data:([^;,]+)/.exec(src)
  return m ? m[1].toLowerCase() : 'image/png'
}

const buildFileName = (src: string, mime: string, slideNo: number): string => {
  const ext = MIME_EXT[mime] || 'png'
  // Ảnh URL ngoài: giữ tên gốc trong đường dẫn (vd .../640px-Foo.jpg).
  if (!src.startsWith('data:') && !src.startsWith('blob:')) {
    try {
      const name = decodeURIComponent(new URL(src, location.href).pathname.split('/').pop() || '')
      if (name && /\.(png|jpe?g|webp|gif|svg|bmp|avif)$/i.test(name)) return name
    } catch {
      // Bỏ qua, dùng tên mặc định bên dưới.
    }
  }
  const now = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`
  return `slide-${slideNo}-hinh-${stamp}.${ext}`
}

const VIDEO_MIME_EXT: Record<string, string> = {
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/ogg': 'ogv',
  'video/quicktime': 'mov',
  'video/x-msvideo': 'avi',
  'video/x-ms-wmv': 'wmv',
  'video/x-flv': 'flv',
  'video/mpeg': 'mpeg',
  'video/3gpp': '3gp',
  'video/3gpp2': '3g2',
}

const buildVideoFileName = (src: string, mime: string, slideNo: number, ext?: string): string => {
  // Clip URL ngoài: giữ tên gốc trong đường dẫn (vd .../12623866_640_360_24fps.mp4).
  if (!src.startsWith('data:') && !src.startsWith('blob:')) {
    try {
      const name = decodeURIComponent(new URL(src, location.href).pathname.split('/').pop() || '')
      if (name && /\.(mp4|webm|ogv|mov|avi|wmv|flv|mpeg|mpg|3gp|3g2|m4v)$/i.test(name)) return name
    } catch {
      // Bỏ qua, dùng tên mặc định bên dưới.
    }
  }
  const cleanExt = (ext || '').replace(/^\./, '').toLowerCase()
  const finalExt = VIDEO_MIME_EXT[mime] || (/^[a-z0-9]{2,5}$/.test(cleanExt) ? cleanExt : 'mp4')
  const now = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`
  return `slide-${slideNo}-clip-${stamp}.${finalExt}`
}

export default function useDownloadImage() {
  const downloadElementImage = async (element: PPTElement, slideNo: number) => {
    let src = ''
    if (element.type === ElementTypes.IMAGE) src = (element as PPTImageElement).src
    else if (element.type === ElementTypes.SHAPE) src = (element as PPTShapeElement).pattern || ''
    if (!src) {
      message.error('Phần tử này không có hình để lưu')
      return
    }
    try {
      const res = await fetch(src)
      if (!res.ok) throw new Error(`fetch ${res.status}`)
      const blob = await res.blob()
      const mime = blob.type || mimeFromDataURL(src)
      saveAs(blob, buildFileName(src, mime, slideNo))
      message.success('Đã lưu hình về PC')
    } catch {
      // Ảnh URL ngoài bị CORS chặn: mở tab mới để user tự lưu thay vì lỗi câm.
      if (/^https?:\/\//i.test(src)) {
        window.open(src, '_blank')
        message.info('Ảnh ở trang khác nên đã mở tab mới — bấm chuột phải vào ảnh để lưu')
      } else {
        message.error('Không tải được hình này')
      }
    }
  }

  // Lưu clip về PC từ menu chuột phải (yêu cầu user 2026-12-16), cùng cách
  // với lưu hình: clip blob/data (chèn từ PC, nhập PPTX) tải trực tiếp;
  // clip URL ngoài fetch -> blob rồi tải, CORS chặn thì mở tab mới tự lưu.
  const downloadElementVideo = async (element: PPTElement, slideNo: number) => {
    if (element.type !== ElementTypes.VIDEO) return
    const { src, ext } = element as PPTVideoElement
    if (!src) {
      message.error('Clip này không có file để lưu')
      return
    }
    try {
      const res = await fetch(src)
      if (!res.ok) throw new Error(`fetch ${res.status}`)
      const blob = await res.blob()
      // Link trang xem video (không phải file clip) trả HTML: không lưu nhầm.
      if ((blob.type || '').startsWith('text/html')) throw new Error('not a video file')
      const mime = blob.type || mimeFromDataURL(src)
      saveAs(blob, buildVideoFileName(src, mime, slideNo, ext))
      message.success('Đã lưu clip về PC')
    } catch {
      if (/^https?:\/\//i.test(src)) {
        window.open(src, '_blank')
        message.info('Clip ở trang khác nên đã mở tab mới — bấm chuột phải vào clip để lưu')
      } else {
        message.error('Không tải được clip này')
      }
    }
  }

  return {
    downloadElementImage,
    downloadElementVideo,
  }
}
