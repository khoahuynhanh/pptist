// Hình học + hậu xử lý cho export PPTX: crop ảnh theo % và custGeom cho ảnh.
// Vấn đề gốc: nhánh xuất ảnh trong useExport.ts chia clip.range (đơn vị % 0-100)
// cho ratioPx2Inch (=128) như thể nó là pixel, nên srcRect sai (logo/footer bị cắt
// đuôi). Nhánh pattern fill làm đúng theo % — file này gom công thức đúng đó lại
// và thêm phần gộp ảnh + shape clip/đã sửa điểm thành 1 phần tử duy nhất:
// chính ảnh mang custGeom của nó (pptxgenjs chỉ cho pic là rect/ellipse qua API,
// nên custGeom phải chèn bằng hậu xử lý zip, cùng kiểu fixViewPropsZoom100).

import JSZip from 'jszip'
import {
  normalizePathToEditCommands,
  viewBoxPointToSlide,
  type EditCommand,
  type ShapeFrameGeometry,
} from './svgPathParser'

export const EMU_PER_INCH = 914400

/** Inch → EMU, giống hàm N() của pptxgenjs (Math.round). */
export const inchToEmu = (inches: number): number => Math.round(inches * EMU_PER_INCH)

export type ClipRange = [[number, number], [number, number]]

/**
 * Chuẩn hóa clip.range (đơn vị %) về [0, 100].
 * Deck cũ lưu range vượt 100 (ví dụ logo/footer [[0,0],[104.17,104.17]]) — kẹp về
 * 100 nghĩa là "không cắt", khớp cách canvas vẽ (useClipImage chia /100).
 * Trục suy biến (end <= start) thì trả về đầy đủ để không chia cho 0.
 */
export function normalizeClipRange(range: ClipRange): ClipRange {
  const clamp = (v: number) => Math.min(100, Math.max(0, v))
  const [[x0, y0], [x1, y1]] = range
  let nx0 = clamp(x0)
  let ny0 = clamp(y0)
  let nx1 = clamp(x1)
  let ny1 = clamp(y1)
  // Trục suy biến (end <= start) thì trả về đầy đủ ở trục đó để không chia cho 0.
  if (nx1 <= nx0) {
    nx0 = 0
    nx1 = 100
  }
  if (ny1 <= ny0) {
    ny0 = 0
    ny1 = 100
  }
  return [[nx0, ny0], [nx1, ny1]]
}

export interface ImageCropOptions {
  /** Rộng ảnh "thật" (inch) = w khung / fracW — giống nhánh pattern fill. */
  w: number
  h: number
  sizing: { type: 'crop'; x: number; y: number; w: number; h: number }
}

/**
 * Công thức crop ảnh theo % — khớp canvas (useClipImage: widthScale =
 * (endX - startX)/100) và nhánh pattern fill trong useExport.ts.
 * Trả null khi range phủ đủ [0,100] (không cắt) để phía gọi bỏ sizing hẳn,
 * pptxgenjs sẽ không viết srcRect → ảnh đầy đủ.
 */
export function computeImageCropOptions(
  elWidth: number,
  elHeight: number,
  range: ClipRange,
  ratioPx2Inch: number,
): ImageCropOptions | null {
  const [[startX, startY], [endX, endY]] = normalizeClipRange(range)
  const fracW = (endX - startX) / 100
  const fracH = (endY - startY) / 100
  if (fracW >= 1 - 1e-9 && fracH >= 1 - 1e-9) return null
  const w = elWidth / fracW / ratioPx2Inch
  const h = elHeight / fracH / ratioPx2Inch
  return {
    w,
    h,
    sizing: {
      type: 'crop',
      x: (startX / 100) * w,
      y: (startY / 100) * h,
      w: elWidth / ratioPx2Inch,
      h: elHeight / ratioPx2Inch,
    },
  }
}

// ---------------------------------------------------------------------------
// Bbox khít (tight) của path — trình duyệt tính pattern objectBoundingBox theo
// bbox khít của path, không phải bbox của điểm điều khiển. Cần cho ảnh pattern:
// tile ảnh là bbox của path, còn frame element chỉ là khung chứa.
// ---------------------------------------------------------------------------

export interface PathBBox {
  minX: number
  minY: number
  maxX: number
  maxY: number
}

