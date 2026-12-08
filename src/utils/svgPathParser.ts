import { SVGPathData, SVGPathDataTransformer } from 'svg-pathdata'

/**
 * 解析SVG路径，并将圆弧（A）类型的路径转为三次贝塞尔（C）类型的路径
 * @param d SVG path d属性
 */
export const toPoints = (d: string) => {
  const pathData = new SVGPathData(d)
    .transform(SVGPathDataTransformer.TO_ABS())
    .transform(SVGPathDataTransformer.NORMALIZE_HVZ())
    .transform(SVGPathDataTransformer.NORMALIZE_ST())
    .transform(SVGPathDataTransformer.QT_TO_C())
    .transform(SVGPathDataTransformer.A_TO_C())

  const points = []

  for (const item of pathData.commands) {
    if (item.type === SVGPathData.MOVE_TO) {
      points.push({
        x: item.x,
        y: item.y,
        type: 'M',
        relative: false,
      })
    }
    else if (item.type === SVGPathData.LINE_TO) {
      points.push({
        x: item.x,
        y: item.y,
        type: 'L',
        relative: false,
      })
    }
    else if (item.type === SVGPathData.CURVE_TO) {
      points.push({
        x: item.x,
        y: item.y,
        type: 'C',
        relative: false,
        curve: {
          type: 'cubic',
          x1: item.x1,
          y1: item.y1,
          x2: item.x2,
          y2: item.y2,
        },
      })
    }
    else if (item.type === SVGPathData.CLOSE_PATH) {
      points.push({
        close: true,
        type: 'Z',
      })
    }
  }

  return points
}

export const getSvgPathRange = (path: string) => {
  try {
    const pathData = new SVGPathData(path)
      .transform(SVGPathDataTransformer.TO_ABS())
      .transform(SVGPathDataTransformer.NORMALIZE_HVZ())
      .transform(SVGPathDataTransformer.NORMALIZE_ST())
      .transform(SVGPathDataTransformer.QT_TO_C())
      .transform(SVGPathDataTransformer.A_TO_C())

    const xList: number[] = []
    const yList: number[] = []
    for (const item of pathData.commands) {
      if ('x' in item) xList.push(item.x)
      if ('y' in item) yList.push(item.y)
    }
    return {
      minX: Math.min(...xList),
      minY: Math.min(...yList),
      maxX: Math.max(...xList),
      maxY: Math.max(...yList),
    }
  }
  catch {
    return {
      minX: 0,
      minY: 0,
      maxX: 0,
      maxY: 0,
    }
  }
}

export type SvgPoints = ReturnType<typeof toPoints>

/** Làm tròn tới 2 chữ số thập phân (tránh số lẻ dài sau khi kéo node); -0 về 0. */
const round2 = (value: number) => {
  const rounded = Math.round(value * 100) / 100
  return rounded === 0 ? 0 : rounded
}

/** Một lệnh path sau chuẩn hóa (chỉ gồm M/L/C/Z tuyệt đối). */
export type EditCommand =
  | { type: 'M', x: number, y: number }
  | { type: 'L', x: number, y: number }
  | { type: 'C', x: number, y: number, x1: number, y1: number, x2: number, y2: number }
  | { type: 'Z' }

/** Node neo trên đường viền shape: đỉnh (điểm cuối lệnh) hoặc điểm điều khiển của C. */
export interface ShapePathNode {
  commandIndex: number
  kind: 'vertex' | 'control'
  control?: 'c1' | 'c2'
  x: number
  y: number
}

/**
 * Chuẩn hóa path SVG về các lệnh tuyệt đối M/L/C/Z (cùng phép chuẩn hóa như
 * toPoints: H/V→L, S/T→C, Q→C, A→C) để chỉnh sửa từng đỉnh.
 */
