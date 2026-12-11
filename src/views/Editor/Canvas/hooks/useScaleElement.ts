import type { Ref } from 'vue'
import { storeToRefs } from 'pinia'
import { useMainStore, useSlidesStore, useKeyboardStore } from '@/store'
import type { PPTElement, PPTLineElement, PPTShapeElement, PPTTableElement, PPTTextElement, TextInset } from '@/types/slides'
import { OperateResizeHandlers, type AlignmentLineProps, type MultiSelectRange } from '@/types/edit'
import { MIN_SIZE } from '@/configs/element'
import { SHAPE_PATH_FORMULAS } from '@/configs/shapes'
import { type AlignLine, uniqAlignLines } from '@/utils/element'
import { computeKeepSizePatternTransform } from '@/utils/shapePatternKeepSize'
import { scaleContentFontSize } from '@/utils/textAutofit'
import useHistorySnapshot from '@/hooks/useHistorySnapshot'

interface RotateElementData {
  left: number
  top: number
  width: number
  height: number
}

/**
 * 计算旋转后的元素八个缩放点的位置
 * @param element 元素原始位置大小信息
 * @param angle 旋转角度
 */
const getRotateElementPoints = (element: RotateElementData, angle: number) => {
  const { left, top, width, height } = element

  const radius = Math.sqrt( Math.pow(width, 2) + Math.pow(height, 2) ) / 2
  const auxiliaryAngle = Math.atan(height / width) * 180 / Math.PI

  const tlbraRadian = (180 - angle - auxiliaryAngle) * Math.PI / 180
  const trblaRadian = (auxiliaryAngle - angle) * Math.PI / 180
  const taRadian = (90 - angle) * Math.PI / 180
  const raRadian = angle * Math.PI / 180

  const halfWidth = width / 2
  const halfHeight = height / 2

  const middleLeft = left + halfWidth
  const middleTop = top + halfHeight

  const leftTopPoint = {
    left: middleLeft + radius * Math.cos(tlbraRadian),
    top: middleTop - radius * Math.sin(tlbraRadian),
  }
  const topPoint = {
    left: middleLeft + halfHeight * Math.cos(taRadian),
    top: middleTop - halfHeight * Math.sin(taRadian),
  }
  const rightTopPoint = {
    left: middleLeft + radius * Math.cos(trblaRadian),
    top: middleTop - radius * Math.sin(trblaRadian),
  }
  const rightPoint = {
    left: middleLeft + halfWidth * Math.cos(raRadian),
    top: middleTop + halfWidth * Math.sin(raRadian),
  }
  const rightBottomPoint = {
    left: middleLeft - radius * Math.cos(tlbraRadian),
    top: middleTop + radius * Math.sin(tlbraRadian),
  }
  const bottomPoint = {
    left: middleLeft - halfHeight * Math.sin(raRadian),
    top: middleTop + halfHeight * Math.cos(raRadian),
  }
  const leftBottomPoint = {
    left: middleLeft - radius * Math.cos(trblaRadian),
    top: middleTop + radius * Math.sin(trblaRadian),
  }
  const leftPoint = {
    left: middleLeft - halfWidth * Math.cos(raRadian),
    top: middleTop - halfWidth * Math.sin(raRadian),
  }

  return { leftTopPoint, topPoint, rightTopPoint, rightPoint, rightBottomPoint, bottomPoint, leftBottomPoint, leftPoint }
}

/**
 * 获取元素某缩放点相对的另一个点的位置，如：【上】对应【下】、【左上】对应【右下】
 * @param direction 当前操作的缩放点
 * @param points 旋转后的元素八个缩放点的位置
 */
const getOppositePoint = (direction: OperateResizeHandlers, points: ReturnType<typeof getRotateElementPoints>): { left: number; top: number } => {
  const oppositeMap = {
    [OperateResizeHandlers.RIGHT_BOTTOM]: points.leftTopPoint,
    [OperateResizeHandlers.LEFT_BOTTOM]: points.rightTopPoint,
    [OperateResizeHandlers.LEFT_TOP]: points.rightBottomPoint,
    [OperateResizeHandlers.RIGHT_TOP]: points.leftBottomPoint,
    [OperateResizeHandlers.TOP]: points.bottomPoint,
    [OperateResizeHandlers.BOTTOM]: points.topPoint,
    [OperateResizeHandlers.LEFT]: points.rightPoint,
    [OperateResizeHandlers.RIGHT]: points.leftPoint,
  }
  return oppositeMap[direction]
}

/**
 * 判断是否为角点缩放
 * @param direction 当前操作的缩放点
 */
const isCornerResizeHandler = (direction: OperateResizeHandlers) => {
  return direction === OperateResizeHandlers.RIGHT_BOTTOM ||
    direction === OperateResizeHandlers.LEFT_BOTTOM ||
    direction === OperateResizeHandlers.LEFT_TOP ||
    direction === OperateResizeHandlers.RIGHT_TOP
}

/**
 * 获取当前操作缩放点的位置
 * @param direction 当前操作的缩放点
 * @param points 旋转后的元素八个缩放点的位置
 */
const getResizeHandlerPoint = (direction: OperateResizeHandlers, points: ReturnType<typeof getRotateElementPoints>): { left: number; top: number } => {
  const pointMap = {
    [OperateResizeHandlers.RIGHT_BOTTOM]: points.rightBottomPoint,
    [OperateResizeHandlers.LEFT_BOTTOM]: points.leftBottomPoint,
    [OperateResizeHandlers.LEFT_TOP]: points.leftTopPoint,
    [OperateResizeHandlers.RIGHT_TOP]: points.rightTopPoint,
    [OperateResizeHandlers.TOP]: points.topPoint,
    [OperateResizeHandlers.BOTTOM]: points.bottomPoint,
    [OperateResizeHandlers.LEFT]: points.leftPoint,
    [OperateResizeHandlers.RIGHT]: points.rightPoint,
  }
  return pointMap[direction]
}