/** Cực trị 1 chiều của cung cubic: nghiệm đạo hàm trong (0,1). */
function cubicExtrema(p0: number, c1: number, c2: number, p3: number): number[] {
  const a = -p0 + 3 * c1 - 3 * c2 + p3
  const b = 2 * (p0 - 2 * c1 + c2)
  const c = -p0 + c1
  const ts: number[] = []
  if (Math.abs(a) < 1e-12) {
    if (Math.abs(b) > 1e-12) {
      const t = -c / b
      if (t > 0 && t < 1) ts.push(t)
    }
  } else {
    const disc = b * b - 4 * a * c
    if (disc >= 0) {
      const sq = Math.sqrt(disc)
      for (const t of [(-b + sq) / (2 * a), (-b - sq) / (2 * a)]) {
        if (t > 0 && t < 1) ts.push(t)
      }
    }
  }
  return ts
}

function cubicAt(p0: number, c1: number, c2: number, p3: number, t: number): number {
  const u = 1 - t
  return u * u * u * p0 + 3 * u * u * t * c1 + 3 * u * t * t * c2 + t * t * t * p3
}

/** Bbox khít của dãy lệnh đã normalize (M/L/C/Z tuyệt đối). */
export function getCommandsBBox(commands: EditCommand[]): PathBBox | null {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  let cx = 0
  let cy = 0
  let sx = 0
  let sy = 0
  const include = (x: number, y: number) => {
    if (x < minX) minX = x
    if (x > maxX) maxX = x
    if (y < minY) minY = y
    if (y > maxY) maxY = y
  }
  for (const cmd of commands) {
    if (cmd.type === 'M') {
      cx = cmd.x
      cy = cmd.y
      sx = cx
      sy = cy
      include(cx, cy)
    } else if (cmd.type === 'L') {
      cx = cmd.x
      cy = cmd.y
      include(cx, cy)
    } else if (cmd.type === 'C') {
      const { x1, y1, x2, y2, x, y } = cmd
      include(x, y)
      const ts = new Set<number>([
        ...cubicExtrema(cx, x1, x2, x),
        ...cubicExtrema(cy, y1, y2, y),
      ])
      for (const t of ts) {
        include(cubicAt(cx, x1, x2, x, t), cubicAt(cy, y1, y2, y, t))
      }
      cx = x
      cy = y
    } else if (cmd.type === 'Z') {
      cx = sx
      cy = sy
      include(cx, cy)
    }
  }
  if (!isFinite(minX)) return null
  return { minX, minY, maxX, maxY }
}

/** Bbox khít của path `d` (chuỗi). Trả null khi path rỗng/lỗi. */
export function getTightPathBBox(d: string): PathBBox | null {
  try {
    return getCommandsBBox(normalizePathToEditCommands(d))
  } catch {
    return null
  }
}

/**
 * Bake flipH/flipV vào lệnh path: lật quanh tâm khung viewBox
 * (x' = viewBoxW - x, y' = viewBoxH - y) — giống CSS rotateY/X(180deg) mà
 * canvas áp lên nội dung element. Làm vậy vì pic PowerPoint lật quanh tâm
 * KHUNG PIC (bbox), còn canvas lật quanh tâm KHUNG ELEMENT; khi path tràn
 * khung (Sửa điểm) hai tâm này khác nhau.
 */
export function flipEditCommands(
  commands: EditCommand[],
  viewBoxW: number,
  viewBoxH: number,
  flipH: boolean,
  flipV: boolean,
): EditCommand[] {
  if (!flipH && !flipV) return commands
  return commands.map((cmd) => {
    if (cmd.type === 'M' || cmd.type === 'L') {
      return {
        ...cmd,
        x: flipH ? viewBoxW - cmd.x : cmd.x,
        y: flipV ? viewBoxH - cmd.y : cmd.y,
      }
    }
    if (cmd.type === 'C') {
      return {
        ...cmd,
        x1: flipH ? viewBoxW - cmd.x1 : cmd.x1,
        y1: flipV ? viewBoxH - cmd.y1 : cmd.y1,
        x2: flipH ? viewBoxW - cmd.x2 : cmd.x2,
        y2: flipV ? viewBoxH - cmd.y2 : cmd.y2,
        x: flipH ? viewBoxW - cmd.x : cmd.x,
        y: flipV ? viewBoxH - cmd.y : cmd.y,
      }
    }
    return cmd
  })
}

// ---------------------------------------------------------------------------
// custGeom: dựng <a:custGeom> y hệt pptxgenjs viết cho shape (đã đối chiếu với
// file tham chiếu do chính pptxgenjs 3.12.0 sinh ra).
// ---------------------------------------------------------------------------