export const normalizePathToEditCommands = (d: string): EditCommand[] => {
  const pathData = new SVGPathData(d)
    .transform(SVGPathDataTransformer.TO_ABS())
    .transform(SVGPathDataTransformer.NORMALIZE_HVZ())
    .transform(SVGPathDataTransformer.NORMALIZE_ST())
    .transform(SVGPathDataTransformer.QT_TO_C())
    .transform(SVGPathDataTransformer.A_TO_C())

  const commands: EditCommand[] = pathData.commands.map(cmd => {
    if (cmd.type === SVGPathData.MOVE_TO) return { type: 'M', x: cmd.x, y: cmd.y }
    if (cmd.type === SVGPathData.LINE_TO) return { type: 'L', x: cmd.x, y: cmd.y }
    if (cmd.type === SVGPathData.CURVE_TO) return { type: 'C', x: cmd.x, y: cmd.y, x1: cmd.x1, y1: cmd.y1, x2: cmd.x2, y2: cmd.y2 }
    return { type: 'Z' }
  })

  // NORMALIZE_HVZ "mở" lệnh đóng path (Z) thành L về điểm đầu subpath — viết
  // lại thành Z để không sinh node neo trùng với điểm M (kéo node đó sẽ hở path).
  // Chỉ đổi L cuối subpath (L về đúng điểm đầu và sau nó là hết hoặc M mới);
  // L về điểm đầu ở giữa subpath thì giữ nguyên.
  let startX = 0
  let startY = 0
  commands.forEach((cmd, index) => {
    if (cmd.type === 'M') {
      startX = cmd.x
      startY = cmd.y
    }
    else if (cmd.type === 'L') {
      const next = commands[index + 1]
      if (cmd.x === startX && cmd.y === startY && (!next || next.type === 'M')) {
        commands[index] = { type: 'Z' }
      }
    }
  })

  return commands
}

/** Dựng lại chuỗi path từ các lệnh đã chuẩn hóa. */
export const encodeEditCommands = (commands: EditCommand[]): string => {
  return commands.map(cmd => {
    if (cmd.type === 'M') return `M ${round2(cmd.x)} ${round2(cmd.y)}`
    if (cmd.type === 'L') return `L ${round2(cmd.x)} ${round2(cmd.y)}`
    if (cmd.type === 'C') return `C ${round2(cmd.x1)} ${round2(cmd.y1)} ${round2(cmd.x2)} ${round2(cmd.y2)} ${round2(cmd.x)} ${round2(cmd.y)}`
    return 'Z'
  }).join(' ')
}

/**
 * Lấy danh sách node neo của path: 1 node đỉnh cho mỗi điểm cuối lệnh M/L/C,
 * cộng 2 node điều khiển cho mỗi lệnh C. Tọa độ theo hệ viewBox của path.
 * Path lỗi thì trả về [].
 */
export const getPathNodes = (d: string): ShapePathNode[] => {
  try {
    const commands = normalizePathToEditCommands(d)
    const nodes: ShapePathNode[] = []
    commands.forEach((cmd, commandIndex) => {
      if (cmd.type === 'M' || cmd.type === 'L') {
        nodes.push({ commandIndex, kind: 'vertex', x: cmd.x, y: cmd.y })
      }
      else if (cmd.type === 'C') {
        nodes.push({ commandIndex, kind: 'control', control: 'c1', x: cmd.x1, y: cmd.y1 })
        nodes.push({ commandIndex, kind: 'control', control: 'c2', x: cmd.x2, y: cmd.y2 })
        nodes.push({ commandIndex, kind: 'vertex', x: cmd.x, y: cmd.y })
      }
    })
    return nodes
  }
  catch {
    return []
  }
}

/**
 * Dời 1 node neo theo delta (đơn vị viewBox), tính từ mảng lệnh gốc (không
 * cộng dồn). Kéo đỉnh thì các điểm điều khiển kề đỉnh cũng dời theo cùng
 * delta để giữ dáng cong cục bộ: x2/y2 của chính lệnh C này (gần đỉnh cuối)
 * và x1/y1 của lệnh C kế tiếp (gần đỉnh đầu của nó). Kéo điểm điều khiển thì
 * chỉ dời đúng điểm đó. Trả về mảng lệnh mới, không sửa mảng gốc.
 */