// --- Helpers thuần cho co vùng chọn nhiều (multi-select) ------------------
// Tách riêng khỏi handler chuột để test được bằng node; handler chỉ gọi chúng.

// Làm tròn 1 chữ số thập phân, sàn 1px (cùng công thức với textAutofit)
const round1 = (value: number) => Math.max(1, Math.round(value * 10) / 10)

// Co một giá trị cỡ chữ dạng "16px"/"12pt" theo tỉ lệ, giữ đơn vị gốc
const scaleFontSizeValue = (value: string, scale: number): string => {
  const match = /^([\d.]+)\s*(px|pt)?$/i.exec(value.trim())
  if (!match) return value
  return `${round1(parseFloat(match[1]) * scale)}${match[2] || 'px'}`
}

// Co các giá trị px đi kèm của hộp chữ (đoạn cách, khoảng chữ, lề trong) theo tỉ lệ
const scaleTextMetrics = <T extends { paragraphSpace?: number, wordSpace?: number, inset?: TextInset }>(
  origin: T, scale: number,
): Partial<T> => {
  const scaled: Partial<T> = {}
  if (origin.paragraphSpace !== undefined) scaled.paragraphSpace = Math.round(origin.paragraphSpace * scale * 10) / 10
  if (origin.wordSpace !== undefined) scaled.wordSpace = Math.round(origin.wordSpace * scale * 10) / 10
  if (origin.inset) scaled.inset = origin.inset.map(v => Math.round(v * scale * 10) / 10) as TextInset
  return scaled
}

// Kích thước dùng để kẹp MIN_SIZE khi co vùng chọn nhiều.
// Đường thẳng không có height: dùng bao cao của các điểm điều khiển.
const getScalableSize = (el: PPTElement): { width: number, height: number } => {
  if (el.type === 'line') {
    const ys = [el.start[1], el.end[1], el.broken?.[1], el.broken2?.[1], el.curve?.[1], el.cubic?.[0][1], el.cubic?.[1][1]]
      .filter((v): v is number => typeof v === 'number')
    return { width: el.width, height: ys.length ? Math.max(...ys) - Math.min(...ys) : 0 }
  }
  return { width: el.width, height: el.height }
}

export interface MultiScaleResult {
  widthScale: number
  heightScale: number
  currentMinX: number
  currentMaxX: number
  currentMinY: number
  currentMaxY: number
}

/**
 * Tính tỉ lệ + cạnh mới của vùng chọn nhiều từ delta chuột (đã chia canvasScale).
 *
 * - Tay góc: mặc định CO ĐỀU (X làm chủ, Y suy ra cùng tỉ lệ — giống PowerPoint);
 *   giữ Shift/Ctrl thì co tự do từng trục. (Ngược quy ước multi-scale cũ:
 *   góc tự do, Shift khóa tỉ lệ. Quy ước resize ĐƠN lẻ không đổi.)
 * - Tay cạnh: chỉ co 1 trục.
 * - Tỉ lệ chỉ kẹp không âm (minWidthScale/minHeightScale luôn truyền 0):
 *   KHÔNG còn sàn chung MIN_SIZE — sàn chung chặn cả vùng chọn (dòng body
 *   cao 50px cho sàn 0,8, kéo vào 50% cũng chỉ co được 20%). Giới hạn cỡ
 *   tối thiểu giờ kẹp từng phần tử trong scaleMultiElementItem. Cạnh mới
 *   tính lại từ tỉ lệ đã kẹp, neo ở cạnh đối diện, nên khung bao luôn khớp
 *   đúng tỉ lệ.
 */
export const computeMultiScale = (
  range: MultiSelectRange,
  command: OperateResizeHandlers,
  dx: number,
  dy: number,
  uniform: boolean,
  minWidthScale: number,
  minHeightScale: number,
): MultiScaleResult => {
  const { minX, maxX, minY, maxY } = range
  const operateWidth = maxX - minX
  const operateHeight = maxY - minY

  const moveMinX = command === OperateResizeHandlers.LEFT || command === OperateResizeHandlers.LEFT_TOP || command === OperateResizeHandlers.LEFT_BOTTOM
  const moveMaxX = command === OperateResizeHandlers.RIGHT || command === OperateResizeHandlers.RIGHT_TOP || command === OperateResizeHandlers.RIGHT_BOTTOM
  const moveMinY = command === OperateResizeHandlers.TOP || command === OperateResizeHandlers.LEFT_TOP || command === OperateResizeHandlers.RIGHT_TOP
  const moveMaxY = command === OperateResizeHandlers.BOTTOM || command === OperateResizeHandlers.LEFT_BOTTOM || command === OperateResizeHandlers.RIGHT_BOTTOM

  // Tỉ lệ thô theo hướng kéo (chiều nào không kéo thì giữ 1; vùng chọn suy biến thì giữ 1)
  let widthScale = 1
  let heightScale = 1
  if (operateWidth > 0) {
    if (moveMinX) widthScale = (maxX - (minX + dx)) / operateWidth
    else if (moveMaxX) widthScale = ((maxX + dx) - minX) / operateWidth
  }
  if (operateHeight > 0) {
    if (moveMinY) heightScale = (maxY - (minY + dy)) / operateHeight
    else if (moveMaxY) heightScale = ((maxY + dy) - minY) / operateHeight
  }

  // Co đều: X làm chủ, Y suy ra cùng tỉ lệ
  if (uniform) heightScale = widthScale

  // Kẹp tỉ lệ: chỉ không âm (minWidthScale/minHeightScale = 0 — sàn MIN_SIZE
  // chung đã bỏ, xem scaleMultiElementItem). Giữ tham số để không đổi chữ ký.
  if (uniform) {
    const s = Math.max(widthScale, minWidthScale, minHeightScale, 0)
    widthScale = s
    heightScale = s
  }
  else {
    widthScale = Math.max(widthScale, minWidthScale, 0)
    heightScale = Math.max(heightScale, minHeightScale, 0)
  }

  // Tính lại cạnh mới từ tỉ lệ đã kẹp (neo ở cạnh đối diện)
  const currentMinX = moveMinX ? maxX - operateWidth * widthScale : minX
  const currentMaxX = moveMaxX ? minX + operateWidth * widthScale : maxX
  const currentMinY = moveMinY ? maxY - operateHeight * heightScale : minY
  const currentMaxY = moveMaxY ? minY + operateHeight * heightScale : maxY

  return { widthScale, heightScale, currentMinX, currentMaxX, currentMinY, currentMaxY }
}