export type CustGeomPoint =
  | { x: number; y: number; moveTo?: boolean }
  | { x: number; y: number; curve: { type: 'cubic'; x1: number; y1: number; x2: number; y2: number } }
  | { x: number; y: number; curve: { type: 'quadratic'; x1: number; y1: number } }
  | { close: true }

/** Lệnh viewBox → điểm inch tương đối gốc (originX, originY), theo tỉ lệ render. */
export function editCommandsToInches(
  commands: EditCommand[],
  originX: number,
  originY: number,
  scaleX: number,
  scaleY: number,
  ratioPx2Inch: number,
): CustGeomPoint[] {
  const points: CustGeomPoint[] = []
  for (const cmd of commands) {
    if (cmd.type === 'M') {
      points.push({
        x: ((cmd.x - originX) * scaleX) / ratioPx2Inch,
        y: ((cmd.y - originY) * scaleY) / ratioPx2Inch,
        moveTo: true,
      })
    } else if (cmd.type === 'L') {
      points.push({
        x: ((cmd.x - originX) * scaleX) / ratioPx2Inch,
        y: ((cmd.y - originY) * scaleY) / ratioPx2Inch,
      })
    } else if (cmd.type === 'C') {
      points.push({
        x: ((cmd.x - originX) * scaleX) / ratioPx2Inch,
        y: ((cmd.y - originY) * scaleY) / ratioPx2Inch,
        curve: {
          type: 'cubic',
          x1: ((cmd.x1 - originX) * scaleX) / ratioPx2Inch,
          y1: ((cmd.y1 - originY) * scaleY) / ratioPx2Inch,
          x2: ((cmd.x2 - originX) * scaleX) / ratioPx2Inch,
          y2: ((cmd.y2 - originY) * scaleY) / ratioPx2Inch,
        },
      })
    } else if (cmd.type === 'Z') {
      points.push({ close: true })
    }
  }
  return points
}

/**
 * Dựng <a:custGeom> từ điểm inch. pathWEmu/pathHEmu = ext của path (EMU).
 * Định dạng khớp pptxgenjs: <a:avLst/><a:gdLst></a:gdLst><a:ahLst/>
 * <a:cxnLst/><a:rect l="0" t="0" r="0" b="0"/><a:pathLst><a:path w h>...
 */
export function buildCustGeomXml(
  points: CustGeomPoint[],
  pathWEmu: number,
  pathHEmu: number,
): string {
  let path = ''
  for (const p of points) {
    if ('close' in p) {
      path += '<a:close/>'
    } else if ('moveTo' in p && p.moveTo) {
      path += `<a:moveTo><a:pt x="${inchToEmu(p.x)}" y="${inchToEmu(p.y)}"/></a:moveTo>`
    } else if ('curve' in p && p.curve) {
      if (p.curve.type === 'cubic') {
        path += `<a:cubicBezTo><a:pt x="${inchToEmu(p.curve.x1)}" y="${inchToEmu(p.curve.y1)}"/><a:pt x="${inchToEmu(p.curve.x2)}" y="${inchToEmu(p.curve.y2)}"/><a:pt x="${inchToEmu(p.x)}" y="${inchToEmu(p.y)}"/></a:cubicBezTo>`
      } else if (p.curve.type === 'quadratic') {
        path += `<a:quadBezTo><a:pt x="${inchToEmu(p.curve.x1)}" y="${inchToEmu(p.curve.y1)}"/><a:pt x="${inchToEmu(p.x)}" y="${inchToEmu(p.y)}"/></a:quadBezTo>`
      } else {
        // Kiểu cong lạ (arc) không xuất hiện qua toPoints/normalize; giữ điểm cuối.
        path += `<a:lnTo><a:pt x="${inchToEmu(p.x)}" y="${inchToEmu(p.y)}"/></a:lnTo>`
      }
    } else {
      path += `<a:lnTo><a:pt x="${inchToEmu(p.x)}" y="${inchToEmu(p.y)}"/></a:lnTo>`
    }
  }
  return `<a:custGeom><a:avLst/><a:gdLst></a:gdLst><a:ahLst/><a:cxnLst/><a:rect l="l" t="t" r="r" b="b"/><a:pathLst><a:path w="${pathWEmu}" h="${pathHEmu}">${path}</a:path></a:pathLst></a:custGeom>`
}

/**
 * Dựng <a:ln> cho pic — y hệt pptxgenjs viết cho shape line
 * (<a:ln w="25400"><a:solidFill><a:srgbClr val="00FF00"/></a:solidFill>
 * <a:prstDash val="dash"/></a:ln>). Dùng khi shape pattern bị bỏ qua
 * (đã gộp vào pic) mà vẫn có viền: viền chuyển sang pic.
 * `line` là kết quả của getOutlineOption trong useExport.ts
 * ({ color, transparency, width (pt), dashType }).
 */