export const movePathNode = (commands: EditCommand[], node: ShapePathNode, dx: number, dy: number): EditCommand[] => {
  const newCommands: EditCommand[] = commands.map(cmd => ({ ...cmd }))
  const cmd = newCommands[node.commandIndex]
  if (!cmd) return newCommands

  if (node.kind === 'vertex') {
    if (cmd.type === 'M' || cmd.type === 'L' || cmd.type === 'C') {
      const originCmd = commands[node.commandIndex]
      if (originCmd.type === 'M' || originCmd.type === 'L' || originCmd.type === 'C') {
        cmd.x = originCmd.x + dx
        cmd.y = originCmd.y + dy
        if (cmd.type === 'C' && originCmd.type === 'C') {
          cmd.x2 = originCmd.x2 + dx
          cmd.y2 = originCmd.y2 + dy
        }
        const nextCmd = newCommands[node.commandIndex + 1]
        const originNext = commands[node.commandIndex + 1]
        if (nextCmd && nextCmd.type === 'C' && originNext && originNext.type === 'C') {
          nextCmd.x1 = originNext.x1 + dx
          nextCmd.y1 = originNext.y1 + dy
        }
      }
    }
  }
  else if (node.control === 'c1' || node.control === 'c2') {
    if (cmd.type === 'C') {
      const originCmd = commands[node.commandIndex]
      if (originCmd.type === 'C') {
        if (node.control === 'c1') {
          cmd.x1 = originCmd.x1 + dx
          cmd.y1 = originCmd.y1 + dy
        }
        else {
          cmd.x2 = originCmd.x2 + dx
          cmd.y2 = originCmd.y2 + dy
        }
      }
    }
  }

  return newCommands
}

/**
 * Đổi delta chuột (px màn hình) sang delta trong hệ viewBox của path:
 * chia canvasScale, xoay ngược -rotate (ma trận xoay ngược R(-θ)), chia tỉ
 * lệ render (rộng/viewBox), flip thì đảo dấu theo trục.
 */
export const screenDeltaToViewBox = (
  dxScreen: number,
  dyScreen: number,
  rotateDeg: number,
  renderScaleX: number,
  renderScaleY: number,
  flipH: boolean,
  flipV: boolean,
): { dx: number, dy: number } => {
  const rad = rotateDeg * Math.PI / 180
  const cos = Math.cos(rad)
  const sin = Math.sin(rad)
  let dx = (dxScreen * cos + dyScreen * sin) / renderScaleX
  let dy = (-dxScreen * sin + dyScreen * cos) / renderScaleY
  if (flipH) dx = -dx
  if (flipV) dy = -dy
  return { dx, dy }
}

/** Điểm 2D trong hệ viewBox. */
export interface PathPoint {
  x: number
  y: number
}

const lerpPoint = (a: PathPoint, b: PathPoint, t: number): PathPoint => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
})

/** Điểm trên đường cong Bézier bậc 3 tại t. */
const cubicPointAt = (p0: PathPoint, c1: PathPoint, c2: PathPoint, p3: PathPoint, t: number): PathPoint => {
  const mt = 1 - t
  return {
    x: mt * mt * mt * p0.x + 3 * mt * mt * t * c1.x + 3 * mt * t * t * c2.x + t * t * t * p3.x,
    y: mt * mt * mt * p0.y + 3 * mt * mt * t * c1.y + 3 * mt * t * t * c2.y + t * t * t * p3.y,
  }
}

/**
 * Tách đường cong Bézier bậc 3 tại t bằng de Casteljau — 2 đường cong mới
 * giữ nguyên hình dạng tuyệt đối của đường cong gốc.
 */
export const splitCubicAt = (
  p0: PathPoint,
  c1: PathPoint,
  c2: PathPoint,
  p3: PathPoint,
  t: number,
): { left: EditCommand, right: EditCommand } => {
  const A = lerpPoint(p0, c1, t)
  const B = lerpPoint(c1, c2, t)
  const C = lerpPoint(c2, p3, t)
  const D = lerpPoint(A, B, t)
  const E = lerpPoint(B, C, t)
  const F = lerpPoint(D, E, t)
  return {
    left: { type: 'C', x: F.x, y: F.y, x1: A.x, y1: A.y, x2: D.x, y2: D.y },
    right: { type: 'C', x: p3.x, y: p3.y, x1: E.x, y1: E.y, x2: C.x, y2: C.y },
  }
}

