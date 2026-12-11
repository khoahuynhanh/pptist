// Khôi phục ảnh SVG-only mà pptxtojson bỏ qua khi nhập PPTX.
//
// Nguyên nhân: một số file (vd: PowerPoint Nhật) nhúng logo SVG trên slide
// master chỉ bằng `<asvg:svgBlip r:embed="..."/>` trong extLst của `<a:blip>`
// mà KHÔNG có `r:embed` raster trên chính `<a:blip>`. pptxtojson chỉ đọc
// `a:blip/@r:embed` nên gặp `<p:pic>` dạng này thì bỏ luôn, không trả phần
// tử nào — logo biến mất khỏi mọi slide dùng master/layout đó.
//
// Cách làm: sau khi `parse()` trả kết quả, quét trực tiếp file PPTX (JSZip)
// tìm mọi `<p:pic>` SVG-only trong slideMaster / slideLayout / slide, dựng
// mapping slide -> layout -> master từ các file .rels trong zip, rồi gộp ảnh
// đã mất vào đúng slide (dạng phần tử `image` tương thích pptxtojson để
// `parseElements` trong useImport.ts xử lý như ảnh thường).
//
// Ảnh đưa vào app được rasterize SVG -> PNG data URL ngay lúc nhập (Image +
// canvas trong trình duyệt) để hiển thị trong editor và xuất lại PPTX qua
// pptxgenjs đều chắc chắn; nếu rasterize thất bại (SVG tham chiếu ngoài,
// môi trường không có DOM...) thì giữ nguyên SVG data URL — editor vẫn hiển
// thị được qua <img> và pptxgenjs cũng biết ghi svgBlip.
//
// Chỉ thêm pic parser đã bỏ: pic nào có cả `r:embed` raster + svgBlip thì
// parser đã trả rồi, đối chiếu theo vị trí + kích thước để không thêm trùng.
// Pic nằm trong group shape (`p:grpSp`) chưa hỗ trợ (tọa độ tương đối theo
// group) — ghi vào `warnings` thay vì đoán vị trí sai.

// Import trực tiếp file JS của jszip (KHÔNG qua entry `jszip`): file
// `index.d.ts` của gói có `/// <reference types="node" />` nên import tĩnh
// từ entry sẽ kéo @types/node vào chương trình TS, khiến setTimeout /
// setInterval toàn cục resolve về chữ ký Node (trả `Timeout`) thay vì DOM
// (trả `number`) và làm vỡ type-check ở các file dùng timer. Import file JS
// trực tiếp thì Vite vẫn bundle đúng code JSZip, còn TS không đọc .d.ts đó.
// @ts-ignore — jszip/dist/jszip.min.js không có type declaration riêng.
import JSZip from 'jszip/dist/jszip.min.js'
import type { Element, Image as PptxImage } from 'pptxtojson'
import { compressImageDataUrl } from '@/utils/imageCompress'

export interface SvgRecoveryWarning {
  slideIndex: number
  sourcePath: string
  name: string
  reason: string
}

export interface RecoveredSvgImages {
  /** key: chỉ số slide (0-based, theo thứ tự json.slides). `layout` là pic từ
   * master/layout — gộp chung với layoutElements để logic layout trống vẫn
   * đúng; `own` là pic trên chính slide đó. */
  bySlide: Map<number, { layout: Element[]; own: Element[] }>
  warnings: SvgRecoveryWarning[]
  stats: {
    svgOnlyPics: number
    recovered: number
    skippedRasterFallback: number
    skippedDuplicate: number
  }
}

interface SvgCandidate {
  name: string
  mediaPath: string
  svgDataUrl: string
  left: number
  top: number
  width: number
  height: number
  rotate: number
  isFlipH: boolean
  isFlipV: boolean
  /** thứ tự trong spTree của part chứa nó (để gán order ổn định) */
  partIndex: number
}

const EMU_PER_PT = 12700
const GEO_TOLERANCE_PT = 1
// Pic từ master/layout nằm dưới mọi phần tử thường: parser trả layout image
// với order âm nhỏ (vd: -3) nên dùng -1000 để logo luôn nằm sau cùng.
const LAYOUT_ORDER_BASE = -1000

// ---------------------------------------------------------------------------
// XML tối giản (không phụ thuộc DOMParser để chạy được cả trong node harness):
// chỉ cần tên tag, attribute và cây con; nội dung text bỏ qua.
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
  // Bỏ declaration, comment, CDATA, DOCTYPE — chỉ giữ lại các element.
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

