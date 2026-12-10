// Gộp / cắt shape kiểu PowerPoint bằng paper.js (boolean trên path thật,
// giữ nguyên đường cong) — chỉ tải khi gọi (dynamic import, không nặng lúc mở app).
//
// - Hợp nhất (Union): gộp tất cả shape thành 1 shape (không giao nhau thì
//   1 shape nhiều subpath).
// - Chia nhỏ (Fragment): cắt tất cả shape tại mọi giao điểm, mỗi mảnh là 1
//   shape riêng, fill của mảnh = fill của shape trên cùng phủ lên mảnh đó
//   (đúng cách PowerPoint làm).
//
// Cách làm: đưa mỗi shape về tọa độ slide trước (scale theo viewBox → lật →
// xoay quanh tâm khung → tịnh tiến (left, top), đúng thứ tự ShapeElement
// render), rồi chạy boolean trong một PaperScope headless riêng.
// Kết quả trả về dạng mảnh (path tuyệt đối M/L/C/Z, gốc tại góc trái-trên
// của khung mới) để hook tự dựng PPTShapeElement.

import type { PPTShapeElement } from '@/types/slides'
import { normalizePathToEditCommands, encodeEditCommands, type EditCommand } from './svgPathParser'
import { updateShapePathData } from './shapePath'

// paper.js chỉ dùng qua dynamic import; kiểu any để khỏi ràng buộc với
// .d.ts của thư viện (UMD) — mọi hàm dưới đây đều thuần và có test bun.
/* eslint-disable @typescript-eslint/no-explicit-any */

/** Một mảnh kết quả sau phép boolean: path đã đưa về gốc khung mới. */
export interface BooleanPiece {
  /** Path tuyệt đối M/L/C/Z, gốc (0,0) tại góc trái-trên của khung mới. */
  path: string
  left: number
  top: number
  width: number
  height: number
  /** Chỉ số shape gốc trong mảng đầu vào (để hook lấy fill/outline). */
  sourceIndex: number
}

/** Vượt ngưỡng node này thì hook hỏi xác nhận trước khi chạy (tránh chờ lâu). */
export const BOOLEAN_NODE_WARN_THRESHOLD = 5000

/** Shape chỉ có viền (fill trong suốt): boolean tính trên diện tích fill nên
 *  sai với mắt nhìn → chặn ở v1. */
export const isStrokeOnlyShape = (el: PPTShapeElement): boolean => el.fill === 'transparent'

/** Lấy path + viewBox thật của shape (giải pathFormula trước, như shapeToSvg). */
const resolveShapePath = (el: PPTShapeElement): { viewBox: [number, number], path: string } => {
  const resolved = updateShapePathData(el, el.width, el.height)
  if (resolved) return resolved
  return { viewBox: el.viewBox, path: el.path }
}

/** Đếm tổng số lệnh M/L/C của các shape (xấp xỉ số node để cảnh báo hiệu năng). */
export const countBooleanNodes = (shapes: PPTShapeElement[]): number => {
  let total = 0
  for (const el of shapes) {
    try {
      total += normalizePathToEditCommands(resolveShapePath(el).path).length
    }
    catch {
      // Path lỗi thì boolean sẽ báo lỗi sau; không tính vào đây.
    }
  }
  return total
}

/** Biến đổi 1 điểm viewBox → tọa độ slide (đúng thứ tự ShapeElement render:
 *  scale theo viewBox → lật → xoay quanh tâm khung → tịnh tiến (left, top)). */
const toSlidePoint = (
  x: number, y: number, el: PPTShapeElement, viewBox: [number, number],
): { x: number, y: number } => {
  let px = (x * el.width) / viewBox[0]
  let py = (y * el.height) / viewBox[1]
  if (el.flipH) px = el.width - px
  if (el.flipV) py = el.height - py
  if (el.rotate) {
    const rad = (el.rotate * Math.PI) / 180
    const cos = Math.cos(rad)
    const sin = Math.sin(rad)
    const cx = el.width / 2
    const cy = el.height / 2
    const dx = px - cx
    const dy = py - cy
    px = cx + dx * cos - dy * sin
    py = cy + dx * sin + dy * cos
  }
  return { x: px + el.left, y: py + el.top }
}