/** Segment gần nhất với một điểm: segmentIndex là index lệnh KẾT THÚC đoạn. */
export interface NearestSegment {
  segmentIndex: number
  t: number
  point: PathPoint
  /** Khoảng cách theo đơn vị đã scale (px màn hình nếu truyền scale render). */
  distance: number
}

/**
 * Tìm đoạn (segment) gần điểm (px, py) nhất trong path đã chuẩn hóa.
 * scaleX/scaleY = số px màn hình trên 1 đơn vị viewBox (mặc định 1 = đo bằng
 * đơn vị viewBox); khoảng cách trả về đo theo đơn vị đã scale để ngưỡng bắt
 * segment (vd 8px màn hình) chính xác dù tỉ lệ render 2 trục khác nhau.
 * Trả null khi path không có đoạn nào.
 */
export const findNearestSegment = (
  commands: EditCommand[],
  px: number,
  py: number,
  scaleX = 1,
  scaleY = 1,
): NearestSegment | null => {
  const distToStraight = (
    x1: number, y1: number, x2: number, y2: number,
  ): { t: number, point: PathPoint, distance: number } => {
    const vx = x2 - x1
    const vy = y2 - y1
    const lenSq = vx * vx + vy * vy
    let t = 0
    if (lenSq > 0) t = Math.min(1, Math.max(0, ((px - x1) * vx + (py - y1) * vy) / lenSq))
    const point = { x: x1 + vx * t, y: y1 + vy * t }
    const dx = (point.x - px) * scaleX
    const dy = (point.y - py) * scaleY
    return { t, point, distance: Math.hypot(dx, dy) }
  }

  let best: NearestSegment | null = null
  let prevX = 0
  let prevY = 0
  let startX = 0
  let startY = 0

  commands.forEach((cmd, index) => {
    if (cmd.type === 'M') {
      prevX = cmd.x
      prevY = cmd.y
      startX = cmd.x
      startY = cmd.y
    }
    else if (cmd.type === 'L') {
      const r = distToStraight(prevX, prevY, cmd.x, cmd.y)
      if (!best || r.distance < best.distance) best = { segmentIndex: index, t: r.t, point: r.point, distance: r.distance }
      prevX = cmd.x
      prevY = cmd.y
    }
    else if (cmd.type === 'C') {
      const p0 = { x: prevX, y: prevY }
      const c1 = { x: cmd.x1, y: cmd.y1 }
      const c2 = { x: cmd.x2, y: cmd.y2 }
      const p3 = { x: cmd.x, y: cmd.y }
      // Lấy mẫu 24 điểm rồi tinh chỉnh 2 vòng quanh t tốt nhất.
      let bestT = 0
      let bestDist = Infinity
      let bestPoint = p0
      const samples = 24
      for (let i = 0; i <= samples; i++) {
        const t = i / samples
        const pt = cubicPointAt(p0, c1, c2, p3, t)
        const d = Math.hypot((pt.x - px) * scaleX, (pt.y - py) * scaleY)
        if (d < bestDist) {
          bestDist = d
          bestT = t
          bestPoint = pt
        }
      }
      let step = 1 / samples
      for (let round = 0; round < 2; round++) {
        step /= 10
        for (let i = -10; i <= 10; i++) {
          const t = Math.min(1, Math.max(0, bestT + i * step))
          const pt = cubicPointAt(p0, c1, c2, p3, t)
          const d = Math.hypot((pt.x - px) * scaleX, (pt.y - py) * scaleY)
          if (d < bestDist) {
            bestDist = d
            bestT = t
            bestPoint = pt
          }
        }
      }
      if (!best || bestDist < best.distance) best = { segmentIndex: index, t: bestT, point: bestPoint, distance: bestDist }
      prevX = cmd.x
      prevY = cmd.y
    }
    else if (cmd.type === 'Z') {
      const r = distToStraight(prevX, prevY, startX, startY)
      if (!best || r.distance < best.distance) best = { segmentIndex: index, t: r.t, point: r.point, distance: r.distance }
      prevX = startX
      prevY = startY
    }
  })

  return best
}

