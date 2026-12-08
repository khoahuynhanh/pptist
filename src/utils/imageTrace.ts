/**
 * Trace vector ngay trong trình duyệt bằng imagetracerjs (không server,
 * không key). Chỉ chứa logic thuần (không đụng store/DOM) để test được
 * bằng node/bun với ImageData viết tay.
 */

// Số màu mặc định của bảng trace.
export const TRACE_DEFAULT_COLORS = 8
// Đếm màu trên bản lấy mẫu: quá ngưỡng này thì hỏi trước vì ảnh chụp sẽ chỉ
// ra bản mảng màu phẳng, không giống ảnh gốc.
export const TRACE_WARN_COLOR_COUNT = 64
// Giới hạn cứng: quá thì hủy kèm thông báo (tránh path khổng lồ làm chậm editor).
export const TRACE_MAX_TOTAL_D_LENGTH = 200_000
export const TRACE_MAX_TOTAL_SEGMENTS = 5000
// Quá ngưỡng này thì báo thêm là kéo điểm neo có thể chậm.
export const TRACE_SLOW_NODE_THRESHOLD = 500
// Ngưỡng alpha: pixel trong suốt hơn mức này thì không trace.
export const TRACE_ALPHA_THRESHOLD = 128

export interface TracedLayer {
  fill: string
  d: string
  segments: number
}

const rgbToHex = (r: number, g: number, b: number): string =>
  '#' + [r, g, b].map(v => v.toString(16).padStart(2, '0')).join('')

// Đếm số màu khác biệt trên bản lấy mẫu (tối đa ~10k điểm, kênh màu rút về
// 5 bit) để biết ảnh có phải ảnh chụp nhiều màu hay không.
export const countSampledColors = (imageData: ImageData): number => {
  const { data, width, height } = imageData
  const total = width * height
  const stride = Math.max(1, Math.floor(Math.sqrt(total / 10000)))
  const colors = new Set<number>()
  for (let y = 0; y < height; y += stride) {
    for (let x = 0; x < width; x += stride) {
      const i = (y * width + x) * 4
      if (data[i + 3] < TRACE_ALPHA_THRESHOLD) continue
      const key = ((data[i] >> 3) << 10) | ((data[i + 1] >> 3) << 5) | (data[i + 2] >> 3)
      colors.add(key)
      if (colors.size > TRACE_WARN_COLOR_COUNT) return colors.size
    }
  }
  return colors.size
}

// Trace ImageData thành các lớp màu (mỗi lớp: một màu fill + chuỗi path d).
// Bỏ lớp trong suốt (alpha < 128) và lớp rỗng; gộp các lớp trùng màu (bảng
// palette của imagetracerjs có thể lặp lại cùng một màu ở nhiều lớp).
export const traceImageDataToLayers = async (imageData: ImageData): Promise<{ layers: TracedLayer[], totalSegments: number, totalDLength: number }> => {
  // Dynamic import: thư viện chỉ tải khi gọi đổi (không nặng lúc mở app).
  const mod = await import('imagetracerjs')
  const ImageTracer = (mod as unknown as { default?: typeof mod }).default ?? mod

  const options = { numberofcolors: TRACE_DEFAULT_COLORS, pathomit: 8, ltres: 2, qtres: 4, scale: 1, roundcoords: 1, desc: false, linefilter: false }
  const tracedata = ImageTracer.imagedataToTracedata(imageData, options)

  const byColor = new Map<string, TracedLayer>()
  let totalSegments = 0
  let totalDLength = 0

  tracedata.layers.forEach((paths, layerIndex) => {
    if (!paths.length) return
    const color = tracedata.palette[layerIndex]
    if (!color || color.a < TRACE_ALPHA_THRESHOLD) return
    const fill = rgbToHex(color.r, color.g, color.b)

    let d = ''
    let segments = 0
    paths.forEach((path, pathIndex) => {
      const el = ImageTracer.svgpathstring(tracedata, layerIndex, pathIndex, options)
      const match = el.match(/d="([^"]*)"/)
      if (match) d += match[1] + ' '
      segments += path.segments.length
    })
    d = d.trim()
    if (!d) return

    const prev = byColor.get(fill)
    if (prev) {
      prev.d += ' ' + d
      prev.segments += segments
    }
    else byColor.set(fill, { fill, d, segments })
    totalSegments += segments
    totalDLength += d.length
  })

  return { layers: [...byColor.values()], totalSegments, totalDLength }
}
