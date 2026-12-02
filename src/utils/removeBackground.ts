import { getImageDataURL } from './image'

/**
 * Xóa nền ảnh ngay trong trình duyệt bằng WASM (thư viện @imgly/background-removal).
 *
 * - Không cần key/API, ảnh không gửi lên server.
 * - Model + file WASM (~40 MB, model isnet_quint8) tải từ CDN của imgly ở lần
 *   chạy đầu tiên, trình duyệt cache lại nên các lần sau nhanh hơn.
 * - Thư viện chỉ được tải khi gọi hàm này (dynamic import), không nặng lần mở app đầu.
 */

const MODEL = 'isnet_quint8' as const

/** Giai đoạn tải model/WASM chiếm 5% -> 85%, giai đoạn tính toán chiếm 85% -> 97%. */
const FETCH_END = 85
const COMPUTE_END = 97

/**
 * Xóa nền của một ảnh, trả về dataURL PNG trong suốt.
 * @param src dataURL của ảnh đã nhúng, hoặc URL ảnh remote (vd: ảnh Openverse, CORS cho phép *)
 * @param onProgress callback báo tiến độ 0-100 (gộp cả tải model và tính toán)
 * @throws Error với thông điệp tiếng Việt khi tải model thất bại, mất mạng,
 *         ảnh lỗi hoặc fetch ảnh remote bị CORS chặn
 */
export async function removeBackgroundFromSrc(
  src: string,
  onProgress?: (percent: number) => void,
): Promise<string> {
  const report = (percent: number) => {
    onProgress?.(Math.max(0, Math.min(100, Math.round(percent))))
  }

  // Báo ngay 2% để giao diện không đứng yên ở 0% trong lúc import thư viện.
  report(2)

  // 1. Chuyển src thành Blob
  let imageBlob: Blob
  try {
    imageBlob = await srcToBlob(src)
  }
  catch (error) {
    throw toVietnameseError(error, 'Không đọc được ảnh. Kiểm tra lại đường dẫn hoặc thử ảnh khác.')
  }

  // 2. Tải thư viện (dynamic import) rồi chạy xóa nền
  let removeBackground: (typeof import('@imgly/background-removal'))['removeBackground']
  try {
    const lib = await import('@imgly/background-removal')
    removeBackground = lib.removeBackground
  }
  catch {
    throw new Error(
      'Không tải được thư viện xóa nền. Kiểm tra lại kết nối mạng rồi thử lại.',
    )
  }

  // 3. Theo dõi tiến độ: gộp tiến độ tải của từng file (fetch:<tên file>)
  //    và tiến độ tính toán (compute:*) thành một con số 0-100.
  const fetchProgress = new Map<string, { current: number; total: number }>()
  let phase: 'fetch' | 'compute' = 'fetch'
  let lastPercent = 2
  let lastEventAt = Date.now()

  // Hẹn giờ "đẩy" tiến độ: nếu quá 2 giây không có sự kiện mới thì nhích thêm
  // 1% (tối đa 80% ở giai đoạn tải, 95% ở giai đoạn tính toán) để thanh
  // tiến độ không đứng yên quá lâu.
  const creepTimer = window.setInterval(() => {
    if (Date.now() - lastEventAt < 2000) return
    const cap = phase === 'fetch' ? 80 : 95
    if (lastPercent < cap) {
      lastPercent += 1
      report(lastPercent)
    }
  }, 800)

  const handleProgress = (key: string, current: number, total: number) => {
    lastEventAt = Date.now()
    if (key.startsWith('fetch:')) {
      if (total > 0) fetchProgress.set(key, { current, total })
      const totals = [...fetchProgress.values()]
      const sumCurrent = totals.reduce((sum, item) => sum + item.current, 0)
      const sumTotal = totals.reduce((sum, item) => sum + item.total, 0)
      if (sumTotal > 0) {
        lastPercent = 5 + (sumCurrent / sumTotal) * (FETCH_END - 5)
      }
    }
    else if (key.startsWith('compute:')) {
      phase = 'compute'
      const fraction = total > 0 ? current / total : 0
      lastPercent = Math.max(
        lastPercent,
        FETCH_END + fraction * (COMPUTE_END - FETCH_END),
      )
    }
    report(lastPercent)
  }

  let resultBlob: Blob
  try {
    resultBlob = await removeBackground(imageBlob, {
      model: MODEL,
      output: { format: 'image/png', quality: 1 },
      progress: handleProgress,
    })
  }
  catch (error) {
    throw toVietnameseError(
      error,
      'Xóa nền thất bại. Kiểm tra lại kết nối mạng (model tải từ CDN ở lần đầu) rồi thử lại.',
    )
  }
  finally {
    window.clearInterval(creepTimer)
  }

  // 4. Blob kết quả (PNG trong suốt) -> dataURL để app dùng như ảnh thường
  const resultFile = new File([resultBlob], 'no-background.png', { type: 'image/png' })
  const dataUrl = await getImageDataURL(resultFile)
  report(100)
  return dataUrl
}

/**
 * Chuyển src thành Blob.
 * - dataURL: giải mã base64 trực tiếp, không qua mạng.
 * - URL http(s): fetch (cần server cho CORS, ảnh Openverse cho phép *).
 */
async function srcToBlob(src: string): Promise<Blob> {
  if (src.startsWith('data:')) return dataUrlToBlob(src)

  let response: Response
  try {
    response = await fetch(src)
  }
  catch {
    throw new Error(
      'Không tải được ảnh từ đường dẫn này. Có thể do mất mạng hoặc máy chủ ảnh chặn truy cập từ trang khác (CORS).',
    )
  }
  if (!response.ok) {
    throw new Error(`Không tải được ảnh (máy chủ trả về mã ${response.status}).`)
  }
  return response.blob()
}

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

/**
 * Đổi lỗi bất kỳ thành Error tiếng Việt. Lỗi CORS của fetch thường chỉ là
 * TypeError chung chung nên cần thông điệp rõ ràng cho user.
 */
function toVietnameseError(error: unknown, fallbackMessage: string): Error {
  if (error instanceof Error && error.message) return error
  return new Error(fallbackMessage)
}
