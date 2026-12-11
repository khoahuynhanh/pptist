// Tỉ lệ co/giãn group (p:grpSp) cho chữ khi nhập PPTX.
//
// Nguyên nhân: file xuất từ Canva (và một số trình khác) gói toàn bộ nội
// dung slide trong một group có chExt lớn hơn ext (vd: không gian con
// 1917.8x1080 thu về 1438.4x810pt, tỉ lệ 0.75). PowerPoint/WPS/Canva co cả
// khung lẫn cỡ chữ theo tỉ lệ group. pptxtojson đã gấp tỉ lệ group vào
// left/top/width/height của phần tử con, NHƯNG font-size / letter-spacing /
// line-height trong HTML content vẫn là số gốc chưa co — chữ render to hơn
// khung đúng bằng nghịch đảo tỉ lệ group (0.75 -> to hơn 33%), tràn khung
// và xuống dòng khắp nơi (tiêu đề rớt chữ cuối, badge vai trò rớt chữ 当).
//
// Cách làm: sau khi parse() trả kết quả, quét trực tiếp file PPTX (JSZip,
// cùng mẫu pptxSvg.ts) tính tỉ lệ group tích lũy cho từng shape trên từng
// slide, kèm hình học tuyệt đối (pt) để đối chiếu với phần tử pptxtojson.
// useImport nhân tỉ lệ đó vào textRatio khi dựng phần tử chữ/shape/bảng.
// Không khớp được thì tỉ lệ = 1 (giữ nguyên hành vi cũ).
//
// Chỉ ghi shape có tỉ lệ dọc lệch 1 (shape không co không cần sửa, cũng
// tránh giành khớp của shape có co trùng tên/hình học). Phần tử từ
// master/layout không nằm trong slide XML nên không khớp -> tỉ lệ 1.

// Import trực tiếp file JS của jszip (KHÔNG qua entry `jszip`): lý do như
// pptxSvg.ts — tránh kéo @types/node vào chương trình TS qua index.d.ts.
// @ts-ignore — jszip/dist/jszip.min.js không có type declaration riêng.
import JSZip from 'jszip/dist/jszip.min.js'

export interface GroupScaleRecord {
  name: string
  /** hình học tuyệt đối trên slide (pt), cùng hệ với phần tử pptxtojson
   * sau khi useImport cộng offset các group cha */
  left: number
  top: number
  width: number
  height: number
  /** tỉ lệ co dọc tích lũy của các group chứa shape (1 = không co) */
  scale: number
  /** đã khớp với một phần tử rồi (tránh khớp trùng khi shape giống hệt) */
  used?: boolean
}

const EMU_PER_PT = 12700
const GEO_TOLERANCE_PT = 1.5
const SCALE_EPSILON = 0.001

// ---------------------------------------------------------------------------
// XML tối giản (không phụ thuộc DOMParser để chạy được cả trong node harness):
// chỉ cần tên tag, attribute và cây con; nội dung text bỏ qua. Cùng mẫu
// pptxSvg.ts.
// ---------------------------------------------------------------------------

interface XmlNode {
  tag: string
  attrs: Record<string, string>
  children: XmlNode[]
}

const decodeEntities = (value: string): string =>
  value
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(parseInt(code, 10)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, code: string) => String.fromCodePoint(parseInt(code, 16)))
    .replace(/&amp;/g, '&')