/**
 * Chèn 1 điểm mới lên segment (kết thúc ở lệnh segmentIndex) tại điểm đã
 * tính (point nằm đúng trên segment, t là tham số của nó). Đoạn thẳng → chèn
 * lệnh L mới ngay trước lệnh đó; đoạn cong C → tách bằng de Casteljau (hình
 * dạng cong giữ nguyên tuyệt đối); đoạn đóng Z → chèn L ngay trước Z.
 * Trả về mảng lệnh mới (không sửa mảng gốc) + index lệnh của đỉnh mới chèn.
 */
export const insertPointOnSegment = (
  commands: EditCommand[],
  segmentIndex: number,
  t: number,
  point: PathPoint,
): { commands: EditCommand[], insertedCommandIndex: number } => {
  const cmd = commands[segmentIndex]
  if (!cmd || cmd.type === 'M') return { commands, insertedCommandIndex: -1 }

  const newCommands: EditCommand[] = commands.map(c => ({ ...c }))

  if (cmd.type === 'L' || cmd.type === 'Z') {
    newCommands.splice(segmentIndex, 0, { type: 'L', x: point.x, y: point.y })
    return { commands: newCommands, insertedCommandIndex: segmentIndex }
  }

  // Đoạn cong C: tách thành 2 cong tại t (điểm tách F nằm đúng trên cong).
  const prev = commands[segmentIndex - 1]
  const p0: PathPoint = prev && prev.type !== 'Z' ? { x: prev.x, y: prev.y } : { x: cmd.x, y: cmd.y }
  const { left, right } = splitCubicAt(
    p0,
    { x: cmd.x1, y: cmd.y1 },
    { x: cmd.x2, y: cmd.y2 },
    { x: cmd.x, y: cmd.y },
    t,
  )
  newCommands.splice(segmentIndex, 1, left, right)
  return { commands: newCommands, insertedCommandIndex: segmentIndex }
}

/**
 * Đếm số đỉnh trong subpath chứa lệnh commandIndex (M/L/C đều tính 1 đỉnh;
 * Z không tính) + subpath đó có khép kín (kết thúc Z) hay không.
 */
export const countSubpathVertices = (
  commands: EditCommand[],
  commandIndex: number,
): { vertices: number, closed: boolean } => {
  let start = commandIndex
  while (start > 0 && commands[start].type !== 'M') start--
  let vertices = 0
  let closed = false
  for (let i = start; i < commands.length; i++) {
    const cmd = commands[i]
    if (i > start && cmd.type === 'M') break
    if (cmd.type === 'Z') {
      closed = true
      break
    }
    vertices++
  }
  return { vertices, closed }
}

/**
 * Xóa đỉnh neo (node kind 'vertex'): xóa đúng lệnh chứa đỉnh đó — đỉnh cuối
 * L thì 2 đoạn kề gộp thành 1 đoạn thẳng; đỉnh cuối C thì cả cong + 2 điểm
 * điều khiển biến mất cùng; đỉnh đầu M thì lệnh kế thành M mới, Z vẫn khép
 * về M mới. Điểm điều khiển (c1/c2) không xóa được → trả mảng cũ. Subpath
 * kín giữ tối thiểu 3 đỉnh, subpath hở giữ tối thiểu 2 đỉnh — ít hơn thì chặn
 * (trả mảng cũ, không đổi gì). Trả về mảng lệnh mới, không sửa mảng gốc.
 */