/** Đưa path của shape về tọa độ slide (chuỗi d tuyệt đối M/L/C/Z). */
const toSlideSpacePath = (el: PPTShapeElement): string => {
  const { viewBox, path } = resolveShapePath(el)
  const commands = normalizePathToEditCommands(path)
  const out: EditCommand[] = commands.map(cmd => {
    if (cmd.type === 'Z') return cmd
    if (cmd.type === 'C') {
      const c1 = toSlidePoint(cmd.x1, cmd.y1, el, viewBox)
      const c2 = toSlidePoint(cmd.x2, cmd.y2, el, viewBox)
      const p = toSlidePoint(cmd.x, cmd.y, el, viewBox)
      return { type: 'C', x: p.x, y: p.y, x1: c1.x, y1: c1.y, x2: c2.x, y2: c2.y }
    }
    const p = toSlidePoint(cmd.x, cmd.y, el, viewBox)
    return { type: cmd.type, x: p.x, y: p.y }
  })
  return encodeEditCommands(out)
}

/** Tải paper.js (dynamic import) rồi tạo một PaperScope headless riêng. */
const createScope = async (): Promise<any> => {
  const mod = await import('paper')
  const paper = (mod as unknown as { default?: typeof mod }).default ?? mod
  const scope = new paper.PaperScope()
  scope.setup(new paper.Size(2000, 2000))
  return scope
}

/** Các subpath con của 1 kết quả boolean (Path → chính nó, CompoundPath → children). */
const resultChildren = (result: any): any[] => {
  if (!result) return []
  return result.className === 'CompoundPath' ? (result.children ?? []).slice() : [result]
}

/**
 * Tách 1 kết quả boolean (có thể nhiều subpath rời nhau, có lỗ) thành các
 * thành phần liên thông: mỗi thành phần = 1 subpath ngoài + các lỗ trực tiếp
 * nằm trong nó (đảo ngược chiều như paper.js đã làm, tô nonzero vẫn ra lỗ).
 * Dùng điểm interiorPoint + contains để xác định lồng nhau; diện tích làm
 * mốc để điểm trong của lỗ không nhầm thành cha của shape ngoài.
 */
const splitComponents = (scope: any, result: any): any[] => {
  const kids = resultChildren(result).filter((k: any) => Math.abs(k.area) > 0.5)
  if (kids.length <= 1) return kids

  const info = kids.map((k: any) => ({ area: Math.abs(k.area), ip: k.interiorPoint }))
  const parent: number[] = new Array(kids.length).fill(-1)
  for (let i = 0; i < kids.length; i++) {
    let best = -1
    for (let j = 0; j < kids.length; j++) {
      if (i === j) continue
      if (info[j].area > info[i].area && kids[j].contains(info[i].ip)) {
        if (best === -1 || info[j].area < info[best].area) best = j
      }
    }
    parent[i] = best
  }

  const roots: number[] = []
  for (let i = 0; i < kids.length; i++) {
    if (parent[i] === -1) roots.push(i)
  }
  return roots.map(r => {
    const members = [r]
    for (let i = 0; i < kids.length; i++) {
      let p = parent[i]
      let guard = 0
      while (p !== -1 && p !== r && guard++ < 10) p = parent[p]
      if (p === r && i !== r) members.push(i)
    }
    if (members.length === 1) return kids[r]
    const comp = new scope.CompoundPath()
    members.forEach(i => comp.addChild(kids[i].clone()))
    return comp
  })
}

/** Đổi 1 kết quả boolean (slide space) thành mảnh: bbox → khung mới, path về gốc. */
const resultToPiece = (result: any, sourceIndex: number): BooleanPiece | null => {
  if (!result || Math.abs(result.area) < 0.5) return null
  const bounds = result.bounds
  if (!bounds || !(bounds.width > 0) || !(bounds.height > 0)) return null
  // pathData của paper dùng lệnh tương đối → chuẩn hóa về tuyệt đối M/L/C/Z.
  let commands: EditCommand[]
  try {
    commands = normalizePathToEditCommands(result.pathData)
  }
  catch {
    return null
  }
  const origin: EditCommand[] = commands.map(cmd => {
    if (cmd.type === 'Z') return cmd
    if (cmd.type === 'C') {
      return {
        type: 'C',
        x: cmd.x - bounds.x, y: cmd.y - bounds.y,
        x1: cmd.x1 - bounds.x, y1: cmd.y1 - bounds.y,
        x2: cmd.x2 - bounds.x, y2: cmd.y2 - bounds.y,
      }
    }
    return { type: cmd.type, x: cmd.x - bounds.x, y: cmd.y - bounds.y }
  })
  return {
    path: encodeEditCommands(origin),
    left: bounds.x,
    top: bounds.y,
    width: bounds.width,
    height: bounds.height,
    sourceIndex,
  }
}

