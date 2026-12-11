/**
 * Tự nén ảnh kiểu Facebook: ảnh người dùng up/chèn được bóp nhỏ ngay lúc chèn,
 * không cần bấm gì thêm.
 *
 * - Cạnh dài tối đa 1920px (khớp chiều rộng slide), không bao giờ phóng to.
 * - Ảnh chụp/JPG/WebP (không alpha) -> JPEG chất lượng 0,8.
 * - PNG có pixel trong suốt (alpha < 255) -> giữ PNG, chỉ thu kích thước nếu quá 1920px.
 * - Ảnh đã nhỏ (< 1920px) và nhẹ (< 1,5MB) -> trả nguyên gốc, không nén lại vô ích.
 * - Ảnh lỗi / không đọc được / SVG -> trả nguyên gốc, KHÔNG BAO GIỜ throw.
 *
 * Chỉ dùng cho ảnh người dùng chèn trực tiếp (up file, dán, thay ảnh, kho ảnh...)
 * VÀ cho đường nhập PPTX (ảnh nền slide, ảnh rời, pattern shape, logo SVG
 * đã rasterize) — cùng 1 util, cùng 1 mức nén cho mọi đường ảnh vào app.
 * KHÔNG dùng cho kết quả xóa nền (PNG trong suốt cần giữ nguyên từng byte).
 */

export interface CompressOptions {
  maxEdge?: number
  jpegQuality?: number
  heavyBytes?: number
}

export interface CompressResult {
  dataUrl: string
  width: number
  height: number
  format: 'jpeg' | 'png'
  originalBytes: number
  compressedBytes: number
  changed: boolean // false = trả nguyên gốc (nhỏ sẵn / lỗi / không cần nén)
}

export const IMAGE_COMPRESS_DEFAULTS = {
  maxEdge: 1920,
  jpegQuality: 0.8,
  heavyBytes: 1536 * 1024,
} as const

const SVG_MIME = 'image/svg+xml'

/** dataURL -> Blob (giải mã base64 bằng atob). */
function dataUrlToBlob(dataUrl: string): Blob {
  const commaIndex = dataUrl.indexOf(',')
  if (commaIndex === -1) throw new Error('Định dạng ảnh không hợp lệ.')
  const header = dataUrl.slice(0, commaIndex)
  const mimeMatch = header.match(/data:([^;]+)/)
  const mimeType = mimeMatch ? mimeMatch[1] : 'image/png'
  const isBase64 = header.includes(';base64')
  const dataPart = dataUrl.slice(commaIndex + 1)

  let bytes: Uint8Array
  if (isBase64) {
    const binary = window.atob(dataPart)
    bytes = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  }
  else {
    bytes = new TextEncoder().encode(decodeURIComponent(dataPart))
  }
  return new Blob([bytes], { type: mimeType })
}

/** Blob -> dataURL. */
function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(reader.error || new Error('Không đọc được ảnh.'))
    reader.readAsDataURL(blob)
  })
}

/** Lấy MIME từ dataURL, vd: data:image/png;base64,... -> image/png. */
function mimeFromDataUrl(dataUrl: string): string {
  const match = dataUrl.match(/^data:([^;,]+)/)
  return match ? match[1].toLowerCase() : ''
}

interface DecodedImage {
  width: number
  height: number
  draw: (ctx: CanvasRenderingContext2D, width: number, height: number) => void
  close: () => void
}

/**
 * Decode ảnh thành nguồn vẽ được lên canvas.
 * Ưu tiên createImageBitmap, fallback phần tử Image nếu trình duyệt không hỗ trợ.
 */
async function decodeImage(blob: Blob): Promise<DecodedImage> {
  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(blob)
    return {
      width: bitmap.width,
      height: bitmap.height,
      draw: (ctx, width, height) => ctx.drawImage(bitmap, 0, 0, width, height),
      close: () => bitmap.close(),
    }
  }

  const objectUrl = URL.createObjectURL(blob)
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image()
      image.onload = () => resolve(image)
      image.onerror = () => reject(new Error('Không đọc được ảnh.'))
      image.src = objectUrl
    })
    return {
      width: img.naturalWidth,
      height: img.naturalHeight,
      draw: (ctx, width, height) => ctx.drawImage(img, 0, 0, width, height),
      close: () => undefined,
    }
  }
  finally {
    URL.revokeObjectURL(objectUrl)
  }
}