export function buildPicLineXml(line: {
  color?: string
  transparency?: number
  width?: number
  dashType?: string
}): string {
  const hex = (line.color || '#000000').replace('#', '')
  const widthPt = line.width ?? 1
  const transparency = line.transparency || 0
  const srgbClr =
    transparency > 0
      ? `<a:srgbClr val="${hex}"><a:alpha val="${Math.round((100 - transparency) * 1000)}"/></a:srgbClr>`
      : `<a:srgbClr val="${hex}"/>`
  return `<a:ln w="${Math.round(widthPt * 12700)}"><a:solidFill>${srgbClr}</a:solidFill><a:prstDash val="${line.dashType || 'solid'}"/></a:ln>`
}

// ---------------------------------------------------------------------------
// Ảnh pattern: pic phải mang geometry của shape (path đã sửa điểm, có thể tràn
// khung) + khung = bbox khít của path. Khung pic trong slide (inch) được tính
// sao cho tâm bbox sau xoay trùng đúng vị trí canvas (xoay quanh tâm frame).
// ---------------------------------------------------------------------------

export interface PatternPicGeom {
  custGeomXml: string
  /** Khung pic (inch) — ghi đè off/ext của pic. */
  frame: { x: number; y: number; w: number; h: number }
}

export interface PatternPicGeomInput {
  path: string
  viewBox: [number, number]
  left: number
  top: number
  width: number
  height: number
  rotate?: number
  flipH?: boolean
  flipV?: boolean
}

export function buildPatternPicGeom(
  el: PatternPicGeomInput,
  ratioPx2Inch: number,
): PatternPicGeom | null {
  let commands: EditCommand[]
  try {
    commands = normalizePathToEditCommands(el.path)
  } catch {
    return null
  }
  commands = flipEditCommands(commands, el.viewBox[0], el.viewBox[1], !!el.flipH, !!el.flipV)
  const bbox = getCommandsBBox(commands)
  if (!bbox) return null
  const scaleX = el.width / el.viewBox[0]
  const scaleY = el.height / el.viewBox[1]
  const bboxWpx = (bbox.maxX - bbox.minX) * scaleX
  const bboxHpx = (bbox.maxY - bbox.minY) * scaleY
  if (bboxWpx <= 0 || bboxHpx <= 0) return null

  // Tâm bbox (hệ viewBox) → tọa độ slide (xoay quanh tâm frame, giống canvas).
  const frameGeometry: ShapeFrameGeometry = {
    left: el.left,
    top: el.top,
    width: el.width,
    height: el.height,
    rotate: el.rotate ?? 0,
    flipH: false,
    flipV: false,
    viewBox: el.viewBox,
  }
  const centerSlide = viewBoxPointToSlide(frameGeometry, {
    x: (bbox.minX + bbox.maxX) / 2,
    y: (bbox.minY + bbox.maxY) / 2,
  })
  const frame = {
    x: (centerSlide.x - bboxWpx / 2) / ratioPx2Inch,
    y: (centerSlide.y - bboxHpx / 2) / ratioPx2Inch,
    w: bboxWpx / ratioPx2Inch,
    h: bboxHpx / ratioPx2Inch,
  }
  const points = editCommandsToInches(commands, bbox.minX, bbox.minY, scaleX, scaleY, ratioPx2Inch)
  return {
    custGeomXml: buildCustGeomXml(points, inchToEmu(frame.w), inchToEmu(frame.h)),
    frame,
  }
}

// ---------------------------------------------------------------------------
// Patch XML: chèn custGeom (+ khung) vào pic đã sinh bởi pptxgenjs.
// ---------------------------------------------------------------------------

export interface PicGeomPatch {
  slideIndex: number
  /** Thứ tự addImage trên slide (0-based), đếm mọi addImage kể cả nền SVG. */
  imageIndex: number
  custGeomXml: string
  /** Khung pic (inch) — ghi đè off/ext khi path tràn khung element. */
  frame?: { x: number; y: number; w: number; h: number }
  /** Viền pic (<a:ln>) — chèn sau custGeom, trước effectLst nếu có. */
  lineXml?: string
}

/**
 * Patch 1 pic trong XML slide: thay <a:prstGeom> bằng custGeom cho trước,
 * ghi đè off/ext khi có frame. Không tìm thấy pic / prstGeom → trả nguyên
 * XML (fail-safe: export không bao giờ vỡ vì patch).
 */