/** Hợp nhất: gộp tất cả shape thành 1 mảnh (nhiều subpath nếu không giao nhau).
 *  Mảng đầu vào theo thứ tự slide (cuối = trên cùng) — fill lấy từ shape trên cùng. */
export const unionShapes = async (shapes: PPTShapeElement[]): Promise<BooleanPiece[]> => {
  if (shapes.length < 2) throw new Error('Cần chọn ít nhất 2 hình để hợp nhất.')
  const scope = await createScope()
  const paths = shapes.map(el => new scope.Path(toSlideSpacePath(el)))
  const result = paths[0].unite(paths.slice(1))
  const piece = resultToPiece(result, shapes.length - 1)
  return piece ? [piece] : []
}

/**
 * Chia nhỏ: cắt tất cả shape tại mọi giao điểm thành các mảnh nguyên tử.
 * Thuật toán tăng dần theo thứ tự z (dưới → trên): mỗi shape mới cắt mọi vùng
 * hiện có thành (vùng − shape) giữ chủ cũ và (vùng ∩ shape) đổi chủ thành
 * shape mới; phần shape mới chưa bị vùng nào phủ cũng thành vùng riêng.
 * Chủ của mảnh = shape trên cùng phủ lên mảnh đó → fill đúng kiểu PowerPoint.
 * Mảng đầu vào theo thứ tự slide (cuối = trên cùng).
 */
export const fragmentShapes = async (shapes: PPTShapeElement[]): Promise<BooleanPiece[]> => {
  if (shapes.length < 2) throw new Error('Cần chọn ít nhất 2 hình để chia nhỏ.')
  const scope = await createScope()
  const paths = shapes.map(el => new scope.Path(toSlideSpacePath(el)))

  let regions: Array<{ path: any, owner: number }> = [{ path: paths[0], owner: 0 }]
  for (let j = 1; j < paths.length; j++) {
    const cutter = paths[j]
    const next: Array<{ path: any, owner: number }> = []
    for (const region of regions) {
      for (const piece of splitComponents(scope, region.path.subtract(cutter))) {
        if (Math.abs(piece.area) > 0.5) next.push({ path: piece, owner: region.owner })
      }
      for (const piece of splitComponents(scope, region.path.intersect(cutter))) {
        if (Math.abs(piece.area) > 0.5) next.push({ path: piece, owner: j })
      }
    }
    let cutterMinus: any = cutter
    for (const region of regions) cutterMinus = cutterMinus.subtract(region.path)
    for (const piece of splitComponents(scope, cutterMinus)) {
      if (Math.abs(piece.area) > 0.5) next.push({ path: piece, owner: j })
    }
    regions = next
  }

  const pieces: BooleanPiece[] = []
  for (const region of regions) {
    const piece = resultToPiece(region.path, region.owner)
    if (piece) pieces.push(piece)
  }
  return pieces
}

/** Dựng operand paper.js cho 1 path: path nhiều subpath (hình có lỗ) phải
 *  dùng CompoundPath — paper.js boolean trên Path nhiều subpath cho kết
 *  quả sai (probe donut: intersect lệch 417, subtract vỡ thành 2 mảnh
 *  nhỏ thay vì 1 hình chữ C). Path 1 subpath thì dùng Path thường. */
const toPaperPath = (scope: any, d: string): any => {
  let commands: EditCommand[]
  try {
    commands = normalizePathToEditCommands(d)
  }
  catch {
    return new scope.Path(d)
  }
  const groups: EditCommand[][] = []
  for (const cmd of commands) {
    if (cmd.type === 'M' || groups.length === 0) groups.push([])
    groups[groups.length - 1].push(cmd)
  }
  if (groups.length <= 1) return new scope.Path(d)
  return new scope.CompoundPath({
    children: groups.map(g => new scope.Path(encodeEditCommands(g))),
  })
}