/**
 * Kiểm tra ảnh PNG có pixel trong suốt không.
 * Vẽ lên canvas nhỏ rồi quét kênh alpha, lấy mẫu mỗi vài pixel cho nhanh.
 */
function hasAlphaPixel(decoded: DecodedImage): boolean {
  const probeEdge = 200
  const scale = Math.min(1, probeEdge / Math.max(decoded.width, decoded.height))
  const probeWidth = Math.max(1, Math.round(decoded.width * scale))
  const probeHeight = Math.max(1, Math.round(decoded.height * scale))
  const canvas = document.createElement('canvas')
  canvas.width = probeWidth
  canvas.height = probeHeight
  const ctx = canvas.getContext('2d')
  if (!ctx) return false
  decoded.draw(ctx, probeWidth, probeHeight)
  const { data } = ctx.getImageData(0, 0, probeWidth, probeHeight)
  // Mỗi pixel 4 byte (RGBA): quét kênh alpha, bước 4 pixel cho nhanh.
  for (let i = 3; i < data.length; i += 16) {
    if (data[i] < 255) return true
  }
  return false
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  type: string,
  quality?: number,
): Promise<Blob | null> {
  return new Promise(resolve => canvas.toBlob(resolve, type, quality))
}

function unchanged(
  dataUrl: string,
  width: number,
  height: number,
  format: 'jpeg' | 'png',
  originalBytes: number,
): CompressResult {
  return {
    dataUrl,
    width,
    height,
    format,
    originalBytes,
    compressedBytes: originalBytes,
    changed: false,
  }
}

/**
 * Nén một dataURL ảnh. SVG và ảnh lỗi trả nguyên gốc (changed: false), không throw.
 * @param dataUrl dataURL ảnh nguồn
 * @param opts tùy chọn ghi đè mặc định (maxEdge / jpegQuality / heavyBytes)
 * @param sourceMime MIME nguồn khi đã biết trước (vd: từ File.type), ưu tiên hơn MIME trong dataURL
 */
export async function compressImageDataUrl(
  dataUrl: string,
  opts?: CompressOptions,
  sourceMime?: string,
): Promise<CompressResult> {
  const maxEdge = opts?.maxEdge ?? IMAGE_COMPRESS_DEFAULTS.maxEdge
  const jpegQuality = opts?.jpegQuality ?? IMAGE_COMPRESS_DEFAULTS.jpegQuality
  const heavyBytes = opts?.heavyBytes ?? IMAGE_COMPRESS_DEFAULTS.heavyBytes

  let blob: Blob
  try {
    blob = dataUrlToBlob(dataUrl)
  }
  catch {
    return {
      dataUrl,
      width: 0,
      height: 0,
      format: 'png',
      originalBytes: 0,
      compressedBytes: 0,
      changed: false,
    }
  }
  const originalBytes = blob.size

  // SVG/GIF giữ nguyên, không đổi format (GIF động mà vẽ lại canvas sẽ mất animation).
  const mime = (sourceMime || blob.type || mimeFromDataUrl(dataUrl)).toLowerCase()
  if (mime === SVG_MIME || mime === 'image/gif') {
    return unchanged(dataUrl, 0, 0, 'png', originalBytes)
  }

  let decoded: DecodedImage | null = null
  try {
    decoded = await decodeImage(blob)
    const { width, height } = decoded
    if (!width || !height) return unchanged(dataUrl, width, height, 'jpeg', originalBytes)

    const needsResize = Math.max(width, height) > maxEdge
    // Chỉ xét alpha khi nguồn là PNG; JPEG/WebP không có kênh alpha.
    const isPngSource = mime === 'image/png'
    const hasAlpha = isPngSource ? hasAlphaPixel(decoded) : false

    // Đường nhanh: không cần resize, file nhẹ -> trả nguyên gốc ngay.
    if (!needsResize && originalBytes < heavyBytes) {
      return unchanged(dataUrl, width, height, hasAlpha ? 'png' : 'jpeg', originalBytes)
    }
    // PNG có alpha mà không cần resize -> giữ nguyên gốc (chỉ thu kích thước khi quá 1920px).
    if (!needsResize && hasAlpha) {
      return unchanged(dataUrl, width, height, 'png', originalBytes)
    }

    const scale = needsResize ? maxEdge / Math.max(width, height) : 1
    const outWidth = Math.max(1, Math.round(width * scale))
    const outHeight = Math.max(1, Math.round(height * scale))

    const canvas = document.createElement('canvas')
    canvas.width = outWidth
    canvas.height = outHeight
    const ctx = canvas.getContext('2d')
    if (!ctx) return unchanged(dataUrl, width, height, hasAlpha ? 'png' : 'jpeg', originalBytes)
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'
    decoded.draw(ctx, outWidth, outHeight)

    const outMime = hasAlpha ? 'image/png' : 'image/jpeg'
    const outBlob = await canvasToBlob(
      canvas,
      outMime,
      hasAlpha ? undefined : jpegQuality,
    )
    if (!outBlob) return unchanged(dataUrl, width, height, hasAlpha ? 'png' : 'jpeg', originalBytes)
    // Bản nén không được nặng hơn gốc (PNG phẳng chuyển JPEG đôi khi to hơn
    // vài KB) — trường hợp đó trả nguyên gốc.
    if (outBlob.size >= originalBytes) {
      return unchanged(dataUrl, width, height, hasAlpha ? 'png' : 'jpeg', originalBytes)
    }

    const outDataUrl = await blobToDataUrl(outBlob)
    return {
      dataUrl: outDataUrl,
      width: outWidth,
      height: outHeight,
      format: hasAlpha ? 'png' : 'jpeg',
      originalBytes,
      compressedBytes: outBlob.size,
      changed: true,
    }
  }
  catch {
    // Mọi lỗi (decode hỏng, toBlob null, ...) đều trả về gốc, không chặn luồng.
    return {
      dataUrl,
      width: 0,
      height: 0,
      format: 'png',
      originalBytes,
      compressedBytes: originalBytes,
      changed: false,
    }
  }
  finally {
    decoded?.close()
  }
}