export const deletePathNode = (commands: EditCommand[], node: ShapePathNode): EditCommand[] => {
  if (node.kind !== 'vertex') return commands
  const cmd = commands[node.commandIndex]
  if (!cmd || cmd.type === 'Z') return commands

  const { vertices, closed } = countSubpathVertices(commands, node.commandIndex)
  if (vertices <= (closed ? 3 : 2)) return commands

  const newCommands: EditCommand[] = commands.map(c => ({ ...c }))
  if (cmd.type === 'M') {
    const next = newCommands[node.commandIndex + 1]
    if (!next || next.type === 'Z') return commands
    // Lệnh kế thành M mới tại điểm cuối của nó (C thì bỏ control, chỉ giữ điểm cuối).
    newCommands[node.commandIndex + 1] = { type: 'M', x: next.x, y: next.y }
    newCommands.splice(node.commandIndex, 1)
  }
  else {
    // L hoặc C: xóa cả lệnh; lệnh kế tự bắt đầu từ điểm trước đó.
    newCommands.splice(node.commandIndex, 1)
  }
  return newCommands
}

/**
 * Đổi đỉnh góc thành đỉnh cong kiểu Figma (double-click điểm neo): 2 đoạn
 * thẳng (L/Z) kề đỉnh đổi thành cong C, 2 đầu mút nằm trên tiếp tuyến chung
 * qua đỉnh — d = normalize(P1 − P0), c2 đoạn vào = V − d·(lenIn/3), c1 đoạn
 * ra = V + d·(lenOut/3). Phía đã là C thì giữ nguyên điểm điều khiển gốc.
 * Đỉnh đã cong 2 phía (C–C) thì không làm gì → trả null. Đỉnh đầu/cuối
 * đường hở chỉ có 1 đoạn kề → chỉ đổi phía đó (chỉ hiện 1 đầu mút). Đoạn
 * kề dài 0 thì bỏ qua phía đó. P0 ≈ P1 (đỉnh nhọn quay ngược) thì mỗi phía
 * dùng hướng riêng của nó. Số lệnh không đổi nên commandIndex của đỉnh
 * không lệch (nhưng index trong mảng node của getPathNodes thì có lệch vì
 * thêm node điều khiển — handler phải tính lại). Trả mảng lệnh mới, không
 * sửa mảng gốc.
 */