/**
 * Tách 1 shape theo vùng lasso (đa giác kín, tọa độ slide): trả về các
 * mảnh nằm trong vùng và các mảnh nằm ngoài vùng. Đường cong được giữ
 * nguyên (boolean trên path thật bằng paper.js, như hợp nhất/chia nhỏ).
 * Mảnh trả về dạng BooleanPiece, sourceIndex = 0 (chỉ có 1 shape gốc).
 */
export const splitShapeByRegion = async (
  el: PPTShapeElement,
  region: Array<{ x: number, y: number }>,
): Promise<{ inside: BooleanPiece[], outside: BooleanPiece[] }> => {
  if (isStrokeOnlyShape(el)) throw new Error('Chưa tách được hình chỉ có viền (không có màu nền)')
  if (region.length < 3) throw new Error('Vùng chọn cần ít nhất 3 điểm.')
  // Diện tích vùng (công thức dây giày) ~0 → lasso quá nhỏ, không cắt được.
  let area2 = 0
  for (let i = 0; i < region.length; i++) {
    const a = region[i]
    const b = region[(i + 1) % region.length]
    area2 += a.x * b.y - b.x * a.y
  }
  if (Math.abs(area2) / 2 < 0.5) throw new Error('Vùng chọn quá nhỏ, hãy vẽ vùng lớn hơn.')

  const scope = await createScope()
  const shapePath = toPaperPath(scope, toSlideSpacePath(el))
  const lassoPath = new scope.Path({
    segments: region.map(p => [p.x, p.y]),
    closed: true,
  })
  const toPieces = (result: any): BooleanPiece[] =>
    splitComponents(scope, result)
      .map(piece => resultToPiece(piece, 0))
      .filter((piece): piece is BooleanPiece => piece !== null)
  return {
    inside: toPieces(shapePath.intersect(lassoPath)),
    outside: toPieces(shapePath.subtract(lassoPath)),
  }
}

/** Kết quả làm mượt: ok + path mới, hoặc không ok + lý do để báo rõ. */
export type SmoothResult =
  | { ok: true, path: string }
  | { ok: false, reason: 'too-few-points' | 'bad-path' | 'unchanged' }

/** Khoảng cách từ điểm tới đoạn thẳng (dùng khi lược bỏ điểm neo thừa). */
const pointToSegmentDistance = (p: { x: number, y: number }, a: { x: number, y: number }, b: { x: number, y: number }) => {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const len2 = dx * dx + dy * dy
  if (len2 === 0) return Math.hypot(p.x - a.x, p.y - a.y)
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2))
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy))
}

/**
 * Làm mượt kiểu Illustrator Smooth, CHỈ chạm vùng răng cưa: điểm neo nào
 * rẽ gấp (>30°) và đổi chiều liên tục (dấu rẽ xen kẽ — dấu hiệu răng cưa)
 * mới được lọc + lược bỏ; góc nhọn có chủ đích (rẽ cùng chiều) và vùng
 * vốn mượt giữ nguyên tuyệt đối. Sau đó bo tròn toàn path và co/giãn đều
 * về đúng khung gốc. Giữ nguyên viewBox/khung — chỉ đổi dữ liệu path.
 */
