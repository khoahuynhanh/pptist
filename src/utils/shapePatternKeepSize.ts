// Bù patternScale / patternOffsetX / patternOffsetY khi resize shape có bật
// "Giữ nguyên cỡ hình khi đổi cỡ shape" (patternKeepSize).
//
// Cách làm: giữ nguyên objectBoundingBox + công thức render của PatternDefs
// (không dùng userSpaceOnUse, vì viewBox của shape thay đổi theo kích thước
// shape khi resize nên userSpaceOnUse cũng không giữ được cỡ tuyệt đối).
// Thay vào đó, mỗi lần resize tính lại scale/offset sao cho hình hiển thị
// giữ nguyên kích thước tuyệt đối (px) VÀ giữ nguyên vị trí trên canvas
// (neo theo tọa độ slide — hình đứng yên, shape chỉ cắt bớt phần thừa).
//
// Quy ước render (PatternDefs.vue): khi biết tỉ lệ ảnh, ảnh phủ kín khung
// shape theo TRUE COVER (xem getPatternTileSize trong shapePatternCrop.ts),
// rồi patternTransform scale(scale) + dịch offset (tỉ lệ theo kích thước
// shape, 0 = căn giữa). Khi thiếu tỉ lệ ảnh (shape cũ gán ảnh trước khi có
// tính năng đo aspect), PatternDefs fallback về render slice cũ — bù lúc đó
// dùng fallback a = tỉ lệ shape lúc bắt đầu kéo (xem dưới), chỉ là xấp xỉ
// vì slice méo theo khung; shape mới (đã đo aspect khi gán ảnh / bật
// toggle) thì bù chính xác. Suy ra:
// - Hình hiển thị rộng (px) = scale * max(W, H * a), với a = iw/ih.
// - Tâm hình trên canvas = tâm shape + R(θ)·(offsetX * W, offsetY * H),
//   với θ = góc xoay của shape.
//
// Giới hạn đã biết:
// - scale bù chỉ kẹp dưới >= 1: dưới 1 thì tile pattern nhỏ hơn khung sẽ
//   lặp hình. Khi shape phóng to vượt quá cỡ hình thì hình đành phóng theo
//   shape từ điểm đó (không giữ được cỡ tuyệt đối nữa).
// - scale bù KHÔNG kẹp trên: có thể vượt 3, khi đó slider "Độ phóng" chỉ
//   hiển thị ở max (Slider tự kẹp thumb 0–100%); lần chỉnh slider / lăn
//   chuột sau sẽ đặt lại scale — chấp nhận được.

export interface KeepSizePatternOrigin {
  /** Tỉ lệ iw/ih của ảnh pattern; thiếu thì fallback về tỉ lệ shape lúc bắt đầu kéo. */
  imageAspect?: number
  /** patternScale lúc bắt đầu kéo (1 = vừa khít). */
  patternScale?: number
  /** patternOffsetX lúc bắt đầu kéo. */
  patternOffsetX?: number
  /** patternOffsetY lúc bắt đầu kéo. */
  patternOffsetY?: number
  /** Vị trí / kích thước shape lúc bắt đầu kéo. */
  left: number
  top: number
  width: number
  height: number
  /** Góc xoay của shape (độ). */
  rotate?: number
}

export interface KeepSizePatternTarget {
  /** Vị trí / kích thước shape sau khi tính resize. */
  left: number
  top: number
  width: number
  height: number
}

export interface KeepSizePatternResult {
  patternScale: number
  patternOffsetX: number
  patternOffsetY: number
}

/**
 * Tính patternScale/offset mới để hình trong shape giữ nguyên cỡ và vị trí
 * trên canvas sau khi shape đổi từ origin sang target.
 * Hàm thuần (không đụng store/DOM) để test được độc lập.
 */
export function computeKeepSizePatternTransform(
  origin: KeepSizePatternOrigin,
  target: KeepSizePatternTarget,
): KeepSizePatternResult {
  const s0 = origin.patternScale ?? 1
  const ox0 = origin.patternOffsetX ?? 0
  const oy0 = origin.patternOffsetY ?? 0
  const W0 = origin.width
  const H0 = origin.height
  const W1 = target.width
  const H1 = target.height

  // Kích thước không hợp lệ thì giữ nguyên transform cũ.
  if (!(W0 > 0) || !(H0 > 0) || !(W1 > 0) || !(H1 > 0)) {
    return { patternScale: s0, patternOffsetX: ox0, patternOffsetY: oy0 }
  }

  // Tỉ lệ ảnh; shape cũ chưa có aspect (gán ảnh trước khi có tính năng này)
  // thì fallback về tỉ lệ shape lúc bắt đầu kéo.
  const a = origin.imageAspect && origin.imageAspect > 0
    ? origin.imageAspect
    : W0 / H0

  // 1. Scale mới: giữ rộng hình hiển thị s * max(W, H*a) không đổi.
  const cover0 = Math.max(W0, H0 * a)
  const cover1 = Math.max(W1, H1 * a)
  let s1 = s0 * cover0 / cover1
  // Kẹp dưới >= 1 (xem giới hạn ở đầu file); không kẹp trên.
  if (s1 < 1) s1 = 1

  // 2. Offset mới: neo tâm hình theo tọa độ canvas, có tính xoay.
  // Tâm hình cũ trên canvas C = tâm shape cũ + R(θ)·(ox0*W0, oy0*H0);
  // tâm local mới cần = R(-θ)·(C - tâm shape mới) = (ox1*W1, oy1*H1).
  const theta = ((origin.rotate ?? 0) * Math.PI) / 180
  const cos = Math.cos(theta)
  const sin = Math.sin(theta)
  const cx = origin.left + W0 / 2 + cos * ox0 * W0 - sin * oy0 * H0
  const cy = origin.top + H0 / 2 + sin * ox0 * W0 + cos * oy0 * H0
  const dx = cx - (target.left + W1 / 2)
  const dy = cy - (target.top + H1 / 2)
  const lx = cos * dx + sin * dy
  const ly = -sin * dx + cos * dy
  let ox1 = lx / W1
  let oy1 = ly / H1

  // 3. Kẹp phủ kín (tránh mép tile lọt vào khung gây lặp hình): nửa rộng /
  // nửa cao của hình theo tỉ lệ shape phải phủ hết [0, 1] quanh tâm mới.
  // Kẹp này chính xác hơn clampPan ±(scale-1)/2 của slider/double-click,
  // chỉ dùng trong đường bù resize, không đổi clampPan hiện có.
  const halfW = (s1 * cover1) / (2 * W1)
  const halfH = (s1 * cover1) / (2 * a * H1)
  const maxOx = Math.max(0, halfW - 0.5)
  const maxOy = Math.max(0, halfH - 0.5)
  ox1 = Math.min(Math.max(ox1, -maxOx), maxOx)
  oy1 = Math.min(Math.max(oy1, -maxOy), maxOy)

  return { patternScale: s1, patternOffsetX: ox1, patternOffsetY: oy1 }
}