/**
 * Biến đổi 1 phần tử theo tỉ lệ co của vùng chọn nhiều.
 * Mọi giá trị tính TỪ ORIGIN (snapshot lúc bắt đầu kéo), không cộng dồn.
 * - uniform = kéo góc co đều: cỡ chữ co theo; kéo cạnh 1 trục: cỡ chữ giữ nguyên (chỉ reflow).
 * - Phần tử xoay: giữ nguyên rotate, khung co theo công thức chung (co đều thì
 *   bbox xoay chính xác, co không đều chỉ gần đúng).
 */
export const scaleMultiElementItem = (
  origin: PPTElement,
  current: PPTElement,
  sx: number,
  sy: number,
  uniform: boolean,
  range: { minX: number, minY: number, currentMinX: number, currentMinY: number },
): PPTElement => {
  const { minX, minY, currentMinX, currentMinY } = range
  const newLeft = currentMinX + (origin.left - minX) * sx
  const newTop = currentMinY + (origin.top - minY) * sy
  const newWidth = origin.width * sx
  const newHeight = getScalableSize(origin).height * sy
  // Kẹp cỡ tối thiểu TỪNG PHẦN TỬ (thay cho sàn chung ở computeMultiScale):
  // chỉ phần tử đang >= MIN_SIZE mới bị kẹp — phần tử vốn đã nhỏ hơn
  // (footer ~16px, số trang ~15px) cứ co theo tỉ lệ, không bao giờ bị
  // phóng to lên MIN_SIZE. Vị trí vẫn dùng tỉ lệ chung nên bố cục không vỡ.
  const minSize = MIN_SIZE[origin.type] || 20
  const { width: originWidth, height: originHeight } = getScalableSize(origin)
  const clampedWidth = originWidth >= minSize ? Math.max(newWidth, minSize) : newWidth
  const clampedHeight = originHeight >= minSize ? Math.max(newHeight, minSize) : newHeight
  // Tỉ lệ hiệu dụng của riêng phần tử này (cho điểm đường thẳng + cỡ chữ)
  const effSx = originWidth > 0 ? clampedWidth / originWidth : sx
  const effSy = originHeight > 0 ? clampedHeight / originHeight : sy
  // Chỉ kéo góc co đều mới co cỡ chữ (giống PowerPoint); kéo cạnh 1 trục chỉ reflow.
  // Cỡ chữ co theo tỉ lệ hiệu dụng của chính phần tử đó.
  const fontScale = uniform ? effSx : 0

  // --- Hộp chữ ---
  if (origin.type === 'text') {
    const next: PPTTextElement = { ...current as PPTTextElement, left: newLeft, top: newTop, width: clampedWidth, height: clampedHeight }
    if (!origin.fixedHeight && (origin.vertical ? sx !== 1 : sy !== 1)) next.fixedHeight = true
    if (fontScale) {
      next.content = scaleContentFontSize(origin.content, fontScale, true)
      Object.assign(next, scaleTextMetrics(origin, fontScale))
    }
    return next
  }

  // --- Hình khối (kể cả chữ trong shape + pathFormula + patternKeepSize) ---
  if (origin.type === 'shape') {
    const next: PPTShapeElement = { ...current as PPTShapeElement, left: newLeft, top: newTop, width: clampedWidth, height: clampedHeight }
    if (origin.text && fontScale) {
      next.text = {
        ...origin.text,
        content: scaleContentFontSize(origin.text.content, fontScale, true),
        ...scaleTextMetrics(origin.text, fontScale),
      }
    }
    if (origin.pathFormula) {
      const pathFormula = SHAPE_PATH_FORMULAS[origin.pathFormula]
      let path = ''
      if ('editable' in pathFormula) path = pathFormula.formula(clampedWidth, clampedHeight, origin.keypoints!)
      else path = pathFormula.formula(clampedWidth, clampedHeight)
      next.viewBox = [clampedWidth, clampedHeight]
      next.path = path
    }
    if (origin.pattern && origin.patternKeepSize) {
      Object.assign(next, computeKeepSizePatternTransform(
        {
          imageAspect: origin.patternImageAspect,
          patternScale: origin.patternScale ?? 1,
          patternOffsetX: origin.patternOffsetX ?? 0,
          patternOffsetY: origin.patternOffsetY ?? 0,
          left: origin.left,
          top: origin.top,
          width: origin.width,
          height: origin.height,
          rotate: origin.rotate ?? 0,
        },
        { left: newLeft, top: newTop, width: clampedWidth, height: clampedHeight },
      ))
    }
    return next
  }

  // --- Bảng: colWidths là tỉ lệ phần trăm nên KHÔNG co (tự theo chiều rộng bảng);
  // co rowHeights + cellMinHeight + cỡ chữ trong ô (chỉ khi co đều)
  if (origin.type === 'table') {
    const next: PPTTableElement = { ...current as PPTTableElement, left: newLeft, top: newTop, width: clampedWidth, height: clampedHeight }
    if (origin.rowHeights?.length) {
      next.rowHeights = origin.data.map((_, rowIndex) => {
        const rowHeight = origin.rowHeights![rowIndex] || origin.cellMinHeight
        return Math.max(origin.cellMinHeight, rowHeight * effSy)
      })
    }
    else {
      const cellMinHeight = origin.cellMinHeight + (clampedHeight - origin.height) / origin.data.length
      next.cellMinHeight = Math.max(36, cellMinHeight)
    }
    if (fontScale) {
      next.data = origin.data.map(row => row.map(cell => ({
        ...cell,
        text: scaleContentFontSize(cell.text, fontScale, true),
        style: cell.style?.fontsize
          ? { ...cell.style, fontsize: scaleFontSizeValue(cell.style.fontsize, fontScale) }
          : cell.style,
      })))
    }
    return next
  }

  // --- Đường thẳng: không có height/rotate; start/end là offset tương đối ---
  // Điểm co theo tỉ lệ hiệu dụng của riêng đường thẳng (đã kẹp MIN_SIZE).
  if (origin.type === 'line') {
    const scalePoint = (p: [number, number]): [number, number] => [p[0] * effSx, p[1] * effSy]
    const next: PPTLineElement = { ...current as PPTLineElement, left: newLeft, top: newTop, width: clampedWidth }
    next.start = scalePoint(origin.start)
    next.end = scalePoint(origin.end)
    if (origin.broken) next.broken = scalePoint(origin.broken)
    if (origin.broken2) next.broken2 = scalePoint(origin.broken2)
    if (origin.curve) next.curve = scalePoint(origin.curve)
    if (origin.cubic) next.cubic = [scalePoint(origin.cubic[0]), scalePoint(origin.cubic[1])]
    return next
  }

  // --- Ảnh / biểu đồ / video / audio / latex: chỉ co khung hình học ---
  // (line đã xử lý ở trên nên nhánh này chỉ còn các loại có height)
  const rest = current as Exclude<PPTElement, PPTLineElement>
  return { ...rest, left: newLeft, top: newTop, width: clampedWidth, height: clampedHeight }
}

