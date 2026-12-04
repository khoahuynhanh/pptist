import { FONTS } from '@/configs/font'

export const isSystemFont = (font: string) => {
  if (typeof font !== 'string') return false
  const arial = 'Arial'
  if (font.toLowerCase() === arial.toLowerCase()) return true
  const a = 'a'
  const size = 100
  const width = 100
  const height = 100

  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  if (!ctx) return false

  canvas.width = width
  canvas.height = height
  ctx.textAlign = 'center'
  ctx.fillStyle = 'black'
  ctx.textBaseline = 'middle'

  const getDotArray = (_font: string) => {
    ctx.clearRect(0, 0, width, height)
    ctx.font = `${size}px ${_font}, ${arial}`
    ctx.fillText(a, width / 2, height / 2)
    const imageData = ctx.getImageData(0, 0, width, height).data
    return [].slice.call(imageData).filter(item => item !== 0)
  }

  return getDotArray(arial).join('') !== getDotArray(font).join('')
}

const requestedCustomFonts = new Set<string>()

// Font có trong danh sách preset nhưng KHÔNG có woff2 bundle trong repo mà
// nạp qua Google Fonts CDN (Noto Sans JP nạp bằng link trong index.html):
// lúc nhập file vẫn cho qua loadGoogleFonts để nạp lại khi cần, thay vì bỏ
// qua như font preset đã có sẵn trong bundle.
const CDN_GOOGLE_FONTS = new Set(['noto sans jp'])

// Các weight Noto Sans JP mà app dùng (khớp link css2 trong index.html).
const CDN_FONT_WEIGHTS = [400, 500, 700, 900]

// Chuỗi mẫu để preload/kiểm tra font Nhật: phủ hiragana, katakana, kanji
// thường dùng, số và latin. document.fonts.load/check chỉ tải/kiểm các
// subset giao với các ký tự này — đo thật: mẫu này cần 36 file (9/weight),
// 888KB cho cả 4 weight, thay vì toàn bộ 124 block/weight của font.
export const JAPANESE_FONT_SAMPLE = 'あいうえおかきくけこさしすせそたちつてとアイウエオカキクケコサシスセソタチツテト日本語テスト漢字仮名山川田中小大0123456789BESbswy'

