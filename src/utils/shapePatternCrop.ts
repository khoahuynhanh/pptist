// Vùng hiển thị của ảnh pattern trong shape — dùng khi xuất PPTX.
//
// Canvas render (src/views/components/element/ShapeElement/PatternDefs.vue):
// pattern tile = khung shape, ảnh phủ kín tile theo preserveAspectRatio
// "xMidYMid slice" (cover, căn giữa), rồi patternTransform =
// translate(0.5 - 0.5*scale + offsetX, 0.5 - 0.5*scale + offsetY) scale(scale).
// Công thức dưới đây là nghịch đảo chính xác của phép biến đổi đó: từ
// kích thước shape/ảnh + offset/scale suy ra phần ảnh (tỉ lệ 0..1 theo mỗi
// chiều) đang nằm trong khung shape. Xuất PPTX dùng phần này làm srcRect
// (qua pptxgenjs sizing crop): ảnh phóng to, cửa sổ crop = đúng khung shape.

export interface ShapePatternVisibleCrop {
  /** Cạnh trái của vùng hiển thị, tỉ lệ chiều rộng ảnh (0..1). */
  x0: number
  /** Cạnh trên của vùng hiển thị, tỉ lệ chiều cao ảnh (0..1). */
  y0: number
  /** Cạnh phải của vùng hiển thị, tỉ lệ chiều rộng ảnh (0..1). */
  x1: number
  /** Cạnh dưới của vùng hiển thị, tỉ lệ chiều cao ảnh (0..1). */
  y1: number
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v))

/**
 * Tính vùng ảnh đang hiển thị trong shape.
 * Trả null khi không đo được ảnh (kích thước <= 0 / scale <= 0) hoặc khi
 * ảnh bị dịch/phóng ra khỏi khung shape hoàn toàn (không còn pixel nào
 * hiển thị) — phía gọi giữ nguyên cách xuất cũ (phủ đầy khung).
 */
export function getShapePatternVisibleCrop(
  shapeWidth: number,
  shapeHeight: number,
  imageWidth: number,
  imageHeight: number,
  offsetX = 0,
  offsetY = 0,
  scale = 1,
): ShapePatternVisibleCrop | null {
  if (
    !(shapeWidth > 0) || !(shapeHeight > 0) ||
    !(imageWidth > 0) || !(imageHeight > 0) ||
    !(scale > 0)
  ) return null

  // 1. Slice/cover trong tile (chưa transform): ảnh phủ kín khung shape,
  // căn giữa; một chiều vừa khít (= 1 tile), chiều còn lại tràn ra 2 bên.
  const coverScale = Math.max(shapeWidth / imageWidth, shapeHeight / imageHeight)
  const tileW = (imageWidth * coverScale) / shapeWidth
  const tileH = (imageHeight * coverScale) / shapeHeight
  const tileX0 = (1 - tileW) / 2
  const tileY0 = (1 - tileH) / 2

  // 2. patternTransform: p -> scale*p + (0.5 - 0.5*scale + offset).
  // Góc trái + kích thước của ảnh sau transform, theo tọa độ khung shape (0..1).
  const tx = 0.5 - 0.5 * scale + offsetX
  const ty = 0.5 - 0.5 * scale + offsetY
  const leftX = scale * tileX0 + tx
  const widthX = scale * tileW
  const leftY = scale * tileY0 + ty
  const widthY = scale * tileH

  // 3. Giao của ảnh với khung [0, 1] x [0, 1], đổi sang tỉ lệ theo ảnh gốc.
  const x0 = clamp01((0 - leftX) / widthX)
  const x1 = clamp01((1 - leftX) / widthX)
  const y0 = clamp01((0 - leftY) / widthY)
  const y1 = clamp01((1 - leftY) / widthY)
  if (x1 <= x0 || y1 <= y0) return null

  return { x0, y0, x1, y1 }
}

/**
 * Đo kích thước thật của ảnh pattern (chỉ đọc naturalWidth/Height, không
 * đọc pixel nên không vướng CORS/taint). Trả null khi không tải được ảnh
 * (URL lỗi, SVG không có kích thước nội tại...) — phía gọi fallback về
 * cách xuất cũ.
 */
export function getPatternImageSize(src: string): Promise<{ width: number, height: number } | null> {
  return new Promise(resolve => {
    const img = new Image()
    img.onload = () => {
      resolve(img.naturalWidth > 0 && img.naturalHeight > 0
        ? { width: img.naturalWidth, height: img.naturalHeight }
        : null)
    }
    img.onerror = () => resolve(null)
    img.src = src
  })
}
