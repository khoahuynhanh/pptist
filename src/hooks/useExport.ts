import { createVNode, render, computed, ref } from 'vue'
import { storeToRefs } from 'pinia'
import { saveAs } from 'file-saver'
import pptxgen from 'pptxgenjs'
import tinycolor from 'tinycolor2'
import { toPng, toJpeg } from 'html-to-image'
import { useSlidesStore } from '@/store'
import { CLIPPATHS, ClipPathTypes } from '@/configs/imageClip'
import type { PPTElementOutline, PPTElementShadow, PPTElementLink, PPTImageElement, Slide, Gradient, ImageElementFilters, ImageElementFilterKeys } from '@/types/slides'
import { getElementRange, getLineElementPath, getTableSubThemeColor } from '@/utils/element'
import { resolveLayoutElements } from '@/utils/master'
import { type AST, toAST } from '@/utils/htmlParser'
import { type SvgPoints, toPoints, normalizePathToEditCommands } from '@/utils/svgPathParser'
import {
  buildCustGeomXml,
  buildPatternPicGeom,
  buildPicLineXml,
  computeImageCropOptions,
  editCommandsToInches,
  inchToEmu,
  postProcessPPTX,
  type PicGeomPatch,
} from '@/utils/exportPicGeometry'
import { buildSpecificFileContent } from '@/utils/specificFile'
import { getPatternImageSize, getShapePatternVisibleCrop } from '@/utils/shapePatternCrop'
import { cleanFontFace } from '@/utils/font'
import { svg2Base64 } from '@/utils/svg2Base64'
import message from '@/utils/message'
import { parseTableText, serializeTableText } from '@/utils/prosemirror/table'
import { listStyleTypeToCharCode, orderedListStyleTypeToNumberStyle } from '@/utils/listBullet'

import BaseLatexElement from '@/views/components/element/LatexElement/BaseLatexElement.vue'
import BaseShapeElement from '@/views/components/element/ShapeElement/BaseShapeElement.vue'

interface ExportImageConfig {
  quality: number
  width: number
  fontEmbedCSS?: string
}