// Kiểm tra font đã tải xong chưa. document.fonts.check(font) không truyền
// text thì chỉ kiểm bằng chuỗi latin "BESbswy" — với font Nhật, subset
// latin không bao giờ được tải khi chữ toàn tiếng Nhật nên check mãi false
// (toast "chờ tải xong" hiện hoài dù chữ Nhật đã render đúng font). Font
// CJK thì kiểm bằng mẫu chữ Nhật; font khác giữ kiểm mặc định như cũ.
export const isFontLoaded = (font: string) => {
  if (typeof document === 'undefined' || !document.fonts?.check) return true
  const cleanFont = font.replace(/^['"]|['"]$/g, '').trim()
  if (!cleanFont) return true
  try {
    return CDN_GOOGLE_FONTS.has(cleanFont.toLowerCase())
      ? document.fonts.check(`16px "${cleanFont}"`, JAPANESE_FONT_SAMPLE)
      : document.fonts.check(`16px "${cleanFont}"`)
  }
  catch { return true }
}

// Nạp các subset hay dùng của 1 font CDN (chỉ subset giao với mẫu chữ,
// trình duyệt cache lại nên lần mở sau không tải nữa). Trả về promise để
// chỗ cần có thể await; lỗi tải thì bỏ qua, font vẫn dùng được qua swap.
export const preloadCdnFont = async (family: string) => {
  if (typeof document === 'undefined' || !document.fonts?.load) return
  const cleanFamily = family.replace(/^['"]|['"]$/g, '').trim()
  if (!cleanFamily) return
  await Promise.all(CDN_FONT_WEIGHTS.map(weight =>
    document.fonts.load(`${weight} 16px "${cleanFamily}"`, JAPANESE_FONT_SAMPLE).catch(() => undefined),
  ))
}

// Nạp trước Noto Sans JP ngay khi mở app (gọi 1 lần/phiên, fire-and-forget):
// tới lúc user bấm chọn font thì các subset đã sẵn, không phải chờ phút.
let notoPreloadStarted = false
export const preloadNotoSansJP = () => {
  if (notoPreloadStarted) return
  notoPreloadStarted = true
  void preloadCdnFont('Noto Sans JP')
}

export const loadGoogleFonts = (usedFonts: string[]) => {
  const GOOGLE_FONTS_API = 'https://fonts.googleapis.com/css2'
  const fontWeightMap: Record<string, number> = {
    thin: 100,
    extralight: 200,
    ultralight: 200,
    light: 300,
    regular: 400,
    medium: 500,
    semibold: 600,
    demibold: 600,
    bold: 700,
    extrabold: 800,
    ultrabold: 800,
    black: 900,
    heavy: 900,
  }
  const presetFontNames = new Set<string>()
  FONTS.forEach(font => {
    if (font.label) presetFontNames.add(font.label.toLowerCase())
    if (font.value) presetFontNames.add(font.value.toLowerCase())
  })

  const fontNames = Array.from(new Set(
    usedFonts.map(font => font.replace(/^['"]|['"]$/g, '').trim()).filter(font => font && (!presetFontNames.has(font.toLowerCase()) || CDN_GOOGLE_FONTS.has(font.toLowerCase())) && !isSystemFont(font))
  ))

  fontNames.forEach(async fontName => {
    const fontKey = fontName.toLowerCase()
    if (requestedCustomFonts.has(fontKey)) return

    requestedCustomFonts.add(fontKey)

    // Font CDN đã có link trong index.html (Noto Sans JP): KHÔNG fetch CSS
    // rồi FontFace.load() toàn bộ ~124 block (vài phút trên mạng chậm) mà
    // chỉ load() các subset giao với mẫu chữ — mặt chữ đã đăng ký sẵn qua
    // link nên load() là đủ, trình duyệt tự tải đúng subset cần dùng.
    if (CDN_GOOGLE_FONTS.has(fontKey)) {
      try { await preloadCdnFont(fontName) }
      catch { /* Ignore */ }
      return
    }

    try {
      const getFontFaceBlocks = async (family: string, weight?: number, italic = false) => {
        const fontFamily = encodeURIComponent(family).replace(/%20/g, '+')
        let fontStyle = ''
        if (italic && weight) fontStyle = `:ital,wght@1,${weight}`
        else if (italic) fontStyle = ':ital@1'
        else if (weight) fontStyle = `:wght@${weight}`
        const response = await fetch(`${GOOGLE_FONTS_API}?family=${fontFamily}${fontStyle}`)
        if (!response.ok) return []

        const cssText = await response.text()
        return Array.from(cssText.matchAll(/@font-face\s*{([^}]+)}/g)).map(match => match[1])
      }

      const loadFontFaceBlocks = async (fontFaceBlocks: string[]) => {
        if (!fontFaceBlocks.length) return false

        let loaded = false
        await Promise.all(fontFaceBlocks.map(async fontFaceBlock => {
          const urlMatch = fontFaceBlock.match(/src:\s*url\((['"]?)(https:\/\/fonts\.gstatic\.com\/[^'")]+)\1\)/)
          if (!urlMatch) return

          const descriptors: FontFaceDescriptors = {}
          const styleMatch = fontFaceBlock.match(/font-style:\s*([^;]+);/)
          const weightMatch = fontFaceBlock.match(/font-weight:\s*([^;]+);/)
          const unicodeRangeMatch = fontFaceBlock.match(/unicode-range:\s*([^;]+);/)
          if (styleMatch) descriptors.style = styleMatch[1].trim()
          if (weightMatch) descriptors.weight = weightMatch[1].trim()
          if (unicodeRangeMatch) descriptors.unicodeRange = unicodeRangeMatch[1].trim()

          try {
            const fontFace = await new FontFace(fontName, `url("${urlMatch[2]}")`, descriptors).load()
            document.fonts.add(fontFace)
            loaded = true
          }
          catch { /* Ignore */ }
        }))
        return loaded
      }

      let loaded = await loadFontFaceBlocks(await getFontFaceBlocks(fontName))
      if (loaded) return

      const fontNameParts = fontName.split(/\s+/)
      const suffix = fontNameParts[fontNameParts.length - 1].toLowerCase()
      const italic = suffix === 'italic' || suffix === 'oblique'
      if (italic) fontNameParts.pop()

      const weightSuffix = fontNameParts[fontNameParts.length - 1]?.toLowerCase()
      const weight = fontWeightMap[weightSuffix]
      if (weight) fontNameParts.pop()
      if ((!italic && !weight) || !fontNameParts.length) return

      loaded = await loadFontFaceBlocks(await getFontFaceBlocks(fontNameParts.join(' '), weight, italic))
    }
    catch { /* Ignore */ }
  })
}