const parseXml = (xml: string): XmlNode | null => {
  const clean = xml
    .replace(/<\?[\s\S]*?\?>/g, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<!\[CDATA\[[\s\S]*?\]\]>/g, '')
    .replace(/<![^>]*>/g, '')
  const root: XmlNode = { tag: '', attrs: {}, children: [] }
  const stack: XmlNode[] = [root]
  const tagRe = /<(\/?)([A-Za-z_][\w.:-]*)((?:\s+[A-Za-z_][\w.:-]*\s*=\s*(?:"[^"]*"|'[^']*')*)*)\s*(\/?)>/g
  const attrRe = /([A-Za-z_][\w.:-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g
  let match: RegExpExecArray | null
  // eslint-disable-next-line no-cond-assign
  while ((match = tagRe.exec(clean))) {
    const [, closing, tag, attrText, selfClosing] = match
    if (closing) {
      if (stack.length > 1 && stack[stack.length - 1].tag === tag) stack.pop()
      continue
    }
    const attrs: Record<string, string> = {}
    let attrMatch: RegExpExecArray | null
    // eslint-disable-next-line no-cond-assign
    while ((attrMatch = attrRe.exec(attrText))) {
      attrs[attrMatch[1]] = decodeEntities(attrMatch[2] ?? attrMatch[3] ?? '')
    }
    const node: XmlNode = { tag, attrs, children: [] }
    stack[stack.length - 1].children.push(node)
    if (!selfClosing) stack.push(node)
  }
  return root.children[0] || null
}

const findChild = (node: XmlNode, tag: string): XmlNode | undefined =>
  node.children.find(child => child.tag === tag)

const findDescendant = (node: XmlNode, tag: string): XmlNode | undefined => {
  for (const child of node.children) {
    if (child.tag === tag) return child
    const found = findDescendant(child, tag)
    if (found) return found
  }
  return undefined
}

// ---------------------------------------------------------------------------
// .rels + đường dẫn trong zip (cùng mẫu pptxSvg.ts)
// ---------------------------------------------------------------------------

const REL_SLIDE = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide'

interface RelEntry {
  type: string
  target: string
}

const parseRels = (xml: string): Map<string, RelEntry> => {
  const map = new Map<string, RelEntry>()
  const relRe = /<Relationship\s+[^>]*>/g
  let match: RegExpExecArray | null
  // eslint-disable-next-line no-cond-assign
  while ((match = relRe.exec(xml))) {
    const id = /Id="([^"]*)"/.exec(match[0])?.[1]
    const type = /Type="([^"]*)"/.exec(match[0])?.[1]
    const target = /Target="([^"]*)"/.exec(match[0])?.[1]
    if (id && type && target) map.set(id, { type, target })
  }
  return map
}

const resolveTarget = (partPath: string, target: string): string => {
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(target) || target.startsWith('/')) {
    return target.replace(/^\//, '')
  }
  const base = partPath.split('/').slice(0, -1)
  for (const seg of target.split('/')) {
    if (seg === '..') base.pop()
    else if (seg !== '.' && seg !== '') base.push(seg)
  }
  return base.join('/')
}

const relsPathFor = (partPath: string): string => {
  const parts = partPath.split('/')
  const file = parts.pop() as string
  return [...parts, '_rels', `${file}.rels`].join('/')
}

// ---------------------------------------------------------------------------
// Duyệt spTree tính tỉ lệ group tích lũy
// ---------------------------------------------------------------------------

interface Transform {
  scaleX: number
  scaleY: number
  offsetX: number
  offsetY: number
}

const emuToPt = (value: string | undefined): number => {
  const num = parseInt(value || '0', 10)
  return Number.isFinite(num) ? num / EMU_PER_PT : 0
}

interface Xfrm {
  offX: number
  offY: number
  extCx: number
  extCy: number
  chOffX: number
  chOffY: number
  chExtCx: number
  chExtCy: number
}

const readXfrm = (node: XmlNode): Xfrm | null => {
  const xfrm = findDescendant(node, 'a:xfrm')
  if (!xfrm) return null
  const off = findChild(xfrm, 'a:off')
  const ext = findChild(xfrm, 'a:ext')
  const chOff = findChild(xfrm, 'a:chOff')
  const chExt = findChild(xfrm, 'a:chExt')
  return {
    offX: emuToPt(off?.attrs.x),
    offY: emuToPt(off?.attrs.y),
    extCx: emuToPt(ext?.attrs.cx),
    extCy: emuToPt(ext?.attrs.cy),
    chOffX: emuToPt(chOff?.attrs.x),
    chOffY: emuToPt(chOff?.attrs.y),
    chExtCx: emuToPt(chExt?.attrs.cx),
    chExtCy: emuToPt(chExt?.attrs.cy),
  }
}

const SHAPE_TAGS = new Set(['p:sp', 'p:pic', 'p:cxnSp', 'p:graphicFrame'])

const walkSpTree = (node: XmlNode, transform: Transform, out: GroupScaleRecord[]): void => {
  for (const child of node.children) {
    if (child.tag === 'p:grpSp') {
      const xfrm = readXfrm(child)
      if (!xfrm) {
        walkSpTree(child, transform, out)
        continue
      }
      const gx = xfrm.chExtCx > 0 ? xfrm.extCx / xfrm.chExtCx : 1
      const gy = xfrm.chExtCy > 0 ? xfrm.extCy / xfrm.chExtCy : 1
      walkSpTree(child, {
        scaleX: transform.scaleX * gx,
        scaleY: transform.scaleY * gy,
        offsetX: transform.offsetX + (xfrm.offX - xfrm.chOffX * gx) * transform.scaleX,
        offsetY: transform.offsetY + (xfrm.offY - xfrm.chOffY * gy) * transform.scaleY,
      }, out)
    }
    else if (SHAPE_TAGS.has(child.tag)) {
      if (Math.abs(transform.scaleY - 1) <= SCALE_EPSILON) continue
      const xfrm = readXfrm(child)
      if (!xfrm) continue
      const name = findDescendant(child, 'p:cNvPr')?.attrs.name || ''
      out.push({
        name,
        left: transform.offsetX + xfrm.offX * transform.scaleX,
        top: transform.offsetY + xfrm.offY * transform.scaleY,
        width: xfrm.extCx * transform.scaleX,
        height: xfrm.extCy * transform.scaleY,
        scale: transform.scaleY,
      })
    }
  }
}