export const smoothenVertexToCurve = (
  commands: EditCommand[],
  vertexCommandIndex: number,
): EditCommand[] | null => {
  const cmd = commands[vertexCommandIndex]
  if (!cmd || cmd.type === 'Z') return null
  const V: PathPoint = { x: cmd.x, y: cmd.y }

  // Điểm đầu subpath (lệnh M) chứa đỉnh.
  let subStart = vertexCommandIndex
  while (subStart > 0 && commands[subStart].type !== 'M') subStart--
  // Giữ lệnh M trong const để TS thu hẹp kiểu (index let không giữ narrowing).
  const startCmd = commands[subStart]
  if (!startCmd || startCmd.type !== 'M') return null
  const S: PathPoint = { x: startCmd.x, y: startCmd.y }

  // Z đóng subpath (nếu có) — đoạn vào của đỉnh M, đoạn ra của đỉnh cuối.
  let closeIndex = -1
  for (let i = subStart; i < commands.length; i++) {
    const c = commands[i]
    if (i > subStart && c.type === 'M') break
    if (c.type === 'Z') {
      closeIndex = i
      break
    }
  }

  /** Một phía kề đỉnh: đoạn vào (kết thúc tại V) hoặc đoạn ra (bắt đầu tại V). */
  interface AdjacentSide {
    kind: 'L' | 'C' | 'Z'
    index: number
    from: PathPoint
    to: PathPoint
  }

  // Đoạn vào: chính lệnh chứa đỉnh (L/C), hoặc Z cuối subpath khi đỉnh là M.
  let incoming: AdjacentSide | null = null
  if (cmd.type === 'M') {
    if (closeIndex >= 0) {
      const prev = commands[closeIndex - 1]
      if (prev && prev.type !== 'Z') {
        incoming = { kind: 'Z', index: closeIndex, from: { x: prev.x, y: prev.y }, to: V }
      }
    }
  }
  else {
    const prev = commands[vertexCommandIndex - 1]
    if (prev && prev.type !== 'Z') {
      incoming = { kind: cmd.type, index: vertexCommandIndex, from: { x: prev.x, y: prev.y }, to: V }
    }
  }

  // Đoạn ra: lệnh kế sau đỉnh (L/C), hoặc Z đóng về điểm đầu subpath.
  let outgoing: AdjacentSide | null = null
  const next = commands[vertexCommandIndex + 1]
  if (next && next.type !== 'M') {
    if (next.type === 'L' || next.type === 'C') {
      outgoing = { kind: next.type, index: vertexCommandIndex + 1, from: V, to: { x: next.x, y: next.y } }
    }
    else if (next.type === 'Z') {
      outgoing = { kind: 'Z', index: vertexCommandIndex + 1, from: V, to: S }
    }
  }

  if (!incoming && !outgoing) return null

  const lenIn = incoming ? Math.hypot(V.x - incoming.from.x, V.y - incoming.from.y) : 0
  const lenOut = outgoing ? Math.hypot(outgoing.to.x - V.x, outgoing.to.y - V.y) : 0

  // Hướng tiếp tuyến chung d = normalize(P1 − P0); chỉ 1 phía thì theo
  // hướng đoạn đó; P0 ≈ P1 (đỉnh nhọn quay ngược) thì mỗi phía dùng hướng
  // riêng của nó (giữ nguyên hình dạng phía đó).
  let dIn: PathPoint | null = null
  let dOut: PathPoint | null = null
  if (incoming && outgoing) {
    const dx = outgoing.to.x - incoming.from.x
    const dy = outgoing.to.y - incoming.from.y
    const len = Math.hypot(dx, dy)
    if (len > 1e-9) {
      dIn = { x: dx / len, y: dy / len }
      dOut = dIn
    }
  }
  if (!dIn && incoming && lenIn > 0) {
    dIn = { x: (V.x - incoming.from.x) / lenIn, y: (V.y - incoming.from.y) / lenIn }
  }
  if (!dOut && outgoing && lenOut > 0) {
    dOut = { x: (outgoing.to.x - V.x) / lenOut, y: (outgoing.to.y - V.y) / lenOut }
  }

  const newCommands: EditCommand[] = commands.map(c => ({ ...c }))
  let changed = false

  // Đoạn vào (P0 → V): c1 = P0 + (V − P0)/3, c2 = V − d·(lenIn/3).
  if (incoming && incoming.kind !== 'C' && dIn && lenIn > 0) {
    const c1 = { x: incoming.from.x + (V.x - incoming.from.x) / 3, y: incoming.from.y + (V.y - incoming.from.y) / 3 }
    const c2 = { x: V.x - dIn.x * lenIn / 3, y: V.y - dIn.y * lenIn / 3 }
    newCommands[incoming.index] = { type: 'C', x: V.x, y: V.y, x1: c1.x, y1: c1.y, x2: c2.x, y2: c2.y }
    changed = true
  }

  // Đoạn ra (V → P1): c1 = V + d·(lenOut/3), c2 = P1 − (P1 − V)/3.
  if (outgoing && outgoing.kind !== 'C' && dOut && lenOut > 0) {
    const c1 = { x: V.x + dOut.x * lenOut / 3, y: V.y + dOut.y * lenOut / 3 }
    const c2 = { x: outgoing.to.x - (outgoing.to.x - V.x) / 3, y: outgoing.to.y - (outgoing.to.y - V.y) / 3 }
    newCommands[outgoing.index] = { type: 'C', x: outgoing.to.x, y: outgoing.to.y, x1: c1.x, y1: c1.y, x2: c2.x, y2: c2.y }
    changed = true
  }

  return changed ? newCommands : null
}

/**
 * Đổi điểm bấm trên lớp operate (px màn hình, hệ chưa xoay) sang tọa độ
 * viewBox của path: nghịch đảo của toScreenX/toScreenY trong
 * ShapeElementOperate — đã bù lật flipH/flipV; xoay nằm ở transform của div
 * cha nên không cần bù thêm. scaleWidth/scaleHeight = rộng/cao khung shape
 * theo px màn hình (width/height × canvasScale).
 */
export const screenPointToViewBox = (
  offsetX: number,
  offsetY: number,
  scaleWidth: number,
  scaleHeight: number,
  canvasScale: number,
  renderScaleX: number,
  renderScaleY: number,
  flipH: boolean,
  flipV: boolean,
): PathPoint => {
  const x = (flipH ? scaleWidth - offsetX : offsetX) / canvasScale / renderScaleX
  const y = (flipV ? scaleHeight - offsetY : offsetY) / canvasScale / renderScaleY
  return { x, y }
}