const collectDescendants = (node: XmlNode, tag: string, out: XmlNode[] = []): XmlNode[] => {
  for (const child of node.children) {
    if (child.tag === tag) out.push(child)
    collectDescendants(child, tag, out)
  }
  return out
}

// ---------------------------------------------------------------------------
// .rels + đường dẫn trong zip
// ---------------------------------------------------------------------------

const REL_SLIDE_LAYOUT = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout'
const REL_SLIDE_MASTER = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster'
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

/** Ghép Target tương đối (có `../`) với thư mục chứa part đang xét. */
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
// Rasterize SVG -> PNG (chỉ chạy trong trình duyệt; ngoài trình duyệt trả
// nguyên SVG data URL để luồng nhập không vỡ).
// ---------------------------------------------------------------------------

const injectSvgSize = (svgText: string, widthPx: number, heightPx: number): string => {
  // SVG không có width/height (chỉ có viewBox) khi load qua <img> sẽ lấy cỡ
  // mặc định 300x150 — gán đúng cỡ đích trước khi rasterize.
  const rootMatch = /<svg\b([^>]*)>/.exec(svgText)
  if (!rootMatch) return svgText
  const rootAttrs = rootMatch[1]
  if (/width\s*=/.test(rootAttrs) && /height\s*=/.test(rootAttrs)) return svgText
  const viewBoxMatch = /viewBox\s*=\s*"([\d.\s-]+)"/.exec(rootAttrs)
  if (!viewBoxMatch && !/width\s*=/.test(rootAttrs)) return svgText
  return svgText.replace(/<svg\b([^>]*)>/, (_, attrs: string) => {
    let next = attrs as string
    if (!/width\s*=/.test(next)) next += ` width="${widthPx}"`
    if (!/height\s*=/.test(next)) next += ` height="${heightPx}"`
    return `<svg${next}>`
  })
}