export default (
  elementList: Ref<PPTElement[]>,
  alignmentLines: Ref<AlignmentLineProps[]>,
  canvasScale: Ref<number>,
) => {
  const mainStore = useMainStore()
  const slidesStore = useSlidesStore()
  const { activeElementIdList, activeGroupElementId } = storeToRefs(mainStore)
  const { viewportRatio, viewportSize } = storeToRefs(slidesStore)
  const { ctrlOrShiftKeyActive } = storeToRefs(useKeyboardStore())

  const { addHistorySnapshot, flushHistorySnapshots } = useHistorySnapshot()

  // 缩放元素
  const scaleElement = (e: MouseEvent | TouchEvent, element: Exclude<PPTElement, PPTLineElement>, command: OperateResizeHandlers) => {
    const isTouchEvent = !(e instanceof MouseEvent)
    if (isTouchEvent && (!e.changedTouches || !e.changedTouches[0])) return

    let isMouseDown = true
    mainStore.setScalingState(true)

    // Snapshot toàn bộ danh sách để khôi phục khi bấm tay cầm mà không kéo
    // (mousemove xen giữa mousedown/mouseup vẫn có thể đã đổi elementList
    // cục bộ — path/viewBox của shape, rowHeights của bảng... — nên chỉ
    // khôi phục left/top/width/height là không đủ; giống useDragElement).
    const originElementList: PPTElement[] = JSON.parse(JSON.stringify(elementList.value))

    const elOriginLeft = element.left
    const elOriginTop = element.top
    const elOriginWidth = element.width
    const elOriginHeight = element.height

    // Giá trị pattern lúc bắt đầu kéo, để bù khi patternKeepSize bật:
    // mọi lần mousemove đều tính lại TỪ ORIGIN (không cộng dồn, không trôi),
    // giống cách left/top/width/height đã làm.
    const originPattern = element.type === 'shape' && element.pattern
      ? {
          imageAspect: element.patternImageAspect,
          patternScale: element.patternScale ?? 1,
          patternOffsetX: element.patternOffsetX ?? 0,
          patternOffsetY: element.patternOffsetY ?? 0,
        }
      : null

    // Bù pattern khi patternKeepSize bật: hình giữ nguyên cỡ + vị trí trên
    // canvas, shape chỉ cắt bớt phần thừa. Tính từ ORIGIN, không dùng giá
    // trị pattern hiện tại (đã bị bù ở mousemove trước) để khỏi cộng dồn.
    const getKeepSizePatternProps = (el: PPTElement, newLeft: number, newTop: number, newWidth: number, newHeight: number) => {
      if (el.type !== 'shape' || !el.pattern || !el.patternKeepSize || !originPattern) return {}
      return computeKeepSizePatternTransform(
        {
          ...originPattern,
          left: elOriginLeft,
          top: elOriginTop,
          width: elOriginWidth,
          height: elOriginHeight,
          rotate: elRotate,
        },
        { left: newLeft, top: newTop, width: newWidth, height: newHeight },
      )
    }

    // Keo khung text theo truc tu gian (doc voi chu ngang, ngang voi chu
    // doc) thi chot fixedHeight: kich thuoc keo thanh muc toi thieu, khung
    // van tu gian them khi noi dung lon hon (TextElement), khong cat chu.
    const getTextFixedHeightProps = (el: PPTElement) => {
      if (el.type !== 'text' || el.fixedHeight) return {}
      const movesY = command === OperateResizeHandlers.TOP || command === OperateResizeHandlers.BOTTOM ||
        command === OperateResizeHandlers.LEFT_TOP || command === OperateResizeHandlers.RIGHT_TOP ||
        command === OperateResizeHandlers.LEFT_BOTTOM || command === OperateResizeHandlers.RIGHT_BOTTOM
      const movesX = command === OperateResizeHandlers.LEFT || command === OperateResizeHandlers.RIGHT ||
        command === OperateResizeHandlers.LEFT_TOP || command === OperateResizeHandlers.RIGHT_TOP ||
        command === OperateResizeHandlers.LEFT_BOTTOM || command === OperateResizeHandlers.RIGHT_BOTTOM
      return (el.vertical ? movesX : movesY) ? { fixedHeight: true } : {}
    }

    const originTableCellMinHeight = element.type === 'table' ? element.cellMinHeight : 0
    const originTableRowHeights = element.type === 'table' ? element.rowHeights : undefined
    
    const elRotate = ('rotate' in element && element.rotate) ? element.rotate : 0
    const rotateRadian = Math.PI * elRotate / 180

    const fixedRatio = ctrlOrShiftKeyActive.value || ('fixedRatio' in element && element.fixedRatio)
    const aspectRatio = elOriginWidth / elOriginHeight

    const startPageX = isTouchEvent ? e.changedTouches[0].pageX : e.pageX
    const startPageY = isTouchEvent ? e.changedTouches[0].pageY : e.pageY

    // 元素最小缩放限制
    const minSize = MIN_SIZE[element.type] || 20
    const getSizeWithinRange = (size: number, type: 'width' | 'height') => {
      if (!fixedRatio) return size < minSize ? minSize : size

      let minWidth = minSize
      let minHeight = minSize
      const ratio = element.width / element.height
      if (ratio < 1) minHeight = minSize / ratio
      if (ratio > 1) minWidth = minSize * ratio

      if (type === 'width') return size < minWidth ? minWidth : size
      return size < minHeight ? minHeight : size
    }

    let points: ReturnType<typeof getRotateElementPoints>
    let baseLeft = 0
    let baseTop = 0
    let horizontalLines: AlignLine[] = []
    let verticalLines: AlignLine[] = []
    const isCornerScaling = elRotate ? isCornerResizeHandler(command) : false

    // 旋转后的元素进行缩放时，引入基点的概念，以当前操作的缩放点相对的点为基点
    // 例如拖动右下角缩放时，左上角为基点，需要保持左上角不变然后修改其他的点的位置来达到所放的效果
    if ('rotate' in element && element.rotate) {
      const { left, top, width, height } = element
      points = getRotateElementPoints({ left, top, width, height }, elRotate)
      const oppositePoint = getOppositePoint(command, points)

      baseLeft = oppositePoint.left
      baseTop = oppositePoint.top
    }

    // 未旋转的元素，以及旋转元素的角点缩放具有对齐吸附功能，在此处收集对齐吸附线
    // 包括页面内除目标元素外的其他元素在画布中的各个可吸附对齐位置：上下左右四边
    // 其中线条和被旋转过的元素不参与吸附对齐
    if (!elRotate || isCornerScaling) {
      const edgeWidth = viewportSize.value
      const edgeHeight = viewportSize.value * viewportRatio.value
      const isActiveGroupElement = element.id === activeGroupElementId.value
      
      for (const el of elementList.value) {
        if ('rotate' in el && el.rotate) continue
        if (el.type === 'line') continue
        if (isActiveGroupElement && el.id === element.id) continue
        if (!isActiveGroupElement && activeElementIdList.value.includes(el.id)) continue

        const left = el.left
        const top = el.top
        const width = el.width
        const height = el.height
        const right = left + width
        const bottom = top + height

        const topLine: AlignLine = { value: top, range: [left, right] }
        const bottomLine: AlignLine = { value: bottom, range: [left, right] }
        const leftLine: AlignLine = { value: left, range: [top, bottom] }
        const rightLine: AlignLine = { value: right, range: [top, bottom] }

        horizontalLines.push(topLine, bottomLine)
        verticalLines.push(leftLine, rightLine)
      }

      // 画布可视区域的四个边界、水平中心、垂直中心
      const edgeTopLine: AlignLine = { value: 0, range: [0, edgeWidth] }
      const edgeBottomLine: AlignLine = { value: edgeHeight, range: [0, edgeWidth] }
      const edgeHorizontalCenterLine: AlignLine = { value: edgeHeight / 2, range: [0, edgeWidth] }
      const edgeLeftLine: AlignLine = { value: 0, range: [0, edgeHeight] }
      const edgeRightLine: AlignLine = { value: edgeWidth, range: [0, edgeHeight] }
      const edgeVerticalCenterLine: AlignLine = { value: edgeWidth / 2, range: [0, edgeHeight] }

      horizontalLines.push(edgeTopLine, edgeBottomLine, edgeHorizontalCenterLine)
      verticalLines.push(edgeLeftLine, edgeRightLine, edgeVerticalCenterLine)
      
      horizontalLines = uniqAlignLines(horizontalLines)
      verticalLines = uniqAlignLines(verticalLines)
    }
    
    // 对齐吸附方法
    // 将收集到的对齐吸附线与计算的目标元素当前的位置大小相关数据做对比，差值小于设定的值时执行自动缩放校正
    // 水平和垂直两个方向需要分开计算
    const alignedAdsorption = (currentX: number | null, currentY: number | null) => {
      const sorptionRange = 5

      const _alignmentLines: AlignmentLineProps[] = []
      let isVerticalAdsorbed = false
      let isHorizontalAdsorbed = false
      const correctionVal = { offsetX: 0, offsetY: 0 }
      
      if (currentY || currentY === 0) {
        for (let i = 0; i < horizontalLines.length; i++) {
          const { value, range } = horizontalLines[i]
          const min = Math.min(...range, currentX || 0)
          const max = Math.max(...range, currentX || 0)
          
          if (Math.abs(currentY - value) < sorptionRange && !isHorizontalAdsorbed) {
            correctionVal.offsetY = currentY - value
            isHorizontalAdsorbed = true
            _alignmentLines.push({ type: 'horizontal', axis: {x: min - 50, y: value}, length: max - min + 100 })
          }
        }
      }
      if (currentX || currentX === 0) {
        for (let i = 0; i < verticalLines.length; i++) {
          const { value, range } = verticalLines[i]
          const min = Math.min(...range, (currentY || 0))
          const max = Math.max(...range, (currentY || 0))

          if (Math.abs(currentX - value) < sorptionRange && !isVerticalAdsorbed) {
            correctionVal.offsetX = currentX - value
            isVerticalAdsorbed = true
            _alignmentLines.push({ type: 'vertical', axis: {x: value, y: min - 50}, length: max - min + 100 })
          }
        }
      }
      alignmentLines.value = _alignmentLines
      return correctionVal
    }

    const handleMousemove = (e: MouseEvent | TouchEvent) => {
      if (!isMouseDown) return

      const currentPageX = e instanceof MouseEvent ? e.pageX : e.changedTouches[0].pageX
      const currentPageY = e instanceof MouseEvent ? e.pageY : e.changedTouches[0].pageY

      const x = currentPageX - startPageX
      const y = currentPageY - startPageY

      let width = elOriginWidth
      let height = elOriginHeight
      let left = elOriginLeft
      let top = elOriginTop
      
      // 元素被旋转的情况下，需要根据元素旋转的角度，重新计算需要缩放的距离（鼠标按下后移动的距离）
      if (elRotate) {
        let revisedX = (Math.cos(rotateRadian) * x + Math.sin(rotateRadian) * y) / canvasScale.value
        let revisedY = (Math.cos(rotateRadian) * y - Math.sin(rotateRadian) * x) / canvasScale.value

        // 锁定宽高比例（仅四个角可能触发，四条边不会触发）
        // 以水平方向上缩放的距离为基础，计算垂直方向上的缩放距离，保持二者具有相同的缩放比例
        if (fixedRatio) {
          if (command === OperateResizeHandlers.RIGHT_BOTTOM || command === OperateResizeHandlers.LEFT_TOP) revisedY = revisedX / aspectRatio
          if (command === OperateResizeHandlers.LEFT_BOTTOM || command === OperateResizeHandlers.RIGHT_TOP) revisedY = -revisedX / aspectRatio
        }

        const updateRotatedElementSize = () => {
          width = elOriginWidth
          height = elOriginHeight
          left = elOriginLeft
          top = elOriginTop

          // 根据不同的操作点分别计算元素缩放后的大小和位置
          // 需要注意：
          // 此处计算的位置需要在后面重新进行校正，因为旋转后再缩放事实上会改变元素基点的位置（虽然视觉上基点保持不动，但这是【旋转】+【移动】共同作用的结果）
          // 但此处计算的大小不需要重新校正，因为前面已经重新计算需要缩放的距离，相当于大小已经经过了校正
          if (command === OperateResizeHandlers.RIGHT_BOTTOM) {
            width = getSizeWithinRange(elOriginWidth + revisedX, 'width')
            height = getSizeWithinRange(elOriginHeight + revisedY, 'height')
          }
          else if (command === OperateResizeHandlers.LEFT_BOTTOM) {
            width = getSizeWithinRange(elOriginWidth - revisedX, 'width')
            height = getSizeWithinRange(elOriginHeight + revisedY, 'height')
            left = elOriginLeft - (width - elOriginWidth)
          }
          else if (command === OperateResizeHandlers.LEFT_TOP) {
            width = getSizeWithinRange(elOriginWidth - revisedX, 'width')
            height = getSizeWithinRange(elOriginHeight - revisedY, 'height')
            left = elOriginLeft - (width - elOriginWidth)
            top = elOriginTop - (height - elOriginHeight)
          }
          else if (command === OperateResizeHandlers.RIGHT_TOP) {
            width = getSizeWithinRange(elOriginWidth + revisedX, 'width')
            height = getSizeWithinRange(elOriginHeight - revisedY, 'height')
            top = elOriginTop - (height - elOriginHeight)
          }
          else if (command === OperateResizeHandlers.TOP) {
            height = getSizeWithinRange(elOriginHeight - revisedY, 'height')
            top = elOriginTop - (height - elOriginHeight)
          }
          else if (command === OperateResizeHandlers.BOTTOM) {
            height = getSizeWithinRange(elOriginHeight + revisedY, 'height')
          }
          else if (command === OperateResizeHandlers.LEFT) {
            width = getSizeWithinRange(elOriginWidth - revisedX, 'width')
            left = elOriginLeft - (width - elOriginWidth)
          }
          else if (command === OperateResizeHandlers.RIGHT) {
            width = getSizeWithinRange(elOriginWidth + revisedX, 'width')
          }
        }

        const correctRotatedElementPosition = () => {
          // 获取当前元素的基点坐标，与初始状态时的基点坐标进行对比，并计算差值进行元素位置的校正
          const currentPoints = getRotateElementPoints({ width, height, left, top }, elRotate)
          const currentOppositePoint = getOppositePoint(command, currentPoints)
          const currentBaseLeft = currentOppositePoint.left
          const currentBaseTop = currentOppositePoint.top

          const offsetX = currentBaseLeft - baseLeft
          const offsetY = currentBaseTop - baseTop

          left = left - offsetX
          top = top - offsetY
        }

        updateRotatedElementSize()
        correctRotatedElementPosition()

        if (isCornerScaling) {
          const currentPoints = getRotateElementPoints({ width, height, left, top }, elRotate)
          const currentHandlerPoint = getResizeHandlerPoint(command, currentPoints)
          const { offsetX, offsetY } = alignedAdsorption(currentHandlerPoint.left, currentHandlerPoint.top)

          if (offsetX || offsetY) {
            const worldCorrectionX = -offsetX
            const worldCorrectionY = -offsetY

            if (fixedRatio) {
              const ratioDirection = command === OperateResizeHandlers.RIGHT_BOTTOM || command === OperateResizeHandlers.LEFT_TOP ? 1 : -1
              const vectorX = Math.cos(rotateRadian) - Math.sin(rotateRadian) * ratioDirection / aspectRatio
              const vectorY = Math.sin(rotateRadian) + Math.cos(rotateRadian) * ratioDirection / aspectRatio

              if (offsetY && vectorY) revisedX = revisedX + worldCorrectionY / vectorY
              else if (offsetX && vectorX) revisedX = revisedX + worldCorrectionX / vectorX
              revisedY = ratioDirection * revisedX / aspectRatio
            }
            else {
              const localCorrectionX = Math.cos(rotateRadian) * worldCorrectionX + Math.sin(rotateRadian) * worldCorrectionY
              const localCorrectionY = Math.cos(rotateRadian) * worldCorrectionY - Math.sin(rotateRadian) * worldCorrectionX

              revisedX = revisedX + localCorrectionX
              revisedY = revisedY + localCorrectionY
            }

            updateRotatedElementSize()
            correctRotatedElementPosition()
          }
        }
      }

      // 元素未被旋转的情况下，正常计算新的位置大小即可，无需复杂的校正等工作
      // 额外需要处理对齐吸附相关的操作
      // 锁定宽高比例相关的操作同上，不再赘述
      else {
        let moveX = x / canvasScale.value
        let moveY = y / canvasScale.value

        if (fixedRatio) {
          if (command === OperateResizeHandlers.RIGHT_BOTTOM || command === OperateResizeHandlers.LEFT_TOP) moveY = moveX / aspectRatio
          if (command === OperateResizeHandlers.LEFT_BOTTOM || command === OperateResizeHandlers.RIGHT_TOP) moveY = -moveX / aspectRatio
        }

        if (command === OperateResizeHandlers.RIGHT_BOTTOM) {
          const { offsetX, offsetY } = alignedAdsorption(elOriginLeft + elOriginWidth + moveX, elOriginTop + elOriginHeight + moveY)
          moveX = moveX - offsetX
          moveY = moveY - offsetY
          if (fixedRatio) {
            if (offsetY) moveX = moveY * aspectRatio
            else moveY = moveX / aspectRatio
          }
          width = getSizeWithinRange(elOriginWidth + moveX, 'width')
          height = getSizeWithinRange(elOriginHeight + moveY, 'height')
        }
        else if (command === OperateResizeHandlers.LEFT_BOTTOM) {
          const { offsetX, offsetY } = alignedAdsorption(elOriginLeft + moveX, elOriginTop + elOriginHeight + moveY)
          moveX = moveX - offsetX
          moveY = moveY - offsetY
          if (fixedRatio) {
            if (offsetY) moveX = -moveY * aspectRatio
            else moveY = -moveX / aspectRatio
          }
          width = getSizeWithinRange(elOriginWidth - moveX, 'width')
          height = getSizeWithinRange(elOriginHeight + moveY, 'height')
          left = elOriginLeft - (width - elOriginWidth)
        }
        else if (command === OperateResizeHandlers.LEFT_TOP) {
          const { offsetX, offsetY } = alignedAdsorption(elOriginLeft + moveX, elOriginTop + moveY)
          moveX = moveX - offsetX
          moveY = moveY - offsetY
          if (fixedRatio) {
            if (offsetY) moveX = moveY * aspectRatio
            else moveY = moveX / aspectRatio
          }
          width = getSizeWithinRange(elOriginWidth - moveX, 'width')
          height = getSizeWithinRange(elOriginHeight - moveY, 'height')
          left = elOriginLeft - (width - elOriginWidth)
          top = elOriginTop - (height - elOriginHeight)
        }
        else if (command === OperateResizeHandlers.RIGHT_TOP) {
          const { offsetX, offsetY } = alignedAdsorption(elOriginLeft + elOriginWidth + moveX, elOriginTop + moveY)
          moveX = moveX - offsetX
          moveY = moveY - offsetY
          if (fixedRatio) {
            if (offsetY) moveX = -moveY * aspectRatio
            else moveY = -moveX / aspectRatio
          }
          width = getSizeWithinRange(elOriginWidth + moveX, 'width')
          height = getSizeWithinRange(elOriginHeight - moveY, 'height')
          top = elOriginTop - (height - elOriginHeight)
        }
        else if (command === OperateResizeHandlers.LEFT) {
          const { offsetX } = alignedAdsorption(elOriginLeft + moveX, null)
          moveX = moveX - offsetX
          width = getSizeWithinRange(elOriginWidth - moveX, 'width')
          left = elOriginLeft - (width - elOriginWidth)
        }
        else if (command === OperateResizeHandlers.RIGHT) {
          const { offsetX } = alignedAdsorption(elOriginLeft + elOriginWidth + moveX, null)
          moveX = moveX - offsetX
          width = getSizeWithinRange(elOriginWidth + moveX, 'width')
        }
        else if (command === OperateResizeHandlers.TOP) {
          const { offsetY } = alignedAdsorption(null, elOriginTop + moveY)
          moveY = moveY - offsetY
          height = getSizeWithinRange(elOriginHeight - moveY, 'height')
          top = elOriginTop - (height - elOriginHeight)
        }
        else if (command === OperateResizeHandlers.BOTTOM) {
          const { offsetY } = alignedAdsorption(null, elOriginTop + elOriginHeight + moveY)
          moveY = moveY - offsetY
          height = getSizeWithinRange(elOriginHeight + moveY, 'height')
        }
      }
      
      elementList.value = elementList.value.map(el => {
        if (element.id !== el.id) return el
        if (el.type === 'shape' && 'pathFormula' in el && el.pathFormula) {
          const pathFormula = SHAPE_PATH_FORMULAS[el.pathFormula]

          let path = ''
          if ('editable' in pathFormula) path = pathFormula.formula(width, height, el.keypoints!)
          else path = pathFormula.formula(width, height)

          return {
            ...el, left, top, width, height,
            viewBox: [width, height],
            path,
            ...getKeepSizePatternProps(el, left, top, width, height),
          }
        }
        if (el.type === 'table') {
          if (originTableRowHeights?.length) {
            const heightRatio = height / elOriginHeight
            const rowHeights = el.data.map((_, rowIndex) => {
              const rowHeight = originTableRowHeights[rowIndex] || originTableCellMinHeight
              return Math.max(originTableCellMinHeight, rowHeight * heightRatio)
            })

            return {
              ...el, left, top, width, height,
              rowHeights,
            }
          }

          let cellMinHeight = originTableCellMinHeight + (height - elOriginHeight) / el.data.length
          cellMinHeight = cellMinHeight < 36 ? 36 : cellMinHeight

          if (cellMinHeight === originTableCellMinHeight) return { ...el, left, width }
          return {
            ...el, left, top, width, height,
            cellMinHeight: cellMinHeight < 36 ? 36 : cellMinHeight,
          }
        }
        return { ...el, left, top, width, height, ...getKeepSizePatternProps(el, left, top, width, height), ...getTextFixedHeightProps(el) }
      })
    }

    const handleMouseup = (e: MouseEvent | TouchEvent) => {
      isMouseDown = false
      
      document.ontouchmove = null
      document.ontouchend = null
      document.onmousemove = null
      document.onmouseup = null

      alignmentLines.value = []

      const currentPageX = e instanceof MouseEvent ? e.pageX : e.changedTouches[0].pageX
      const currentPageY = e instanceof MouseEvent ? e.pageY : e.changedTouches[0].pageY
      
      if (startPageX === currentPageX && startPageY === currentPageY) {
        // Bấm tay cầm mà không kéo: khôi phục đúng trạng thái lúc bắt đầu
        // (mousemove xen giữa vẫn có thể đã đổi elementList cục bộ), tắt
        // cờ scaling rồi mới thoát — trước đây return sớm mà không tắt cờ.
        elementList.value = originElementList
        mainStore.setScalingState(false)
        return
      }

      slidesStore.updateSlide({ elements: elementList.value })
      mainStore.setScalingState(false)

      addHistorySnapshot()
      // Ghi snapshot NGAY lúc thả chuột (không chờ debounce 300ms): mỗi lần
      // kéo là đúng 1 mục lịch sử — kéo lần nữa trong 300ms cũng không gộp
      // chung, 1 lần Ctrl+Z khôi phục đúng 1 lần kéo.
      void flushHistorySnapshots()
    }

    if (isTouchEvent) {
      document.ontouchmove = handleMousemove
      document.ontouchend = handleMouseup
    }
    else {
      document.onmousemove = handleMousemove
      document.onmouseup = handleMouseup
    }
  }

  // 多选元素缩放
  // Góc kéo mặc định CO ĐỀU (X làm chủ, Y suy ra); giữ Shift/Ctrl để co tự do.
  // (Ngược quy ước multi-scale cũ: góc tự do, Shift khóa tỉ lệ.)
  const scaleMultiElement = (e: MouseEvent, range: MultiSelectRange, command: OperateResizeHandlers) => {
    let isMouseDown = true
    mainStore.setScalingState(true)

    const { minX, maxX, minY, maxY } = range
    const startPageX = e.pageX
    const startPageY = e.pageY

    const originElementList: PPTElement[] = JSON.parse(JSON.stringify(elementList.value))

    // Chỉ biến đổi các phần tử đang chọn (loại locked để phòng thủ —
    // selectAll/框选 đã loại locked khỏi vùng chọn)
    const isScalable = (el: PPTElement) => activeElementIdList.value.includes(el.id) && !el.lock

    // KHÔNG còn sàn chung MIN_SIZE ở đây: sàn chung chặn cả vùng chọn khi
    // co nhỏ (dòng body cao 50px cho sàn 0,8 → kéo vào 50% chỉ co được
    // 20%). Tỉ lệ đi theo chuột tự do (kẹp >= 0 trong computeMultiScale);
    // giới hạn cỡ tối thiểu kẹp từng phần tử trong scaleMultiElementItem.

    const uniform = isCornerResizeHandler(command) && !ctrlOrShiftKeyActive.value

    document.onmousemove = e => {
      if (!isMouseDown) return

      const dx = (e.pageX - startPageX) / canvasScale.value
      const dy = (e.pageY - startPageY) / canvasScale.value

      const { widthScale, heightScale, currentMinX, currentMinY } = computeMultiScale(range, command, dx, dy, uniform, 0, 0)

      // Mọi giá trị tính TỪ ORIGIN (không cộng dồn); mousemove chỉ ghi ref cục bộ,
      // mouseup mới commit vào store + 1 snapshot (1 lần Ctrl+Z cho cả lần kéo)
      elementList.value = elementList.value.map(el => {
        if (!isScalable(el)) return el
        const origin = originElementList.find(originEl => originEl.id === el.id)
        if (!origin) return el
        return scaleMultiElementItem(origin, el, widthScale, heightScale, uniform, { minX, minY, currentMinX, currentMinY })
      })
    }

    document.onmouseup = e => {
      isMouseDown = false
      document.onmousemove = null
      document.onmouseup = null
      mainStore.setScalingState(false)

      // Bấm tay cầm mà không kéo: khôi phục đúng trạng thái lúc bắt đầu
      // (mousemove xen giữa mousedown/mouseup vẫn có thể đã đổi elementList
      // cục bộ — VD kẹp MIN_SIZE phóng to vùng chọn), không ghi store,
      // không chụp snapshot.
      if (startPageX === e.pageX && startPageY === e.pageY) {
        elementList.value = originElementList
        return
      }

      slidesStore.updateSlide({ elements: elementList.value })
      addHistorySnapshot()
      // Ghi snapshot NGAY lúc thả chuột (không chờ debounce 300ms): mỗi lần
      // kéo là đúng 1 mục lịch sử — kéo lần nữa trong 300ms cũng không gộp
      // chung, 1 lần Ctrl+Z khôi phục đúng 1 lần kéo.
      void flushHistorySnapshots()
    }
  }

  return {
    scaleElement,
    scaleMultiElement,
  }
}