/**
 * Quét file PPTX, trả tỉ lệ co group cho từng shape có co trên từng slide.
 * Key là chỉ số slide (0-based, khớp thứ tự json.slides của pptxtojson).
 * Lỗi đọc zip/XML ở slide nào thì bỏ slide đó, không làm vỡ luồng nhập.
 */
export const extractGroupTextScales = async (
  arrayBuffer: ArrayBuffer,
  slideCount: number,
): Promise<Map<number, GroupScaleRecord[]>> => {
  const bySlide = new Map<number, GroupScaleRecord[]>()
  if (!slideCount) return bySlide

  const zip = await JSZip.loadAsync(arrayBuffer)

  // Thứ tự slide thật theo presentation.xml (khớp json.slides); fallback:
  // slideN.xml xếp theo số. Cùng cách pptxSvg.ts.
  let slidePaths: string[] = []
  const presFile = zip.file('ppt/presentation.xml')
  const presRelsFile = zip.file(relsPathFor('ppt/presentation.xml'))
  const presRels = presRelsFile ? parseRels(await presRelsFile.async('text')) : new Map<string, RelEntry>()
  if (presFile) {
    const presRoot = parseXml(await presFile.async('text'))
    const sldIdLst = presRoot ? findDescendant(presRoot, 'p:sldIdLst') : undefined
    if (sldIdLst) {
      for (const sldId of sldIdLst.children) {
        const rid = sldId.attrs['r:id']
        const rel = rid ? presRels.get(rid) : undefined
        if (rel && rel.type === REL_SLIDE) {
          slidePaths.push(resolveTarget('ppt/presentation.xml', rel.target))
        }
      }
    }
  }
  if (!slidePaths.length) {
    slidePaths = Object.keys(zip.files)
      .filter(path => /^ppt\/slides\/slide\d+\.xml$/.test(path))
      .sort((a, b) => parseInt(a.match(/(\d+)\.xml$/)?.[1] || '0', 10) - parseInt(b.match(/(\d+)\.xml$/)?.[1] || '0', 10))
  }
  slidePaths = slidePaths.slice(0, slideCount)

  for (let i = 0; i < slidePaths.length; i++) {
    const file = zip.file(slidePaths[i])
    if (!file) continue
    try {
      const root = parseXml(await file.async('text'))
      const spTree = root ? findDescendant(root, 'p:spTree') : undefined
      if (!spTree) continue
      const records: GroupScaleRecord[] = []
      walkSpTree(spTree, { scaleX: 1, scaleY: 1, offsetX: 0, offsetY: 0 }, records)
      if (records.length) bySlide.set(i, records)
    }
    catch {
      // Slide lỗi XML: bỏ qua, phần tử slide đó giữ tỉ lệ 1 như cũ.
    }
  }
  return bySlide
}

/**
 * Đối chiếu một phần tử pptxtojson (hình học pt tuyệt đối, đã cộng offset
 * group cha như useImport làm) với các bản ghi tỉ lệ của slide. Khớp theo
 * tên + vị trí/bề rộng (chiều cao chỉ tính mềm vì useImport có thể ước
 * lượng lại khi file thiếu h). Khớp rồi thì đánh dấu used để shape giống
 * hệt kế tiếp khớp bản ghi kế tiếp. Không khớp -> 1.
 */
export const matchGroupScale = (
  records: GroupScaleRecord[] | undefined,
  name: string,
  left: number,
  top: number,
  width: number,
  height: number,
): number => {
  if (!records?.length || !name) return 1
  let best: GroupScaleRecord | null = null
  let bestScore = Infinity
  for (const rec of records) {
    if (rec.used || rec.name !== name) continue
    const dl = Math.abs(rec.left - left)
    const dt = Math.abs(rec.top - top)
    const dw = Math.abs(rec.width - width)
    if (dl > GEO_TOLERANCE_PT || dt > GEO_TOLERANCE_PT || dw > GEO_TOLERANCE_PT) continue
    const dh = Math.abs(rec.height - height)
    const score = dl + dt + dw + Math.min(dh, GEO_TOLERANCE_PT)
    if (score < bestScore) {
      bestScore = score
      best = rec
    }
  }
  if (!best) return 1
  best.used = true
  return best.scale
}