export function patchPicGeometryXml(
  slideXml: string,
  imageName: string,
  patch: PicGeomPatch,
): string {
  const nameIdx = slideXml.indexOf(`name="${imageName}"`)
  if (nameIdx < 0) return slideXml
  const picStart = slideXml.lastIndexOf('<p:pic>', nameIdx)
  const picEnd = slideXml.indexOf('</p:pic>', nameIdx)
  if (picStart < 0 || picEnd < 0) return slideXml
  const picBlock = slideXml.slice(picStart, picEnd + '</p:pic>'.length)
  const prstGeomMatch = picBlock.match(/<a:prstGeom prst="(?:rect|ellipse)"><a:avLst\/><\/a:prstGeom>/)
  if (!prstGeomMatch) return slideXml

  let newBlock = picBlock.replace(prstGeomMatch[0], patch.custGeomXml)
  if (patch.lineXml) {
    // Thứ tự spPr: xfrm, geom, fill, ln, effectLst — ln vào sau custGeom.
    newBlock = newBlock.replace('</a:custGeom>', `</a:custGeom>${patch.lineXml}`)
  }
  if (patch.frame) {
    newBlock = newBlock
      .replace(
        /<a:off x="-?\d+" y="-?\d+"\/>/,
        `<a:off x="${inchToEmu(patch.frame.x)}" y="${inchToEmu(patch.frame.y)}"/>`,
      )
      .replace(
        /<a:ext cx="\d+" cy="\d+"\/>/,
        `<a:ext cx="${inchToEmu(patch.frame.w)}" cy="${inchToEmu(patch.frame.h)}"/>`,
      )
  }
  return slideXml.slice(0, picStart) + newBlock + slideXml.slice(picEnd + '</p:pic>'.length)
}

// ---------------------------------------------------------------------------
// Hậu xử lý zip: sửa viewProps về 100% (như trước) + chèn custGeom cho pic.
// Lỗi ở bước nào cũng trả về blob gốc để export không bao giờ vỡ.
// ---------------------------------------------------------------------------

const PPTX_MIME_TYPE =
  'application/vnd.openxmlformats-officedocument.presentationml.presentation'

export async function postProcessPPTX(
  arrayBuffer: ArrayBuffer,
  picGeomPatches: PicGeomPatch[] = [],
): Promise<Blob> {
  const originalBlob = new Blob([arrayBuffer], { type: PPTX_MIME_TYPE })
  try {
    const zip = await JSZip.loadAsync(arrayBuffer)
    let changed = false

    // viewProps: zoom 100%, origin 0/0 (đúng chuỗi pptxgenjs 3.12.0 viết,
    // như fixViewPropsZoom100 cũ đã làm — không dùng regex <p:viewPr scale>
    // vì template thật dùng <a:sx n="136" d="100"/>).
    const viewPropsEntry = zip.file('ppt/viewProps.xml')
    if (viewPropsEntry) {
      const viewPropsXml = await viewPropsEntry.async('string')
      const fixedViewPropsXml = viewPropsXml
        .replace('<a:sx n="136" d="100"/>', '<a:sx n="100" d="100"/>')
        .replace('<a:sy n="136" d="100"/>', '<a:sy n="100" d="100"/>')
        .replace('<p:origin x="216" y="312"/>', '<p:origin x="0" y="0"/>')
      if (fixedViewPropsXml !== viewPropsXml) {
        zip.file('ppt/viewProps.xml', fixedViewPropsXml)
        changed = true
      }
    }

    // Pic geometry patches, nhóm theo slide.
    if (picGeomPatches.length) {
      const bySlide = new Map<number, PicGeomPatch[]>()
      for (const patch of picGeomPatches) {
        const list = bySlide.get(patch.slideIndex) || []
        list.push(patch)
        bySlide.set(patch.slideIndex, list)
      }
      for (const [slideIndex, patches] of bySlide) {
        const entry = zip.file(`ppt/slides/slide${slideIndex + 1}.xml`)
        if (!entry) continue
        let xml = await entry.async('string')
        const before = xml
        for (const patch of patches) {
          xml = patchPicGeometryXml(xml, `Image ${patch.imageIndex}`, patch)
        }
        if (xml !== before) {
          zip.file(`ppt/slides/slide${slideIndex + 1}.xml`, xml)
          changed = true
        }
      }
    }

    if (!changed) return originalBlob
    return await zip.generateAsync({ type: 'blob', mimeType: PPTX_MIME_TYPE, compression: 'DEFLATE' })
  } catch {
    return originalBlob
  }
}