export default () => {
  const slidesStore = useSlidesStore()
  const { slides, theme, viewportRatio, title, viewportSize } = storeToRefs(slidesStore)

  const defaultFontSize = 16

  const ratioPx2Inch = computed(() => {
    return 96 * (viewportSize.value / 960)
  })
  const ratioPx2Pt = computed(() => {
    return 96 / 72 * (viewportSize.value / 960)
  })

  const exporting = ref(false)

  // Tiến trình xuất PPTX (I33-3): cập nhật sau mỗi slide để dialog hiện 'Đang xuất... x/y slide'.
  const exportProgress = ref({ done: 0, total: 0 })

  // Chuẩn hoá tên file xuất: trim, bỏ đuôi .pptx nếu user gõ kèm, rỗng thì rơi về tiêu đề bài (I34-4).
  const normalizeFileName = (fileName?: string) => {
    const raw = (fileName || '').trim().replace(/\.pptx$/i, '')
    return raw ? `${raw}.pptx` : `${title.value}.pptx`
  }

  const setPPTXLayout = (pptx: pptxgen) => {
    if (viewportRatio.value === 0.625) pptx.layout = 'LAYOUT_16x10'
    else if (viewportRatio.value === 0.75) pptx.layout = 'LAYOUT_4x3'
    else {
      const layoutName = 'PPTIST_CUSTOM_LAYOUT'
      pptx.defineLayout({
        name: layoutName,
        width: viewportSize.value / ratioPx2Inch.value,
        height: viewportSize.value * viewportRatio.value / ratioPx2Inch.value,
      })
      pptx.layout = layoutName
    }
  }

  // Ghi file PPTX ra máy: tạo bằng PptxGenJS rồi hậu xử lý (zoom mở file về
  // 100% + chèn custGeom cho ảnh clip/pattern đã gộp). Hậu xử lý không bao giờ
  // làm hỏng lần xuất (lỗi thì trả file gốc) — xem utils/exportPicGeometry.ts.
  const writePPTXFile = async (pptx: pptxgen, fileName: string, picGeomPatches: PicGeomPatch[] = []): Promise<void> => {
    const arrayBuffer = await pptx.write({ outputType: 'arraybuffer' }) as ArrayBuffer
    const blob = await postProcessPPTX(arrayBuffer, picGeomPatches)
    saveAs(blob, fileName)
  }

  // Path clip (đa giác / bo góc) của ảnh, theo khung element — dùng để ảnh tự
  // mang custGeom khi xuất (giống path của shape viền overlay bên dưới).
  const getImageClipPathD = (el: PPTImageElement): string | null => {
    const clipShape = CLIPPATHS[el.clip?.shape || ClipPathTypes.RECT] || CLIPPATHS.rect
    if (clipShape.type === ClipPathTypes.POLYGON && clipShape.createPath) {
      return clipShape.createPath(el.width, el.height)
    }
    if (clipShape.type === ClipPathTypes.RECT) {
      const radius = Math.max(0, el.radius || parseFloat(clipShape.radius || '0'))
      if (radius) {
        // SVG 的 rx/ry 分别受宽高的一半约束，保留非正方形图片的圆角边界。
        const rx = Math.min(radius, el.width / 2)
        const ry = Math.min(radius, el.height / 2)
        const { width: w, height: h } = el
        return `M ${rx} 0 L ${w - rx} 0 A ${rx} ${ry} 0 0 1 ${w} ${ry}
          L ${w} ${h - ry} A ${rx} ${ry} 0 0 1 ${w - rx} ${h}
          L ${rx} ${h} A ${rx} ${ry} 0 0 1 0 ${h - ry}
          L 0 ${ry} A ${rx} ${ry} 0 0 1 ${rx} 0 Z`
      }
    }
    return null
  }

  // 导出图片
  const exportImage = (domRef: HTMLElement, format: string, quality: number, ignoreWebfont = true) => {
    exporting.value = true
    const toImage = format === 'png' ? toPng : toJpeg

    const foreignObjectSpans = domRef.querySelectorAll('foreignObject [xmlns]')
    foreignObjectSpans.forEach(spanRef => spanRef.removeAttribute('xmlns'))

    setTimeout(() => {
      const config: ExportImageConfig = {
        quality,
        width: 1600,
      }

      if (ignoreWebfont) config.fontEmbedCSS = ''

      toImage(domRef, config).then(dataUrl => {
        exporting.value = false
        saveAs(dataUrl, `${title.value}.${format}`)
      }).catch(() => {
        exporting.value = false
        message.error('Xuất ảnh thất bại')
      })
    }, 200)
  }

  // 导出图片版PPTX
  const exportImagePPTX = (domRefs: NodeListOf<Element>, fileName?: string): Promise<boolean> => {
    exporting.value = true
    const outFileName = normalizeFileName(fileName)
    let resolveDone: (ok: boolean) => void = () => {}
    const done = new Promise<boolean>(resolve => { resolveDone = resolve })
    
    setTimeout(() => {
      const pptx = new pptxgen()
      setPPTXLayout(pptx)

      const config: ExportImageConfig = {
        quality: 1,
        width: 1600,
      }

      const promiseArr = []
      for (const domRef of domRefs) {
        const foreignObjectSpans = domRef.querySelectorAll('foreignObject [xmlns]')
        foreignObjectSpans.forEach(spanRef => spanRef.removeAttribute('xmlns'))

        const promiseFunc = () => toJpeg((domRef as HTMLElement), config)
        promiseArr.push(promiseFunc)
      }

      Promise.all(promiseArr.map(func => func())).then(imgs => {
        for (const data of imgs) {
          const pptxSlide = pptx.addSlide()
          pptxSlide.addImage({
            data,
            x: 0,
            y: 0,
            w: viewportSize.value / ratioPx2Inch.value,
            h: viewportSize.value * viewportRatio.value / ratioPx2Inch.value,
          })
        }
        writePPTXFile(pptx, outFileName).then(() => {
          exporting.value = false
          message.success(`Đã xuất ${outFileName}`)
          resolveDone(true)
        }).catch(() => {
          exporting.value = false
          message.error('Xuất thất bại')
          resolveDone(false)
        })
      }).catch(() => {
        exporting.value = false
        message.error('Xuất thất bại')
        resolveDone(false)
      })
    }, 200)
    return done
  }
  
  // 导出pptist文件（特有 .pptist 后缀文件）
  const exportSpecificFile = (_slides: Slide[]) => {
    const blob = new Blob([buildSpecificFileContent(_slides)], { type: '' })
    saveAs(blob, `${title.value}.pptist`)
  }
  
  // 导出JSON文件
  const exportJSON = () => {
    const json = {
      title: title.value,
      width: viewportSize.value,
      height: viewportSize.value * viewportRatio.value,
      theme: theme.value,
      master: slidesStore.masterElements,
      masters: slidesStore.masters,
      defaultLayoutId: slidesStore.defaultLayoutId,
      slides: slides.value,
    }
    const blob = new Blob([JSON.stringify(json)], { type: '' })
    saveAs(blob, `${title.value}.json`)
  }

  // 格式化颜色值为 透明度 + HexString，供pptxgenjs使用
  const formatColor = (_color: string) => {
    if (!_color) {
      return {
        alpha: 0,
        color: '#000000',
      }
    }

    const c = tinycolor(_color)
    const alpha = c.getAlpha()
    const color = alpha === 0 ? '#ffffff' : c.setAlpha(1).toHexString()
    return {
      alpha,
      color,
    }
  }

  type FormatColor = ReturnType<typeof formatColor>

  // Vẽ gradient ra ảnh PNG bằng canvas (pptxgenjs không có API gradient fill)
  // — dùng làm nền slide / fill shape (I42-5).
  const renderGradientDataUrl = (gradient: Gradient, width: number, height: number, radialScale = 1, flipH = false, flipV = false): string | null => {
    try {
      const w = Math.max(1, Math.round(width))
      const h = Math.max(1, Math.round(height))
      const stops = [...(gradient.colors || [])].sort((a, b) => a.pos - b.pos)
      if (stops.length < 2) return null
      const canvas = document.createElement('canvas')
      canvas.width = w
      canvas.height = h
      const ctx = canvas.getContext('2d')
      if (!ctx) return null
      if (gradient.type === 'radial') {
        ctx.save()
        ctx.translate(w / 2, h / 2)
        ctx.scale(1, h / w)
        const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, (w / 2) * radialScale)
        for (const stop of stops) grad.addColorStop(Math.min(1, Math.max(0, stop.pos / 100)), stop.color)
        ctx.fillStyle = grad
        ctx.fillRect(-w / 2, -w / 2, w, w)
        ctx.restore()
        return canvas.toDataURL('image/png')
      }
      const rad = ((gradient.rotate || 0) * Math.PI) / 180
      const dx = Math.cos(rad) * (flipH ? -1 : 1)
      const dy = Math.sin(rad) * (flipV ? -1 : 1)
      const len = Math.abs(w * dx) + Math.abs(h * dy)
      const grad = ctx.createLinearGradient(w / 2 - (dx * len) / 2, h / 2 - (dy * len) / 2, w / 2 + (dx * len) / 2, h / 2 + (dy * len) / 2)
      for (const stop of stops) grad.addColorStop(Math.min(1, Math.max(0, stop.pos / 100)), stop.color)
      ctx.fillStyle = grad
      ctx.fillRect(0, 0, w, h)
      return canvas.toDataURL('image/png')
    } catch { return null }
  }

  // 将HTML字符串格式化为pptxgenjs所需的格式
  // 核心思路：将HTML字符串按样式分片平铺，每个片段需要继承祖先元素的样式信息，遇到块级元素需要换行
  const formatHTML = (html: string) => {
    const ast = toAST(html)
    let bulletFlag = false
    let indent = 0

    const slices: pptxgen.TextProps[] = []
    const parse = (obj: AST[], baseStyleObj: Record<string, string> = {}) => {

      for (const item of obj) {
        const isBlockTag = 'tagName' in item && ['div', 'li', 'p'].includes(item.tagName)

        if (isBlockTag && slices.length) {
          const lastSlice = slices[slices.length - 1]
          if (!lastSlice.options) lastSlice.options = {}
          lastSlice.options.breakLine = true
        }

        const styleObj = { ...baseStyleObj }
        const styleAttr = 'attributes' in item ? item.attributes.find(attr => attr.key === 'style') : null
        if (styleAttr && styleAttr.value) {
          let hasGradient = false
          const styleArr = styleAttr.value.split(';')
          for (const styleItem of styleArr) {
            const match = styleItem.match(/([^:]+):\s*(.+)/)
            if (match) {
              const [key, value] = [match[1].trim(), match[2].trim()]
              if (key && value) {
                if (key === 'background' && value.includes('linear-gradient')) {
                  hasGradient = true
                  const colorMatches = value.match(/#[0-9a-fA-F]{6}|#[0-9a-fA-F]{3}|rgba?\([^)]+\)/g)
                  if (colorMatches && colorMatches.length > 0) {
                    const colors = colorMatches.map(c => tinycolor(c))
                    const avgColor = colors.reduce((acc, c) => {
                      const rgb = c.toRgb()
                      return {
                        r: acc.r + rgb.r / colors.length,
                        g: acc.g + rgb.g / colors.length,
                        b: acc.b + rgb.b / colors.length,
                      }
                    }, { r: 0, g: 0, b: 0 })
                    styleObj['color'] = tinycolor(avgColor).toHexString()
                  }
                }
                else if (hasGradient && (key === 'background-clip' || key === '-webkit-background-clip' || (key === 'color' && value === 'transparent'))) {
                  continue
                }
                else styleObj[key] = value
              }
            }
          }
        }

        if ('tagName' in item) {
          if (item.tagName === 'em') {
            styleObj['font-style'] = 'italic'
          }
          if (item.tagName === 'strong') {
            styleObj['font-weight'] = 'bold'
          }
          if (item.tagName === 'sup') {
            styleObj['vertical-align'] = 'super'
          }
          if (item.tagName === 'sub') {
            styleObj['vertical-align'] = 'sub'
          }
          if (item.tagName === 'a') {
            const attr = item.attributes.find(attr => attr.key === 'href')
            styleObj['href'] = attr?.value || ''
          }
          if (item.tagName === 'ul') {
            styleObj['list-type'] = 'ul'
          }
          if (item.tagName === 'ol') {
            styleObj['list-type'] = 'ol'
          }
          if (item.tagName === 'li') {
            bulletFlag = true
          }
          if (item.tagName === 'p') {
            if ('attributes' in item) {
              const dataIndentAttr = item.attributes.find(attr => attr.key === 'data-indent')
              if (dataIndentAttr && dataIndentAttr.value) indent = +dataIndentAttr.value
            }
          }
        }

        if ('tagName' in item && item.tagName === 'br') {
          slices.push({ text: '', options: { breakLine: true } })
        }
        else if ('content' in item) {
          const text = item.content.replace(/&nbsp;/g, ' ').replace(/&gt;/g, '>').replace(/&lt;/g, '<').replace(/&amp;/g, '&').replace(/\n/g, '')
          const options: pptxgen.TextPropsOptions = {}

          if (styleObj['font-size']) {
            options.fontSize = parseInt(styleObj['font-size']) / ratioPx2Pt.value
          }
          if (styleObj['color']) {
            options.color = formatColor(styleObj['color']).color
          }
          if (styleObj['background-color']) {
            options.highlight = formatColor(styleObj['background-color']).color
          }
          if (styleObj['text-decoration-line']) {
            if (styleObj['text-decoration-line'].indexOf('underline') !== -1) {
              options.underline = {
                color: options.color || '#000000',
                style: 'sng',
              }
            }
            if (styleObj['text-decoration-line'].indexOf('line-through') !== -1) {
              options.strike = 'sngStrike'
            }
          }
          if (styleObj['text-decoration']) {
            if (styleObj['text-decoration'].indexOf('underline') !== -1) {
              options.underline = {
                color: options.color || '#000000',
                style: 'sng',
              }
            }
            if (styleObj['text-decoration'].indexOf('line-through') !== -1) {
              options.strike = 'sngStrike'
            }
          }
          if (styleObj['vertical-align']) {
            if (styleObj['vertical-align'] === 'super') options.superscript = true
            if (styleObj['vertical-align'] === 'sub') options.subscript = true
          }
          if (styleObj['text-align']) options.align = styleObj['text-align'] as pptxgen.HAlign
          if (styleObj['font-weight']) options.bold = styleObj['font-weight'] === 'bold'
          if (styleObj['font-style']) options.italic = styleObj['font-style'] === 'italic'
          if (styleObj['font-family']) {
            const face = cleanFontFace(styleObj['font-family'])
            if (face) options.fontFace = face
          }
          if (styleObj['href']) options.hyperlink = { url: styleObj['href'] }

          if (bulletFlag && styleObj['list-type'] === 'ol') {
            const numStyle = orderedListStyleTypeToNumberStyle[styleObj['list-style-type']] || 'arabicPeriod'
            options.bullet = { type: 'number', style: numStyle, indent: (options.fontSize || defaultFontSize) * 1.25 }
            options.paraSpaceBefore = 0.1
            bulletFlag = false
          }
          if (bulletFlag && styleObj['list-type'] === 'ul') {
            const charCode = listStyleTypeToCharCode(styleObj['list-style-type'])
            options.bullet = charCode
              ? { characterCode: charCode, indent: (options.fontSize || defaultFontSize) * 1.25 }
              : { indent: (options.fontSize || defaultFontSize) * 1.25 }
            options.paraSpaceBefore = 0.1
            bulletFlag = false
          }
          if (indent) {
            options.indentLevel = indent
            indent = 0
          }

          slices.push({ text, options })
        }
        else if ('children' in item) parse(item.children, styleObj)
      }
    }
    parse(ast)
    return slices
  }

  type Points = Array<
    | { x: number; y: number; moveTo?: boolean }
    | { x: number; y: number; curve: { type: 'arc'; hR: number; wR: number; stAng: number; swAng: number } }
    | { x: number; y: number; curve: { type: 'quadratic'; x1: number; y1: number } }
    | { x: number; y: number; curve: { type: 'cubic'; x1: number; y1: number; x2: number; y2: number } }
    | { close: true }
  >

  // 将SVG路径信息格式化为pptxgenjs所需要的格式
  const formatPoints = (points: SvgPoints, scale = { x: 1, y: 1 }): Points => {
    return points.map(point => {
      if (point.close !== undefined) {
        return { close: true }
      }
      else if (point.type === 'M') {
        return {
          x: point.x / ratioPx2Inch.value * scale.x,
          y: point.y / ratioPx2Inch.value * scale.y,
          moveTo: true,
        }
      }
      else if (point.curve) {
        if (point.curve.type === 'cubic') {
          return {
            x: point.x / ratioPx2Inch.value * scale.x,
            y: point.y / ratioPx2Inch.value * scale.y,
            curve: {
              type: 'cubic',
              x1: (point.curve.x1 as number) / ratioPx2Inch.value * scale.x,
              y1: (point.curve.y1 as number) / ratioPx2Inch.value * scale.y,
              x2: (point.curve.x2 as number) / ratioPx2Inch.value * scale.x,
              y2: (point.curve.y2 as number) / ratioPx2Inch.value * scale.y,
            },
          }
        }
        else if (point.curve.type === 'quadratic') {
          return {
            x: point.x / ratioPx2Inch.value * scale.x,
            y: point.y / ratioPx2Inch.value * scale.y,
            curve: {
              type: 'quadratic',
              x1: (point.curve.x1 as number) / ratioPx2Inch.value * scale.x,
              y1: (point.curve.y1 as number) / ratioPx2Inch.value * scale.y,
            },
          }
        }
      }
      return {
        x: point.x / ratioPx2Inch.value * scale.x,
        y: point.y / ratioPx2Inch.value * scale.y,
      }
    })
  }

  // 获取阴影配置
  const getShadowOption = (shadow: PPTElementShadow): pptxgen.ShadowProps => {
    const c = formatColor(shadow.color)
    const { h, v } = shadow

    let offset = 4
    let angle = 45

    if (h === 0 && v === 0) {
      offset = 4
      angle = 45
    }
    else if (h === 0) {
      if (v > 0) {
        offset = v
        angle = 90
      }
      else {
        offset = -v
        angle = 270
      }
    }
    else if (v === 0) {
      if (h > 0) {
        offset = h
        angle = 1
      }
      else {
        offset = -h
        angle = 180
      }
    }
    else if (h > 0 && v > 0) {
      offset = Math.max(h, v)
      angle = 45
    }
    else if (h > 0 && v < 0) {
      offset = Math.max(h, -v)
      angle = 315
    }
    else if (h < 0 && v > 0) {
      offset = Math.max(-h, v)
      angle = 135
    }
    else if (h < 0 && v < 0) {
      offset = Math.max(-h, -v)
      angle = 225
    }

    return {
      type: 'outer',
      color: c.color.replace('#', ''),
      opacity: c.alpha,
      blur: shadow.blur / ratioPx2Pt.value,
      offset,
      angle,
    }
  }

  const dashTypeMap = {
    'solid': 'solid',
    'dashed': 'dash',
    'dotted': 'sysDot',
  }

  // 获取边框配置
  const getOutlineOption = (outline: PPTElementOutline): pptxgen.ShapeLineProps => {
    const c = formatColor(outline?.color || '#000000')
    
    return {
      color: c.color, 
      transparency: (1 - c.alpha) * 100,
      width: (outline.width || 1) / ratioPx2Pt.value, 
      dashType: outline.style ? dashTypeMap[outline.style] as 'solid' | 'dash' | 'sysDot' : 'solid',
    }
  }

  // 获取超链接配置
  const getLinkOption = (link: PPTElementLink): pptxgen.HyperlinkProps | null => {
    const { type, target } = link
    if (type === 'web') return { url: target }
    if (type === 'slide') {
      const index = slides.value.findIndex(slide => slide.id === target)
      if (index !== -1) return { slide: index + 1 }
    }

    return null
  }

  // 判断是否为Base64图片地址
  const isBase64Image = (url: string) => {
    const regex = /^data:image\/[^;]+;base64,/
    return url.match(regex) !== null
  }

  // 判断是否为SVG图片地址
  const isSVGImage = (url: string) => {
    const isSVGBase64 = /^data:image\/svg\+xml;base64,/.test(url)
    const isSVGUrl = /\.svg$/.test(url)
    return isSVGBase64 || isSVGUrl
  }

  // Bake filter ảnh (grayscale, sepia, blur...) vào ảnh bằng canvas vì pptxgenjs
  // không có API filter cho ảnh (I42-4). Chỉ opacity giữ nguyên qua options.transparency.
  const applyImageFilters = async (src: string, filters: ImageElementFilters): Promise<string | null> => {
    try {
      const filterStr = (Object.keys(filters) as ImageElementFilterKeys[])
        .filter(key => key !== 'opacity' && filters[key])
        .map(key => `${key}(${filters[key]})`)
        .join(' ')
      if (!filterStr) return null
      if (isSVGImage(src)) return null
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const image = new Image()
        image.crossOrigin = 'anonymous'
        image.onload = () => resolve(image)
        image.onerror = () => reject(new Error('load image failed'))
        image.src = src
      })
      const scale = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight))
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(img.naturalWidth * scale))
      canvas.height = Math.max(1, Math.round(img.naturalHeight * scale))
      const ctx = canvas.getContext('2d')
      if (!ctx) return null
      ctx.filter = filterStr
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
      return canvas.toDataURL('image/png')
    } catch { return null }
  }

  // 导出PPTX文件
  // async: shape có pattern đã chỉnh offset/scale cần đo kích thước thật
  // của ảnh (getPatternImageSize) trước khi tính vùng crop; phía gọi
  // (ExportPPTX.vue) không await nên chữ ký mới không ảnh hưởng tới nó.
  const exportPPTX = async (_slides: Slide[], masterOverwrite: boolean, ignoreMedia: boolean, fileName?: string): Promise<boolean> => {
    exporting.value = true
    exportProgress.value = { done: 0, total: _slides.length }
    const outFileName = normalizeFileName(fileName)
    // Nhường 1 nhịp cho trình duyệt vẽ spinner "Đang xuất..." trước khi
    // chạy vòng build đồng bộ nặng (không nhường thì spinner không kịp
    // hiện, người dùng tưởng app đứng yên rồi bấm lặp).
    await new Promise(resolve => setTimeout(resolve, 30))
    const pptx = new pptxgen()
    pptx.title = title.value
    setPPTXLayout(pptx)

    // Patch custGeom cho ảnh clip/pattern (gộp thành 1 phần tử) — áp sau khi
    // pptxgenjs tạo xong file, xem utils/exportPicGeometry.ts.
    const picGeomPatches: PicGeomPatch[] = []
    // Nội dung bị lược khi xuất (I34-5) + media không hỗ trợ (I42-1).
    const unsupportedMedia: string[] = []
    let skippedMediaCount = 0
    let animatedSlideCount = 0
    let masterSlideCount = 0

    if (masterOverwrite) {
      const { color: bgColor, alpha: bgAlpha } = formatColor(theme.value.backgroundColor)
      pptx.defineSlideMaster({
        title: 'PPTIST_MASTER',
        background: { color: bgColor, transparency: (1 - bgAlpha) * 100 },
      })
    }

    for (const [i, slide] of _slides.entries()) {
      const pptxSlide = pptx.addSlide()

      // PptxGenJS đặt tên pic theo thứ tự addImage trên slide ("Image 0",
      // "Image 1", ...), kể cả ảnh nền SVG. Đếm mọi addImage qua helper này
      // để patch custGeom tìm đúng pic trong XML.
      let imageIndexOnSlide = 0
      const addSlideImage = (options: pptxgen.ImageProps) => {
        const imageIndex = imageIndexOnSlide
        imageIndexOnSlide++
        pptxSlide.addImage(options)
        return imageIndex
      }

      if (slide.background) {
        const background = slide.background
        if (background.type === 'image' && background.image) {
          if (isSVGImage(background.image.src)) {
            addSlideImage({
              data: background.image.src,
              x: 0,
              y: 0,
              w: viewportSize.value / ratioPx2Inch.value,
              h: viewportSize.value * viewportRatio.value / ratioPx2Inch.value,
            })
          }
          else if (isBase64Image(background.image.src)) {
            pptxSlide.background = { data: background.image.src }
          }
          else {
            pptxSlide.background = { path: background.image.src }
          }
        }
        else if (background.type === 'solid' && background.color) {
          const c = formatColor(background.color)
          pptxSlide.background = { color: c.color, transparency: (1 - c.alpha) * 100 }
        }
        else if (background.type === 'gradient' && background.gradient) {
          const gradientData = renderGradientDataUrl(background.gradient, viewportSize.value, viewportSize.value * viewportRatio.value, Math.SQRT2)
          if (gradientData) { pptxSlide.background = { data: gradientData } }
          else {
            const colors = background.gradient.colors
            const color1 = colors[0].color
            const color2 = colors[colors.length - 1].color
            const color = tinycolor.mix(color1, color2).toHexString()
            const c = formatColor(color)
            pptxSlide.background = { color: c.color, transparency: (1 - c.alpha) * 100 }
          }
        }
      }
      if (slide.remark) {
        const doc = new DOMParser().parseFromString(slide.remark, 'text/html')
        const pList = doc.body.querySelectorAll('p')
        const text = []
        for (const p of pList) {
          const textContent = p.textContent
          text.push(textContent || '')
        }
        pptxSlide.addNotes(text.join('\n'))
      }

      // Slide Master: trộn phần tử master CHA + layout con CỦA SLIDE ĐÓ
      // (theo slide.layoutId, nếu không có thì dùng layout mặc định; đã thay
      // token theo số trang) TRƯỚC phần tử của slide, trừ khi slide đó ẩn master.
      const resolvedMaster = slide.hideMaster ? [] : resolveLayoutElements(slidesStore.masters, slidesStore.defaultLayoutId, slide, i, _slides.length)
      if (slide.animations?.length) animatedSlideCount++
      if (resolvedMaster.length > 0) masterSlideCount++
      const allElements = [...resolvedMaster, ...(slide.elements || [])]
      if (!allElements.length) {
        exportProgress.value = { done: i + 1, total: _slides.length }
        await new Promise(resolve => setTimeout(resolve, 0))
        continue
      }

      for (const el of allElements) {
        if (el.type === 'text') {
          const textProps = formatHTML(el.content)
          const inset = el.inset || [10, 10, 10, 10]

          const options: pptxgen.TextPropsOptions = {
            x: el.left / ratioPx2Inch.value,
            y: el.top / ratioPx2Inch.value,
            w: el.width / ratioPx2Inch.value,
            h: el.height / ratioPx2Inch.value,
            fontSize: defaultFontSize / ratioPx2Pt.value,
            fontFace: '微软雅黑',
            color: '#000000',
            valign: el.vAlign || 'top',
            margin: [inset[3], inset[1], inset[2], inset[0]].map(item => item / ratioPx2Pt.value) as [number, number, number, number],
            paraSpaceBefore: 5 / ratioPx2Pt.value,
            lineSpacingMultiple: 1.5 / 1.25,
          }
          if (el.rotate) options.rotate = el.rotate
          if (el.wordSpace) options.charSpacing = el.wordSpace / ratioPx2Pt.value
          if (el.lineHeight) options.lineSpacingMultiple = el.lineHeight / 1.25
          if (el.fill) {
            const c = formatColor(el.fill)
            const opacity = el.opacity === undefined ? 1 : el.opacity
            options.fill = { color: c.color, transparency: (1 - c.alpha * opacity) * 100 }
          }
          if (el.defaultColor) options.color = formatColor(el.defaultColor).color
          if (el.defaultFontName) {
            const face = cleanFontFace(el.defaultFontName)
            if (face) options.fontFace = face
          }
          if (el.shadow) options.shadow = getShadowOption(el.shadow)
          if (el.outline?.width) options.line = getOutlineOption(el.outline)
          if (el.opacity !== undefined) options.transparency = (1 - el.opacity) * 100
          if (el.paragraphSpace !== undefined) options.paraSpaceBefore = el.paragraphSpace / ratioPx2Pt.value
          if (el.vertical) options.vert = 'eaVert'
          if (!el.fixedHeight) options.fit = 'resize'

          pptxSlide.addText(textProps, options)
        }

        else if (el.type === 'image') {
          const options: pptxgen.ImageProps = {
            x: el.left / ratioPx2Inch.value,
            y: el.top / ratioPx2Inch.value,
            w: el.width / ratioPx2Inch.value,
            h: el.height / ratioPx2Inch.value,
          }
          if (isBase64Image(el.src)) options.data = el.src
          else options.path = el.src

          if (el.flipH) options.flipH = el.flipH
          if (el.flipV) options.flipV = el.flipV
          if (el.rotate) options.rotate = el.rotate
          if (el.link) {
            const linkOption = getLinkOption(el.link)
            if (linkOption) options.hyperlink = linkOption
          }
          if (el.filters) {
            const filteredData = await applyImageFilters(el.src, el.filters)
            if (filteredData) { options.data = filteredData; delete options.path }
          }
          if (el.filters?.opacity) options.transparency = 100 - parseInt(el.filters?.opacity)
          if (el.altText) options.altText = el.altText
          if (el.clip) {
            if (el.clip.shape === 'ellipse') options.rounding = true

            // clip.range là % (0-100), không phải pixel: dùng công thức theo %
            // (giống nhánh pattern fill) — công thức cũ chia cho ratioPx2Inch
            // (=128) nên logo/footer bị cắt đuôi ở PowerPoint.
            const crop = computeImageCropOptions(el.width, el.height, el.clip.range, ratioPx2Inch.value)
            if (crop) {
              options.w = crop.w
              options.h = crop.h
              options.sizing = crop.sizing
            }
          }

          const imageIndex = addSlideImage(options)

          // Ảnh clip theo đa giác (parallelogram...) / bo góc: pptxgenjs chỉ
          // cho pic là rect/ellipse qua API, nên geometry thật được chèn bằng
          // hậu xử lý zip — ảnh tự mang custGeom của nó, không tách shape
          // clip riêng nữa (Office chỉ nhận 1 phần tử duy nhất là ảnh).
          if (el.clip) {
            const clipPathD = getImageClipPathD(el)
            if (clipPathD) {
              const points = editCommandsToInches(
                normalizePathToEditCommands(clipPathD),
                0, 0, 1, 1,
                ratioPx2Inch.value,
              )
              picGeomPatches.push({
                slideIndex: i,
                imageIndex,
                custGeomXml: buildCustGeomXml(
                  points,
                  inchToEmu(el.width / ratioPx2Inch.value),
                  inchToEmu(el.height / ratioPx2Inch.value),
                ),
              })
            }
          }

          if (el.outline && (el.outline.width || 0) > 0) {
            // 描边使用裁切后的元素外框，不能复用裁切时放大的图片尺寸。
            const outlineOptions: pptxgen.ShapeProps = {
              x: el.left / ratioPx2Inch.value,
              y: el.top / ratioPx2Inch.value,
              w: el.width / ratioPx2Inch.value,
              h: el.height / ratioPx2Inch.value,
              fill: { color: 'FFFFFF', transparency: 100 },
              line: getOutlineOption(el.outline),
              rotate: el.rotate,
              flipH: el.flipH,
              flipV: el.flipV,
            }
            const clipShape = CLIPPATHS[el.clip?.shape || ClipPathTypes.RECT] || CLIPPATHS.rect
            let outlineType = pptx.ShapeType.rect

            if (clipShape.type === ClipPathTypes.ELLIPSE) outlineType = pptx.ShapeType.ellipse
            else if (clipShape.type === ClipPathTypes.POLYGON && clipShape.createPath) {
              outlineType = 'custGeom' as pptxgen.ShapeType
              outlineOptions.points = formatPoints(toPoints(clipShape.createPath(el.width, el.height)))
            }
            else if (clipShape.type === ClipPathTypes.RECT) {
              const radius = Math.max(0, el.radius || parseFloat(clipShape.radius || '0'))
              if (radius) {
                // SVG 的 rx/ry 分别受宽高的一半约束，保留非正方形图片的圆角边界。
                const rx = Math.min(radius, el.width / 2)
                const ry = Math.min(radius, el.height / 2)
                const { width: w, height: h } = el
                const path = `M ${rx} 0 L ${w - rx} 0 A ${rx} ${ry} 0 0 1 ${w} ${ry}
                  L ${w} ${h - ry} A ${rx} ${ry} 0 0 1 ${w - rx} ${h}
                  L ${rx} ${h} A ${rx} ${ry} 0 0 1 0 ${h - ry}
                  L 0 ${ry} A ${rx} ${ry} 0 0 1 ${rx} 0 Z`
                outlineType = 'custGeom' as pptxgen.ShapeType
                outlineOptions.points = formatPoints(toPoints(path))
              }
            }

            if (outlineOptions.points) outlineOptions.points.push({ close: true })
            pptxSlide.addShape(outlineType, outlineOptions)
          }
        }

        else if (el.type === 'shape') {
          // Geometry cho ảnh pattern (nếu shape có pattern): pic sẽ mang path
          // đã sửa điểm của shape + khung = bbox khít của path. Tính 1 lần ở
          // đây để khối pattern bên dưới dùng chung (xem exportPicGeometry).
          let patternPicGeom: ReturnType<typeof buildPatternPicGeom> = null
          let gradientPicGeom: ReturnType<typeof buildPatternPicGeom> = null
          if (el.special) {
            const container = document.createElement('div')
            const vm = createVNode(BaseShapeElement, { elementInfo: el }, null)
            render(vm, container)
            const svgRef = container.querySelector('svg')
            const base64SVG = svgRef ? svg2Base64(svgRef) : ''
            render(null, container)

            if (!base64SVG) continue

            const options: pptxgen.ImageProps = {
              data: base64SVG,
              x: el.left / ratioPx2Inch.value,
              y: el.top / ratioPx2Inch.value,
              w: el.width / ratioPx2Inch.value,
              h: el.height / ratioPx2Inch.value,
            }
            if (el.rotate) options.rotate = el.rotate
            if (el.flipH) options.flipH = el.flipH
            if (el.flipV) options.flipV = el.flipV
            if (el.link) {
              const linkOption = getLinkOption(el.link)
              if (linkOption) options.hyperlink = linkOption
            }

            addSlideImage(options)
          }
          else {
            const scale = {
              x: el.width / el.viewBox[0],
              y: el.height / el.viewBox[1],
            }
            const points = formatPoints(toPoints(el.path), scale)
  
            let fillColor = formatColor(el.fill)
            if (el.gradient) {
              const colors = el.gradient.colors
              const color1 = colors[0].color
              const color2 = colors[colors.length - 1].color
              const color = tinycolor.mix(color1, color2).toHexString()
              fillColor = formatColor(color)
            }
            if (el.pattern) fillColor = formatColor('#00000000')
            const opacity = el.opacity === undefined ? 1 : el.opacity
  
            const options: pptxgen.ShapeProps = {
              x: el.left / ratioPx2Inch.value,
              y: el.top / ratioPx2Inch.value,
              w: el.width / ratioPx2Inch.value,
              h: el.height / ratioPx2Inch.value,
              fill: { color: fillColor.color, transparency: (1 - fillColor.alpha * opacity) * 100 },
              points,
            }
            if (el.flipH) options.flipH = el.flipH
            if (el.flipV) options.flipV = el.flipV
            if (el.shadow) options.shadow = getShadowOption(el.shadow)
            if (el.outline?.width) options.line = getOutlineOption(el.outline)
            if (el.rotate) options.rotate = el.rotate
            if (el.link) {
              const linkOption = getLinkOption(el.link)
              if (linkOption) options.hyperlink = linkOption
            }

            // Shape có pattern: ảnh pattern bên dưới sẽ mang geometry của shape
            // (path đã sửa điểm, có thể tràn khung) nên shape trong suốt này
            // không cần xuất riêng nữa — gộp thành 1 phần tử duy nhất là ảnh.
            // Chỉ bỏ khi tính được geometry cho pic; nếu không thì giữ cách cũ.
            patternPicGeom = el.pattern ? buildPatternPicGeom({
              path: el.path,
              viewBox: el.viewBox,
              left: el.left,
              top: el.top,
              width: el.width,
              height: el.height,
              rotate: el.rotate,
              flipH: el.flipH,
              flipV: el.flipV,
            }, ratioPx2Inch.value) : null
            gradientPicGeom = (!el.pattern && el.gradient) ? buildPatternPicGeom({
              path: el.path,
              viewBox: el.viewBox,
              left: el.left,
              top: el.top,
              width: el.width,
              height: el.height,
              rotate: el.rotate,
              flipH: el.flipH,
              flipV: el.flipV,
            }, ratioPx2Inch.value) : null
            if (el.gradient && gradientPicGeom) {
              const gradientData = renderGradientDataUrl(el.gradient, gradientPicGeom.frame.w * ratioPx2Inch.value, gradientPicGeom.frame.h * ratioPx2Inch.value, 1, el.flipH, el.flipV)
              if (gradientData) {
                const gradImageOptions: pptxgen.ImageProps = { data: gradientData, x: gradientPicGeom.frame.x, y: gradientPicGeom.frame.y, w: gradientPicGeom.frame.w, h: gradientPicGeom.frame.h }
                if (el.rotate) gradImageOptions.rotate = el.rotate
                if (el.shadow) gradImageOptions.shadow = getShadowOption(el.shadow)
                if (el.link) { const linkOption = getLinkOption(el.link); if (linkOption) gradImageOptions.hyperlink = linkOption }
                const gradImageIndex = addSlideImage(gradImageOptions)
                picGeomPatches.push({ slideIndex: i, imageIndex: gradImageIndex, custGeomXml: gradientPicGeom.custGeomXml, frame: gradientPicGeom.frame, lineXml: el.outline?.width ? buildPicLineXml(getOutlineOption(el.outline)) : undefined })
              } else { pptxSlide.addShape('custGeom' as pptxgen.ShapeType, options) }
            } else if (!patternPicGeom) { pptxSlide.addShape('custGeom' as pptxgen.ShapeType, options) }
          }
          if (el.text) {
            const textProps = formatHTML(el.text.content)
            const inset = el.text.inset || [10, 10, 10, 10]

            const options: pptxgen.TextPropsOptions = {
              x: el.left / ratioPx2Inch.value,
              y: el.top / ratioPx2Inch.value,
              w: el.width / ratioPx2Inch.value,
              h: el.height / ratioPx2Inch.value,
              fontSize: defaultFontSize / ratioPx2Pt.value,
              fontFace: '微软雅黑',
              color: '#000000',
              paraSpaceBefore: 5 / ratioPx2Pt.value,
              margin: [inset[3], inset[1], inset[2], inset[0]].map(item => item / ratioPx2Pt.value) as [number, number, number, number],
              valign: el.text.align,
              align: 'center',
            }
            if (el.rotate) options.rotate = el.rotate
            if (el.text.defaultColor) options.color = formatColor(el.text.defaultColor).color
            if (el.text.defaultFontName) {
              const face = cleanFontFace(el.text.defaultFontName)
              if (face) options.fontFace = face
            }

            pptxSlide.addText(textProps, options)
          }
          if (el.pattern) {
            const options: pptxgen.ImageProps = {
              x: el.left / ratioPx2Inch.value,
              y: el.top / ratioPx2Inch.value,
              w: el.width / ratioPx2Inch.value,
              h: el.height / ratioPx2Inch.value,
            }
            if (isBase64Image(el.pattern)) options.data = el.pattern
            else options.path = el.pattern

            // Giữ độ đậm của ảnh pattern lúc xuất (vd ảnh nhập từ PPTX có
            // alphaModFix amt="0" thì xuất ra cũng trong suốt, khỏi che shape).
            if (el.patternOpacity !== undefined) options.transparency = (1 - el.patternOpacity) * 100

            // Crop vùng ảnh đang hiển thị trên canvas (true-cover): tính luôn
            // cả khi patternScale = 1 / offset = 0 — trước đây trường hợp mặc
            // định không đặt sizing nên ảnh bị kéo dãn đầy khung thay vì crop
            // đúng tỉ lệ. Khi pic mang geometry (flip đã bake vào path) thì
            // phải lật ngược phân số crop; khi không có geometry (pic chữ nhật
            // thường, flip giữ trên pic) thì không lật để khỏi lật 2 lần.
            const patternScale = el.patternScale ?? 1
            const patternOffsetX = el.patternOffsetX ?? 0
            const patternOffsetY = el.patternOffsetY ?? 0
            const imageSize = await getPatternImageSize(el.pattern)
            const crop = imageSize
              ? getShapePatternVisibleCrop(el.width, el.height, imageSize.width, imageSize.height, patternOffsetX, patternOffsetY, patternScale)
              : null
            if (crop) {
              let { x0, y0, x1, y1 } = crop
              if (patternPicGeom) {
                if (el.flipH) { const nx0 = 1 - x1; const nx1 = 1 - x0; x0 = nx0; x1 = nx1 }
                if (el.flipV) { const ny0 = 1 - y1; const ny1 = 1 - y0; y0 = ny0; y1 = ny1 }
              }
              const fracW = x1 - x0
              const fracH = y1 - y0
              if (fracW < 1 - 1e-9 || fracH < 1 - 1e-9) {
                options.w = el.width / fracW / ratioPx2Inch.value
                options.h = el.height / fracH / ratioPx2Inch.value
                options.sizing = {
                  type: 'crop',
                  x: x0 * options.w,
                  y: y0 * options.h,
                  w: el.width / ratioPx2Inch.value,
                  h: el.height / ratioPx2Inch.value,
                }
              }
            }

            // Bóng của shape chuyển sang pic (pptxgenjs hỗ trợ shadow cho pic).
            // Flip đã bake vào geometry nên pic có patch không nhận flipH/flipV;
            // pic không có patch (chữ nhật thường) giữ flip như trước.
            if (el.shadow) options.shadow = getShadowOption(el.shadow)
            if (!patternPicGeom) {
              if (el.flipH) options.flipH = el.flipH
              if (el.flipV) options.flipV = el.flipV
            }
            if (el.rotate) options.rotate = el.rotate
            if (el.link) {
              const linkOption = getLinkOption(el.link)
              if (linkOption) options.hyperlink = linkOption
            }

            const patternImageIndex = addSlideImage(options)

            // Gộp shape + ảnh thành 1 phần tử duy nhất: chính pic mang path đã
            // sửa điểm (custGeom) + khung = bbox khít của path; viền (nếu có)
            // chuyển sang pic. Shape trong suốt đã bỏ ở khối trên.
            if (patternPicGeom) {
              picGeomPatches.push({
                slideIndex: i,
                imageIndex: patternImageIndex,
                custGeomXml: patternPicGeom.custGeomXml,
                frame: patternPicGeom.frame,
                lineXml: el.outline?.width ? buildPicLineXml(getOutlineOption(el.outline)) : undefined,
              })
            }
          }
        }

        else if (el.type === 'line') {
          const path = getLineElementPath(el)
          const points = formatPoints(toPoints(path))
          const { minX, maxX, minY, maxY } = getElementRange(el)
          const c = formatColor(el.color)

          const options: pptxgen.ShapeProps = {
            x: el.left / ratioPx2Inch.value,
            y: el.top / ratioPx2Inch.value,
            w: (maxX - minX) / ratioPx2Inch.value,
            h: (maxY - minY) / ratioPx2Inch.value,
            line: {
              color: c.color, 
              transparency: (1 - c.alpha) * 100,
              width: el.width / ratioPx2Pt.value, 
              dashType: dashTypeMap[el.style] as 'solid' | 'dash' | 'sysDot',
              beginArrowType: el.points[0] ? 'arrow' : 'none',
              endArrowType: el.points[1] ? 'arrow' : 'none',
            },
            points,
          }
          if (el.shadow) options.shadow = getShadowOption(el.shadow)
          if (el.link) {
            const linkOption = getLinkOption(el.link)
            if (linkOption) options.hyperlink = linkOption
          }

          pptxSlide.addShape('custGeom' as pptxgen.ShapeType, options)
        }

        else if (el.type === 'chart') {
          const chartData = []
          const exportSeries = el.chartType === 'funnel' ? el.data.series.slice(0, 1) : el.data.series
          for (let i = 0; i < exportSeries.length; i++) {
            const item = exportSeries[i]
            chartData.push({
              name: el.data.legends?.[i] || `Chuỗi ${i + 1}`,
              labels: el.data.labels,
              values: item,
            })
          }

          let chartColors: string[] = []
          if (el.themeColors.length === 10) chartColors = el.themeColors.map(color => formatColor(color).color)
          else if (el.themeColors.length === 1) chartColors = tinycolor(el.themeColors[0]).analogous(10).map(color => formatColor(color.toHexString()).color)
          else {
            const len = el.themeColors.length
            const supplement = tinycolor(el.themeColors[len - 1]).analogous(10 + 1 - len).map(color => color.toHexString())
            chartColors = [...el.themeColors.slice(0, len - 1), ...supplement].map(color => formatColor(color).color)
          }
          
          const options: pptxgen.IChartOpts = {
            x: el.left / ratioPx2Inch.value,
            y: el.top / ratioPx2Inch.value,
            w: el.width / ratioPx2Inch.value,
            h: el.height / ratioPx2Inch.value,
            chartColors: (el.chartType === 'pie' || el.chartType === 'ring') ? chartColors : chartColors.slice(0, el.data.series.length),
          }

          const textColor = formatColor(el.textColor || '#000000').color
          options.catAxisLabelColor = textColor
          options.valAxisLabelColor = textColor

          const fontSize = 14 / ratioPx2Pt.value
          options.catAxisLabelFontSize = fontSize
          options.valAxisLabelFontSize = fontSize
          
          if (el.fill || el.outline) {
            const plotArea: pptxgen.IChartPropsFillLine = {}
            if (el.fill) {
              plotArea.fill = { color: formatColor(el.fill).color }
            }
            if (el.outline) {
              plotArea.border = {
                pt: el.outline.width! / ratioPx2Pt.value,
                color: formatColor(el.outline.color!).color,
              }
            }
            options.plotArea = plotArea
          }

          if ((el.data.series.length > 1 && el.chartType !== 'scatter') || el.chartType === 'pie' || el.chartType === 'ring') {
            options.showLegend = true
            options.legendPos = 'b'
            options.legendColor = textColor
            options.legendFontSize = fontSize
          }

          let type = pptx.ChartType.bar
          if (el.chartType === 'bar') {
            type = pptx.ChartType.bar
            options.barDir = 'col'
            if (el.options?.stack) options.barGrouping = 'stacked'
          }
          else if (el.chartType === 'column') {
            type = pptx.ChartType.bar
            options.barDir = 'bar'
            if (el.options?.stack) options.barGrouping = 'stacked'
          }
          else if (el.chartType === 'line') {
            type = pptx.ChartType.line
            if (el.options?.lineSmooth) options.lineSmooth = true
          }
          else if (el.chartType === 'area') {
            type = pptx.ChartType.area
          }
          else if (el.chartType === 'radar') {
            type = pptx.ChartType.radar
          }
          else if (el.chartType === 'scatter') {
            type = pptx.ChartType.scatter
            options.lineSize = 0
          }
          else if (el.chartType === 'pie') {
            type = pptx.ChartType.pie
          }
          else if (el.chartType === 'ring') {
            type = pptx.ChartType.doughnut
            options.holeSize = 60
          }
          else if (el.chartType === 'funnel') {
            type = pptx.ChartType.bar
            options.barDir = 'bar'
            options.showValue = true
            options.dataLabelPosition = 'outEnd'
            options.dataLabelColor = textColor
            options.dataLabelFontSize = fontSize
            options.showTitle = true
            options.title = 'Biểu đồ phễu'
            options.titleColor = textColor
            options.titleFontSize = fontSize
          }
          
          pptxSlide.addChart(type, chartData, options)
        }

        else if (el.type === 'table') {
          const hiddenCells = []
          for (let i = 0; i < el.data.length; i++) {
            const rowData = el.data[i]

            for (let j = 0; j < rowData.length; j++) {
              const cell = rowData[j]
              if (cell.colspan > 1 || cell.rowspan > 1) {
                for (let row = i; row < i + cell.rowspan; row++) {
                  for (let col = row === i ? j + 1 : j; col < j + cell.colspan; col++) hiddenCells.push(`${row}_${col}`)
                }
              }
            }
          }

          const tableData = []

          const theme = el.theme
          let themeColor: FormatColor | null = null
          let subThemeColors: FormatColor[] = []
          if (theme) {
            themeColor = formatColor(theme.color)
            subThemeColors = getTableSubThemeColor(theme.color).map(item => formatColor(item))
          }

          for (let i = 0; i < el.data.length; i++) {
            const row = el.data[i]
            const _row = []

            for (let j = 0; j < row.length; j++) {
              const cell = row[j]
              const cellOptions: pptxgen.TableCellProps = {
                colspan: cell.colspan,
                rowspan: cell.rowspan,
                bold: false,
                italic: false,
                underline: { style: 'none' },
                align: cell.style?.align || 'left',
                valign: cell.style?.vAlign || 'top',
                fontFace: cleanFontFace(cell.style?.fontname) || '微软雅黑',
                fontSize: (cell.style?.fontsize ? parseInt(cell.style?.fontsize) : 14) / ratioPx2Pt.value,
              }
              let fillColor: FormatColor | null = null
              if (theme && themeColor) {
                let c: FormatColor
                if (i % 2 === 0) c = subThemeColors[1]
                else c = subThemeColors[0]

                if (theme.rowHeader && i === 0) c = themeColor
                else if (theme.rowFooter && i === el.data.length - 1) c = themeColor
                else if (theme.colHeader && j === 0) c = themeColor
                else if (theme.colFooter && j === row.length - 1) c = themeColor

                fillColor = c
              }
              if (cell.style?.backcolor) fillColor = formatColor(cell.style.backcolor)
              if (fillColor) {
                const { color, alpha } = fillColor
                cellOptions.fill = theme && alpha < 1
                  ? { color: tinycolor.mix('#ffffff', color, alpha * 100).toHexString() }
                  : { color, transparency: (1 - alpha) * 100 }
              }
              if (cell.style?.color) cellOptions.color = formatColor(cell.style.color).color

              if (!hiddenCells.includes(`${i}_${j}`)) {
                const text = formatHTML(serializeTableText(parseTableText(cell.text)).replace(/<p><\/p>/g, '<p><br></p>'))
                _row.push({
                  text: text.length ? text : '',
                  options: cellOptions,
                })
              }
            }
            if (_row.length) tableData.push(_row)
          }

          const options: pptxgen.TableProps = {
            x: el.left / ratioPx2Inch.value,
            y: el.top / ratioPx2Inch.value,
            w: el.width / ratioPx2Inch.value,
            h: el.height / ratioPx2Inch.value,
            colW: el.colWidths.map(item => el.width * item / ratioPx2Inch.value),
          }
          if (el.rowHeights?.length && tableData.length === el.data.length) {
            const rowHeights = el.rowHeights
            options.rowH = el.data.map((_, rowIndex) => (rowHeights[rowIndex] || el.cellMinHeight) / ratioPx2Inch.value)
          }
          if (el.theme) options.fill = { color: '#ffffff' }
          if (el.outline.width && el.outline.color) {
            options.border = {
              type: el.outline.style === 'solid' ? 'solid' : 'dash',
              pt: el.outline.width / ratioPx2Pt.value,
              color: formatColor(el.outline.color).color,
            }
          }

          pptxSlide.addTable(tableData, options)
        }
        
        else if (el.type === 'latex') {
          const container = document.createElement('div')
          const vm = createVNode(BaseLatexElement, { elementInfo: el }, null)
          render(vm, container)
          const svgRef = container.querySelector('svg')
          const base64SVG = svgRef ? svg2Base64(svgRef) : ''
          render(null, container)

          if (!base64SVG) continue

          const options: pptxgen.ImageProps = {
            data: base64SVG,
            x: el.left / ratioPx2Inch.value,
            y: el.top / ratioPx2Inch.value,
            w: el.width / ratioPx2Inch.value,
            h: el.height / ratioPx2Inch.value,
          }
          if (el.link) {
            const linkOption = getLinkOption(el.link)
            if (linkOption) options.hyperlink = linkOption
          }

          addSlideImage(options)
        }
        
        else if (el.type === 'video' || el.type === 'audio') {
          if (ignoreMedia) skippedMediaCount++
          const extMatch = el.src.match(/\.([a-zA-Z0-9]+)(?:[\?#]|$)/)
          const ext = (extMatch?.[1] || el.ext || '').toLowerCase()
          const videoExts = ['avi', 'mp4', 'm4v', 'mov', 'wmv']
          const audioExts = ['mp3', 'm4a', 'mp4', 'wav', 'wma']
          const supportedExts = el.type === 'video' ? videoExts : audioExts
          if (!ignoreMedia && ext && supportedExts.includes(ext)) {
            const options: pptxgen.MediaProps = { x: el.left / ratioPx2Inch.value, y: el.top / ratioPx2Inch.value, w: el.width / ratioPx2Inch.value, h: el.height / ratioPx2Inch.value, path: el.src, type: el.type, extn: ext }
            if (el.type === 'video' && el.poster) options.cover = el.poster
            pptxSlide.addMedia(options)
          } else {
            if (!ignoreMedia) unsupportedMedia.push(`${el.type === 'video' ? 'Video' : 'Âm thanh'} (slide ${i + 1}, .${ext || 'không rõ đuôi'})`)
            if (el.type === 'video' && el.poster) {
              const posterOptions: pptxgen.ImageProps = { x: el.left / ratioPx2Inch.value, y: el.top / ratioPx2Inch.value, w: el.width / ratioPx2Inch.value, h: el.height / ratioPx2Inch.value }
              if (isBase64Image(el.poster)) posterOptions.data = el.poster
              else posterOptions.path = el.poster
              if (el.rotate) posterOptions.rotate = el.rotate
              addSlideImage(posterOptions)
            } else if (!ignoreMedia) {
              pptxSlide.addText(`${el.type === 'video' ? 'Video' : 'Âm thanh'} không xuất được: định dạng .${ext || 'không xác định'} không được PowerPoint hỗ trợ`, { x: el.left / ratioPx2Inch.value, y: el.top / ratioPx2Inch.value, w: el.width / ratioPx2Inch.value, h: el.height / ratioPx2Inch.value, fontSize: defaultFontSize / ratioPx2Pt.value, color: '#808080', align: 'center', valign: 'middle' })
            }
          }
        }
      }
      exportProgress.value = { done: i + 1, total: _slides.length }
      await new Promise(resolve => setTimeout(resolve, 0))
    }

    if (unsupportedMedia.length) { message.warning(`Không xuất được ${unsupportedMedia.length} âm thanh/video (định dạng PowerPoint không hỗ trợ): ${unsupportedMedia.join('; ')}`) }

    return new Promise<boolean>(resolve => {
      setTimeout(() => {
        writePPTXFile(pptx, outFileName, picGeomPatches).then(() => {
          exporting.value = false
          const omittedParts: string[] = []
          if (skippedMediaCount) omittedParts.push(`${skippedMediaCount} âm thanh/video (đã bật "Bỏ qua âm thanh/video")`)
          if (animatedSlideCount) omittedParts.push(`hiệu ứng hoạt hình của ${animatedSlideCount} slide`)
          if (masterSlideCount) omittedParts.push(`cấu trúc master của ${masterSlideCount} slide (đã gộp thành phần tử thường)`)
          if (omittedParts.length) message.warning(`Xuất xong nhưng đã lược bỏ: ${omittedParts.join('; ')}`)
          else message.success(`Đã xuất ${outFileName}`)
          resolve(true)
        }).catch(() => {
          exporting.value = false
          message.error('Xuất thất bại')
          resolve(false)
        })
      }, 200)
    })
  }

  return {
    exporting,
    exportProgress,
    exportImage,
    exportImagePPTX,
    exportJSON,
    exportSpecificFile,
    exportPPTX,
  }
}
