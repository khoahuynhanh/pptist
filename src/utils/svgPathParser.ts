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