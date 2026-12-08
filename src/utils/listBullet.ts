// CSS list-style-type -> pptxgenjs bullet mapping (dùng khi xuất PPTX)

// list-style-type -> pptxgenjs bullet characterCode (hex, 4 ký tự)
// 'disc' dùng bullet mặc định của pptxgenjs (•) nên không map ở đây.
// Ký tự tùy chỉnh dạng chuỗi ('★' / "★") lấy code point đầu tiên.
export const listStyleTypeToCharCode = (value: string | undefined): string | null => {
  const keywordMap: Record<string, string> = {
    circle: '25CB',
    square: '25A0',
  }
  if (!value) return null
  if (keywordMap[value]) return keywordMap[value]
  const glyph = value.replace(/^['"]|['"]$/g, '')
  if (glyph && glyph !== value) {
    const cp = glyph.codePointAt(0)
    if (cp !== undefined) return cp.toString(16).toUpperCase().padStart(4, '0')
  }
  return null
}

// list-style-type -> pptxgenjs bullet.style (buAutoNum type)
// Dùng field `style` (deprecated trong types nhưng là field duy nhất bundle JS đọc);
// `numberType` bị bundle bỏ qua hoàn toàn nên không dùng.
// lower-greek không có kiểu tương đương trong PowerPoint -> lặng lẽ về arabicPeriod
// (caller fallback về 'arabicPeriod' khi key không có trong map này).
export const orderedListStyleTypeToNumberStyle: Record<string, string> = {
  decimal: 'arabicPeriod',
  'lower-alpha': 'alphaLcPeriod',
  'upper-alpha': 'alphaUcPeriod',
  'lower-roman': 'romanLcPeriod',
  'upper-roman': 'romanUcPeriod',
}