export const rasterizeSvgDataUrl = async (
  svgDataUrl: string,
  widthPt: number,
  heightPt: number,
): Promise<string> => {
  if (typeof Image === 'undefined' || typeof document === 'undefined') return svgDataUrl
  try {
    const base64 = svgDataUrl.split(',')[1] || ''
    const svgBytes = Uint8Array.from(atob(base64), ch => ch.charCodeAt(0))
    const svgText = new TextDecoder('utf-8').decode(svgBytes)
    const scale = 2
    const maxDim = 2048
    let widthPx = Math.max(1, Math.round(widthPt * scale))
    let heightPx = Math.max(1, Math.round(heightPt * scale))
    const largest = Math.max(widthPx, heightPx)
    if (largest > maxDim) {
      widthPx = Math.round((widthPx * maxDim) / largest)
      heightPx = Math.round((heightPx * maxDim) / largest)
    }
    const sizedSvg = injectSvgSize(svgText, widthPx, heightPx)
    const blob = new Blob([sizedSvg], { type: 'image/svg+xml;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    try {
      const png = await new Promise<string>((resolve, reject) => {
        const img = new Image()
        const timer = window.setTimeout(() => reject(new Error('SVG rasterize timeout')), 10000)
        img.onload = () => {
          window.clearTimeout(timer)
          try {
            const canvas = document.createElement('canvas')
            canvas.width = widthPx
            canvas.height = heightPx
            const ctx = canvas.getContext('2d')
            if (!ctx) return reject(new Error('no 2d context'))
            ctx.drawImage(img, 0, 0, widthPx, heightPx)
            resolve(canvas.toDataURL('image/png'))
          }
          catch (err) { reject(err) }
        }
        img.onerror = () => {
          window.clearTimeout(timer)
          reject(new Error('SVG image load failed'))
        }
        img.src = url
      })
      // Rasterize xong cho qua nén kiểu Facebook (cùng util đường nhập PPTX):
      // logo nhỏ rơi vào đường nhanh "nhỏ sẵn → giữ nguyên", SVG render lớn
      // có alpha thì giữ PNG chỉ thu kích thước. Lỗi nén thì giữ PNG vừa
      // rasterize, không vỡ luồng khôi phục.
      if (!png.startsWith('data:image/png')) return svgDataUrl
      try {
        return (await compressImageDataUrl(png)).dataUrl
      }
      catch {
        return png
      }
    }
    finally {
      URL.revokeObjectURL(url)
    }
  }
  catch {
    return svgDataUrl
  }
}

// ---------------------------------------------------------------------------
// Quét <p:pic> SVG-only trong một part (master / layout / slide)
// ---------------------------------------------------------------------------

interface PicScan {
  candidates: SvgCandidate[]
  groupedNames: string[]
}

const scanPartForSvgPics = async (
  zip: JSZip,
  partPath: string,
  rels: Map<string, RelEntry>,
  warnings: SvgRecoveryWarning[],
  slideIndexForWarning: number,
  stats: RecoveredSvgImages['stats'],
): Promise<PicScan> => {
  const candidates: SvgCandidate[] = []
  const groupedNames: string[] = []
  const file = zip.file(partPath)
  if (!file) return { candidates, groupedNames }
  const xml = await file.async('text')
  const root = parseXml(xml)
  if (!root) return { candidates, groupedNames }
  const spTree = findDescendant(root, 'p:spTree')
  if (!spTree) return { candidates, groupedNames }

  // Pic nằm trong group shape: tọa độ tương đối theo group, chưa hỗ trợ —
  // chỉ ghi warning, không đoán vị trí sai.
  for (const group of spTree.children.filter(child => child.tag === 'p:grpSp')) {
    for (const pic of collectDescendants(group, 'p:pic')) {
      const name = findDescendant(pic, 'p:cNvPr')?.attrs.name || ''
      groupedNames.push(name)
      warnings.push({
        slideIndex: slideIndexForWarning,
        sourcePath: partPath,
        name,
        reason: 'SVG nằm trong group shape (p:grpSp), chưa hỗ trợ khôi phục',
      })
    }
  }

  const pics = spTree.children.filter(child => child.tag === 'p:pic')
  for (let partIndex = 0; partIndex < pics.length; partIndex++) {
    const pic = pics[partIndex]
    const cNvPr = findDescendant(pic, 'p:cNvPr')
    const name = cNvPr?.attrs.name || ''
    const blipFill = findChild(pic, 'p:blipFill')
    const blip = blipFill ? findChild(blipFill, 'a:blip') : undefined
    if (!blip) continue
    // Có r:embed raster -> parser đã trả ảnh rồi, bỏ qua.
    if (blip.attrs['r:embed']) {
      stats.skippedRasterFallback++
      continue
    }
    const svgBlip = findDescendant(blip, 'asvg:svgBlip')
    const svgRid = svgBlip?.attrs['r:embed']
    if (!svgBlip || !svgRid) continue
    const rel = rels.get(svgRid)
    if (!rel) {
      warnings.push({ slideIndex: slideIndexForWarning, sourcePath: partPath, name, reason: `không tìm thấy rel ${svgRid} trong ${relsPathFor(partPath)}` })
      continue
    }
    const mediaPath = resolveTarget(partPath, rel.target)
    const mediaFile = zip.file(mediaPath)
    if (!mediaFile) {
      warnings.push({ slideIndex: slideIndexForWarning, sourcePath: partPath, name, reason: `không thấy media ${mediaPath} trong file zip` })
      continue
    }
    if (!/\.svg$/i.test(mediaPath)) {
      warnings.push({ slideIndex: slideIndexForWarning, sourcePath: partPath, name, reason: `svgBlip trỏ tới file không phải SVG: ${mediaPath}` })
      continue
    }
    const svgBase64 = await mediaFile.async('base64')
    const xfrm = findDescendant(pic, 'a:xfrm')
    const off = xfrm ? findChild(xfrm, 'a:off') : undefined
    const ext = xfrm ? findChild(xfrm, 'a:ext') : undefined
    const left = off ? parseInt(off.attrs.x || '0', 10) / EMU_PER_PT : 0
    const top = off ? parseInt(off.attrs.y || '0', 10) / EMU_PER_PT : 0
    const width = ext ? parseInt(ext.attrs.cx || '0', 10) / EMU_PER_PT : 0
    const height = ext ? parseInt(ext.attrs.cy || '0', 10) / EMU_PER_PT : 0
    if (!(width > 0 && height > 0)) {
      warnings.push({ slideIndex: slideIndexForWarning, sourcePath: partPath, name, reason: 'không đọc được kích thước a:ext' })
      continue
    }
    stats.svgOnlyPics++
    candidates.push({
      name,
      mediaPath,
      svgDataUrl: `data:image/svg+xml;base64,${svgBase64}`,
      left,
      top,
      width,
      height,
      rotate: xfrm?.attrs.rot ? parseInt(xfrm.attrs.rot, 10) / 60000 : 0,
      isFlipH: xfrm?.attrs.flipH === '1',
      isFlipV: xfrm?.attrs.flipV === '1',
      partIndex,
    })
  }
  return { candidates, groupedNames }
}

// ---------------------------------------------------------------------------
// API chính
// ---------------------------------------------------------------------------

export const recoverSvgOnlyImages = async (
  arrayBuffer: ArrayBuffer,
  parsedSlides: readonly { elements: Element[]; layoutElements?: Element[] | null }[],
): Promise<RecoveredSvgImages> => {
  const bySlide = new Map<number, { layout: Element[]; own: Element[] }>()
  const warnings: SvgRecoveryWarning[] = []
  const stats: RecoveredSvgImages['stats'] = {
    svgOnlyPics: 0,
    recovered: 0,
    skippedRasterFallback: 0,
    skippedDuplicate: 0,
  }
  if (!parsedSlides.length) return { bySlide, warnings, stats }

  const zip = await JSZip.loadAsync(arrayBuffer)
  const readRels = async (partPath: string): Promise<Map<string, RelEntry>> => {
    const relsFile = zip.file(relsPathFor(partPath))
    if (!relsFile) return new Map()
    return parseRels(await relsFile.async('text'))
  }

  // Thứ tự slide thật theo presentation.xml (khớp thứ tự json.slides của
  // pptxtojson); fallback: slideN.xml xếp theo số.
  let slidePaths: string[] = []
  const presFile = zip.file('ppt/presentation.xml')
  const presRels = await readRels('ppt/presentation.xml')
  if (presFile) {
    const presRoot = parseXml(await presFile.async('text'))
    const sldIdLst = presRoot ? findDescendant(presRoot, 'p:sldIdLst') : undefined
    if (sldIdLst) {
      for (const sldId of sldIdLst.children) {
        const rid = sldId.attrs['r:id']
        const target = rid ? presRels.get(rid)?.target : undefined
        if (target && presRels.get(rid)?.type === REL_SLIDE) {
          slidePaths.push(resolveTarget('ppt/presentation.xml', target))
        }
      }
    }
  }
  if (!slidePaths.length) {
    slidePaths = Object.keys(zip.files)
      .filter(path => /^ppt\/slides\/slide\d+\.xml$/.test(path))
      .sort((a, b) => parseInt(a.match(/(\d+)\.xml$/)?.[1] || '0', 10) - parseInt(b.match(/(\d+)\.xml$/)?.[1] || '0', 10))
  }
  // Chỉ xét đúng số slide parser đã trả (tránh lệch nếu file có slide thừa).
  slidePaths = slidePaths.slice(0, parsedSlides.length)

  // slide -> layout -> master
  const layoutOfSlide = new Map<number, string>()
  const masterOfLayout = new Map<string, string>()
  const relsCache = new Map<string, Map<string, RelEntry>>()
  const getRels = async (partPath: string): Promise<Map<string, RelEntry>> => {
    if (!relsCache.has(partPath)) relsCache.set(partPath, await readRels(partPath))
    return relsCache.get(partPath) as Map<string, RelEntry>
  }
  for (let i = 0; i < slidePaths.length; i++) {
    const slideRels = await getRels(slidePaths[i])
    for (const rel of slideRels.values()) {
      if (rel.type === REL_SLIDE_LAYOUT) {
        const layoutPath = resolveTarget(slidePaths[i], rel.target)
        layoutOfSlide.set(i, layoutPath)
        if (!masterOfLayout.has(layoutPath)) {
          const layoutRels = await getRels(layoutPath)
          for (const layoutRel of layoutRels.values()) {
            if (layoutRel.type === REL_SLIDE_MASTER) {
              masterOfLayout.set(layoutPath, resolveTarget(layoutPath, layoutRel.target))
            }
          }
        }
      }
    }
  }

  // Quét pic SVG-only ở từng part (mỗi part quét một lần).
  const picsByPart = new Map<string, SvgCandidate[]>()
  const scanPart = async (partPath: string | undefined, slideIndexForWarning = -1): Promise<SvgCandidate[]> => {
    if (!partPath) return []
    if (!picsByPart.has(partPath)) {
      const rels = await getRels(partPath)
      const { candidates } = await scanPartForSvgPics(zip, partPath, rels, warnings, slideIndexForWarning, stats)
      picsByPart.set(partPath, candidates)
    }
    return picsByPart.get(partPath) as SvgCandidate[]
  }
  const masterPaths = new Set([...masterOfLayout.values()])
  for (const masterPath of masterPaths) await scanPart(masterPath)
  for (const layoutPath of layoutOfSlide.values()) await scanPart(layoutPath)
  for (let i = 0; i < slidePaths.length; i++) await scanPart(slidePaths[i], i)

  // Rasterize một lần cho mỗi media (dùng chung cho mọi slide).
  const rasterCache = new Map<string, string>()
  const rasterizedUrl = async (candidate: SvgCandidate): Promise<string> => {
    if (!rasterCache.has(candidate.mediaPath)) {
      rasterCache.set(candidate.mediaPath, await rasterizeSvgDataUrl(candidate.svgDataUrl, candidate.width, candidate.height))
    }
    return rasterCache.get(candidate.mediaPath) as string
  }

  const isDuplicate = (slide: { elements: Element[]; layoutElements?: Element[] | null }, candidate: SvgCandidate, alreadyAdded: Element[]): boolean => {
    const existing: Element[] = [...(slide.elements || []), ...(slide.layoutElements || []), ...alreadyAdded]
    return existing.some(el => {
      if (el.type !== 'image') return false
      return (
        Math.abs(el.left - candidate.left) < GEO_TOLERANCE_PT &&
        Math.abs(el.top - candidate.top) < GEO_TOLERANCE_PT &&
        Math.abs(el.width - candidate.width) < GEO_TOLERANCE_PT &&
        Math.abs(el.height - candidate.height) < GEO_TOLERANCE_PT
      )
    })
  }

  const toImageElement = async (candidate: SvgCandidate, order: number): Promise<PptxImage> => ({
    type: 'image',
    id: `svg-${candidate.name || candidate.mediaPath.split('/').pop() || 'pic'}-${candidate.partIndex}`,
    left: candidate.left,
    top: candidate.top,
    width: candidate.width,
    height: candidate.height,
    ref: candidate.mediaPath,
    base64: await rasterizedUrl(candidate),
    blob: '',
    rotate: candidate.rotate,
    isFlipH: candidate.isFlipH,
    isFlipV: candidate.isFlipV,
    order,
    geom: 'rect',
    borderColor: '',
    borderWidth: 0,
    borderType: 'solid',
    borderStrokeDasharray: '',
  })

  for (let i = 0; i < slidePaths.length; i++) {
    const slide = parsedSlides[i]
    const added: Element[] = []
    const layout: Element[] = []
    const own: Element[] = []
    const layoutPath = layoutOfSlide.get(i)
    const masterPath = layoutPath ? masterOfLayout.get(layoutPath) : undefined
    // Master trước, layout sau, slide cuối — trùng hình học thì cái sau bị
    // loại, tránh nhân đôi khi master và layout vẽ cùng một logo.
    const masterPics = masterPath ? await scanPart(masterPath) : []
    const layoutPics = layoutPath ? await scanPart(layoutPath) : []
    const slidePics = await scanPart(slidePaths[i])
    for (const candidate of masterPics) {
      if (isDuplicate(slide, candidate, added)) { stats.skippedDuplicate++; continue }
      const el = await toImageElement(candidate, LAYOUT_ORDER_BASE + candidate.partIndex)
      layout.push(el)
      added.push(el)
      stats.recovered++
    }
    for (const candidate of layoutPics) {
      if (isDuplicate(slide, candidate, added)) { stats.skippedDuplicate++; continue }
      const el = await toImageElement(candidate, LAYOUT_ORDER_BASE + candidate.partIndex)
      layout.push(el)
      added.push(el)
      stats.recovered++
    }
    const maxOrder = [...(slide.elements || []), ...(slide.layoutElements || [])]
      .reduce((max, el) => Math.max(max, el.order || 0), 0)
    let ownOrder = maxOrder + 1
    for (const candidate of slidePics) {
      if (isDuplicate(slide, candidate, added)) { stats.skippedDuplicate++; continue }
      const el = await toImageElement(candidate, ownOrder++)
      own.push(el)
      added.push(el)
      stats.recovered++
    }
    if (layout.length || own.length) bySlide.set(i, { layout, own })
  }

  return { bySlide, warnings, stats }
}