export const smoothShapePath = async (el: PPTShapeElement): Promise<SmoothResult> => {
  const { path } = resolveShapePath(el)
  let commands: EditCommand[]
  try {
    commands = normalizePathToEditCommands(path)
  }
  catch {
    return { ok: false, reason: 'bad-path' }
  }
  if (commands.filter(cmd => cmd.type !== 'Z').length < 3) return { ok: false, reason: 'too-few-points' }
  const scope = await createScope()
  let item: any
  try {
    item = new scope.Path(path)
  }
  catch {
    return { ok: false, reason: 'bad-path' }
  }
  const paths: any[] = item.className === 'CompoundPath' ? (item.children ?? []) : [item]
  const totalSegments = paths.reduce((n, p) => n + (p.segments?.length ?? 0), 0)
  if (totalSegments < 3) return { ok: false, reason: 'too-few-points' }
  const origBounds = item.bounds
  const origW = origBounds?.width ?? 0
  const origH = origBounds?.height ?? 0
  if (!(origW > 0) || !(origH > 0)) return { ok: false, reason: 'bad-path' }
  const tolerance = Math.max(origW, origH) * 0.01
  let jaggedCount = 0
  paths.forEach(p => {
    const segs = p.segments ?? []
    const n = segs.length
    if (n < 3) return
    const closed = !!p.closed
    const pts = segs.map((s: any) => s.point.clone())
    // Góc rẽ + dấu rẽ tại mỗi điểm neo.
    const angles: number[] = []
    const signs: number[] = []
    for (let i = 0; i < n; i++) {
      if (!closed && (i === 0 || i === n - 1)) { angles.push(0); signs.push(0); continue }
      const p0 = pts[(i - 1 + n) % n]
      const p1 = pts[i]
      const p2 = pts[(i + 1) % n]
      const v1x = p1.x - p0.x, v1y = p1.y - p0.y
      const v2x = p2.x - p1.x, v2y = p2.y - p1.y
      const cross = v1x * v2y - v1y * v2x
      const dot = v1x * v2x + v1y * v2y
      angles.push(Math.atan2(Math.abs(cross), dot) * 180 / Math.PI)
      signs.push(cross >= 0 ? 1 : -1)
    }
    // Răng cưa = rẽ gấp (>30°) và đổi chiều so với điểm kề.
    const jagged = angles.map((a, i) => {
      if (a <= 30) return false
      const prev = signs[(i - 1 + n) % n]
      const next = signs[(i + 1) % n]
      return signs[i] !== prev || signs[i] !== next
    })
    jaggedCount += jagged.filter(Boolean).length
    if (!jagged.some(Boolean)) return
    // 1) Lọc điểm neo răng cưa: trung bình có trọng số với 2 điểm kề
    // (0.25/0.5/0.25) — triệt răng cưa tần số cao, giữ dáng tổng thể.
    segs.forEach((s: any, i: number) => {
      if (!jagged[i]) return
      const prev = pts[(i - 1 + n) % n]
      const cur = pts[i]
      const next = pts[(i + 1) % n]
      s.point = new scope.Point(
        0.25 * prev.x + 0.5 * cur.x + 0.25 * next.x,
        0.25 * prev.y + 0.5 * cur.y + 0.25 * next.y,
      )
    })
    // 2) Lược bỏ CHỈ điểm răng cưa nằm gần đường nối 2 điểm kề.
    let changed = true
    while (changed) {
      changed = false
      const cur = p.segments ?? []
      for (let i = 0; i < cur.length; i++) {
        if (!jagged[i]) continue
        const prev = cur[(i - 1 + cur.length) % cur.length].point
        const next = cur[(i + 1) % cur.length].point
        if (pointToSegmentDistance(cur[i].point, prev, next) < tolerance) {
          cur[i].remove()
          jagged.splice(i, 1)
          changed = true
          break
        }
      }
    }
    // 3) Bo tròn góc.
    p.smooth({ type: 'continuous' })
  })
  if (jaggedCount === 0) return { ok: false, reason: 'unchanged' }
  // 4) Co/giãn đều về đúng khung gốc (bù phần hình bị co lại khi lọc).
  // Lấy min để không méo hình: chỉ phóng to theo chiều co nhiều nhất.
  const newBounds = item.bounds
  if (newBounds && newBounds.width > 0 && newBounds.height > 0) {
    const sx = origW / newBounds.width
    const sy = origH / newBounds.height
    const s = Math.min(Math.max(Math.min(sx, sy), 0.8), 1.25)
    if (Math.abs(s - 1) > 0.001) item.scale(s, newBounds.center)
  }
  let smoothed: EditCommand[]
  try {
    smoothed = normalizePathToEditCommands(item.pathData)
  }
  catch {
    return { ok: false, reason: 'bad-path' }
  }
  const encoded = encodeEditCommands(smoothed)
  const original = encodeEditCommands(commands)
  if (encoded === original) return { ok: false, reason: 'unchanged' }
  return { ok: true, path: encoded }
}