/** Khung hình của shape — đủ để đổi hệ tọa độ viewBox ↔ slide (px viewport). */
export interface ShapeFrameGeometry {
  left: number
  top: number
  width: number
  height: number
  rotate: number
  flipH?: boolean
  flipV?: boolean
  viewBox: [number, number]
}

/**
 * Đổi điểm trong hệ viewBox của shape sang hệ slide (px viewport): scale
 * theo tỉ lệ render → lật (đối xứng qua tâm khung, cùng chiều toScreenX/
 * toScreenY trong ShapeElementOperate) → xoay quanh tâm khung theo `rotate`
 * (CSS rotate của div cha) → cộng (left, top).
 */
export const viewBoxPointToSlide = (el: ShapeFrameGeometry, point: PathPoint): PathPoint => {
  const renderScaleX = el.width / (el.viewBox[0] || 1)
  const renderScaleY = el.height / (el.viewBox[1] || 1)
  let fx = point.x * renderScaleX
  let fy = point.y * renderScaleY
  if (el.flipH) fx = el.width - fx
  if (el.flipV) fy = el.height - fy
  const rad = (el.rotate || 0) * Math.PI / 180
  const cos = Math.cos(rad)
  const sin = Math.sin(rad)
  const cx = el.width / 2
  const cy = el.height / 2
  const rx = (fx - cx) * cos - (fy - cy) * sin
  const ry = (fx - cx) * sin + (fy - cy) * cos
  return { x: el.left + cx + rx, y: el.top + cy + ry }
}

/**
 * Nghịch đảo của viewBoxPointToSlide: điểm hệ slide → hệ viewBox của shape.
 * Trừ tâm khung → xoay ngược -rotate → cộng lại tâm khung → bỏ lật → chia
 * tỉ lệ render.
 */
export const slidePointToViewBox = (el: ShapeFrameGeometry, point: PathPoint): PathPoint => {
  const renderScaleX = el.width / (el.viewBox[0] || 1)
  const renderScaleY = el.height / (el.viewBox[1] || 1)
  const rad = (el.rotate || 0) * Math.PI / 180
  const cos = Math.cos(rad)
  const sin = Math.sin(rad)
  const cx = el.width / 2
  const cy = el.height / 2
  const dx = point.x - (el.left + cx)
  const dy = point.y - (el.top + cy)
  const fx = dx * cos + dy * sin + cx
  const fy = -dx * sin + dy * cos + cy
  const x = (el.flipH ? el.width - fx : fx) / renderScaleX
  const y = (el.flipV ? el.height - fy : fy) / renderScaleY
  return { x, y }
}

/**
 * Làm tròn điểm về giao lưới gần nhất (bội số của gridSize). gridSize <= 0
 * (lưới tắt) thì trả nguyên điểm, không snap.
 */
export const snapPointToGrid = (point: PathPoint, gridSize: number): PathPoint => {
  if (!gridSize || gridSize <= 0) return { ...point }
  const snap = (v: number) => {
    const r = Math.round(v / gridSize) * gridSize
    return r === 0 ? 0 : r
  }
  return { x: snap(point.x), y: snap(point.y) }
}

/**
 * Snap điểm viewBox về lưới: đổi sang hệ slide (nơi lưới được vẽ) → làm
 * tròn về bội số gridSize → đổi ngược về viewBox. Snap ở hệ slide nên điểm
 * rơi đúng lên giao lưới nhìn thấy, bất kể shape xoay/lật hay lệch lưới;
 * tọa độ viewBox sau snap có thể không tròn — bình thường.
 */
export const snapViewBoxPointToGrid = (
  el: ShapeFrameGeometry,
  point: PathPoint,
  gridSize: number,
): PathPoint => {
  if (!gridSize || gridSize <= 0) return { ...point }
  return slidePointToViewBox(el, snapPointToGrid(viewBoxPointToSlide(el, point), gridSize))
}