/**
 * Nén một File ảnh. SVG và ảnh lỗi trả nguyên gốc (changed: false), không throw.
 */
export async function compressImageFile(
  file: File,
  opts?: CompressOptions,
): Promise<CompressResult> {
  // SVG giữ nguyên, không đổi format.
  if (file.type.toLowerCase() === SVG_MIME || /\.svg$/i.test(file.name)) {
    try {
      const dataUrl = await blobToDataUrl(file)
      return {
        dataUrl,
        width: 0,
        height: 0,
        format: 'png',
        originalBytes: file.size,
        compressedBytes: file.size,
        changed: false,
      }
    }
    catch {
      return {
        dataUrl: '',
        width: 0,
        height: 0,
        format: 'png',
        originalBytes: file.size,
        compressedBytes: file.size,
        changed: false,
      }
    }
  }

  try {
    const dataUrl = await blobToDataUrl(file)
    const result = await compressImageDataUrl(dataUrl, opts, file.type)
    // Giữ đúng số byte gốc của file (tránh lệch do base64 làm tròn).
    return { ...result, originalBytes: file.size }
  }
  catch {
    return {
      dataUrl: '',
      width: 0,
      height: 0,
      format: 'png',
      originalBytes: file.size,
      compressedBytes: file.size,
      changed: false,
    }
  }
}

/**
 * Nén ảnh từ URL (vd: ảnh kho Wikimedia). Ảnh tải về được nhúng dạng dataURL
 * kể cả khi không cần nén, để element không trỏ lại URL remote (tránh tải
 * lại mỗi lần mở bài); đánh đổi là file .pptist phình to do base64 (~+33%).
 * Fetch/CORS/decode lỗi thì trả nguyên URL gốc (changed: false) để caller
 * vẫn chèn được như cũ, không throw.
 */
export async function compressImageUrl(
  url: string,
  opts?: CompressOptions,
): Promise<CompressResult> {
  const fallback: CompressResult = {
    dataUrl: url,
    width: 0,
    height: 0,
    format: 'jpeg',
    originalBytes: 0,
    compressedBytes: 0,
    changed: false,
  }

  let blob: Blob
  try {
    const response = await fetch(url)
    if (!response.ok) return fallback
    blob = await response.blob()
  }
  catch {
    return fallback
  }

  if (blob.type.toLowerCase() === SVG_MIME) return fallback

  try {
    const dataUrl = await blobToDataUrl(blob)
    const result = await compressImageDataUrl(dataUrl, opts, blob.type)
    // Không cần nén -> vẫn giữ dataURL đã tải (result.dataUrl) để element
    // nhúng ảnh, không trỏ lại URL remote; changed: false như cũ.
    return result
  }
  catch {
    return fallback
  }
}
