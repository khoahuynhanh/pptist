// Vùng hiển thị của ảnh pattern trong shape — dùng khi xuất PPTX.
//
// Canvas render (src/views/components/element/ShapeElement/PatternDefs.vue):
// khi biết tỉ lệ ảnh (patternImageAspect), ảnh phủ kín tile theo TRUE COVER
// (xem getPatternTileSize bên dưới: một chiều vừa khít tile, chiều còn lại
// tràn ra 2 bên, co giãn đều nên không méo), rồi rect ảnh =
// (s*x0 + 0.5 - 0.5*s + offsetX, s*y0 + 0.5 - 0.5*s + offsetY,
// s*tileW, s*tileH) — transform này KHÔNG qua patternTransform (theo đặc tả
// SVG, patternTransform tính theo đơn vị user nên đưa offset tile vào đó
// chỉ dịch ~1-2px và scale phóng về góc trên-trái; xem PatternDefs.vue).
// Khi thiếu tỉ lệ ảnh (shape cũ gán ảnh trước khi có tính năng đo aspect),
// PatternDefs fallback về render cũ preserveAspectRatio "xMidYMid slice"
// (1 tile-unit = W px ngang, H px dọc nên ảnh méo theo tỉ lệ khung shape).
// Công thức dưới đây là nghịch đảo chính xác của phép biến đổi true-cover:
// từ kích thước shape/ảnh + offset/scale suy ra phần ảnh (tỉ lệ 0..1 theo mỗi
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

export interface PatternTileSize {
  /** Rộng ảnh theo đơn vị tile (tile = khung shape, rộng 1): >= 1. */
  tileW: number
  /** Cao ảnh theo đơn vị tile (tile = khung shape, cao 1): >= 1. */
  tileH: number
}

/**
 * Kích thước ảnh pattern trong tile theo TRUE COVER — hàm thuần dùng chung
 * cho render (PatternDefs.vue) và các nơi suy từ render (bù resize, xuất
 * PPTX). Tile = khung shape W×H px: ảnh hiển thị s*max(W, H*a) x
 * s*max(H, W/a) px (a = iw/ih), co giãn đều nên không méo; một chiều vừa
 * khít tile (= 1), chiều còn lại tràn ra 2 bên.
 * Trả { tileW: 1, tileH: 1 } khi kích thước không hợp lệ (phía gọi fallback
 * về render slice cũ).
 */
export function getPatternTileSize(
  shapeWidth: number,
  shapeHeight: number,
  imageAspect: number,
): PatternTileSize {
  if (
    !(shapeWidth > 0) || !(shapeHeight > 0) ||
    !(imageAspect > 0) || !Number.isFinite(imageAspect)
  ) return { tileW: 1, tileH: 1 }
  return {
    tileW: Math.max(1, (shapeHeight * imageAspect) / shapeWidth),
    tileH: Math.max(1, shapeWidth / (imageAspect * shapeHeight)),
  }
}

export interface PatternPanLimits {
  /** Dịch ngang tối đa (đơn vị tỉ lệ theo chiều rộng shape): >= 0. */
  maxPanX: number
  /** Dịch dọc tối đa (đơn vị tỉ lệ theo chiều cao shape): >= 0. */
  maxPanY: number
}

/**
 * Giới hạn pan hình trong shape theo TRUE COVER — hàm thuần dùng chung cho
 * slider panel (ShapeStylePanel) và kéo/lăn double-click
 * (useShapePatternAdjust). Ảnh sau transform chiếm [leftX, leftX + s*tileW]
 * ngang, với leftX = s*(1-tileW)/2 + 0.5 - 0.5*s + offsetX; để khung [0,1]
 * luôn phủ kín (không lọt mép tile gây lặp/trống) thì offsetX phải nằm
 * trong ±(s*tileW - 1)/2, tương tự dọc ±(s*tileH - 1)/2. Công thức cũ
 * ±(s-1)/2 chỉ đúng khi tile = 1×1 (ảnh vừa khít khung); ở scale=1 mà ảnh
 * tràn tile (vd shape hẹp cao + ảnh ngang, tileW = 6,25) thì công thức cũ
 * cho 0 và khóa cứng slider oan. Khi thiếu tỉ lệ ảnh, tile = 1×1 nên ra
 * đúng công thức cũ (khớp render slice cũ).
 */
export function getPatternPanLimits(
  shapeWidth: number,
  shapeHeight: number,
  imageAspect: number,
  scale: number,
): PatternPanLimits {
  const { tileW, tileH } = getPatternTileSize(shapeWidth, shapeHeight, imageAspect)
  return {
    maxPanX: Math.max(0, (scale * tileW - 1) / 2),
    maxPanY: Math.max(0, (scale * tileH - 1) / 2),
  }
}

/**
 * Độ phóng mới của ảnh pattern sau 1 nhịp lăn chuột (double-click chỉnh
 * hình trong shape, useShapePatternAdjust) — hàm thuần dùng chung để
 * harness kiểm chứng được. Bước CỘNG cố định, tuyến tính: 0,1 mỗi nấc
 * chuẩn (deltaY ≈ ±100 px), kẹp [1, 3]; deltaMode = 1 (đơn vị dòng,
 * Firefox) thì quy 3 dòng ≈ 1 nấc. Bản cũ nhân theo hàm mũ
 * scale * exp(-deltaY * 0.0015): bước nhảy tỉ lệ với deltaY và với scale
 * hiện tại — chuột/trackpad nhạy (deltaY 200–400 một nhịp) thì 1 nhịp đã
 * nhân ~1,35–1,82×, 2 nhịp từ 1 lên ~2,5–2,7, không chỉnh tinh được.
 */
export const PATTERN_WHEEL_MIN_SCALE = 1
export const PATTERN_WHEEL_MAX_SCALE = 3
const PATTERN_WHEEL_STEP_PER_NOTCH = 0.1
const PATTERN_WHEEL_DELTA_PER_NOTCH = 100

export function calcPatternWheelScale(
  oldScale: number,
  deltaY: number,
  deltaMode = 0,
): number {
  const deltaPx = deltaMode === 1 ? deltaY * (PATTERN_WHEEL_DELTA_PER_NOTCH / 3) : deltaY
  const next = oldScale - deltaPx * (PATTERN_WHEEL_STEP_PER_NOTCH / PATTERN_WHEEL_DELTA_PER_NOTCH)
  return Math.min(PATTERN_WHEEL_MAX_SCALE, Math.max(PATTERN_WHEEL_MIN_SCALE, next))
}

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

  // 2. Rect ảnh trong tile: p -> scale*p + (0.5 - 0.5*scale + offset)
  //    (PatternDefs.vue nướng transform này vào x/y/width/height của <image>).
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
