// Tách / gắn lại text trong chuỗi HTML của phần tử slide (text, shape, ô bảng).
// Nội dung slide lưu dạng HTML (VD <p><span style="...">chữ</span></p>) nên
// không dịch cả chuỗi HTML (Gemini sẽ làm hỏng thẻ/style) mà chỉ dịch các
// text node thật, rồi gắn bản dịch trở lại đúng node đó — thẻ và style giữ nguyên.

export interface HtmlTextParts {
  // Các text node có nội dung thật (bỏ node chỉ có khoảng trắng / &nbsp;).
  nodes: Text[]
  // Serialize lại HTML sau khi đã sửa textContent của các node.
  serialize: () => string
}

// Tách các text node cần dịch khỏi 1 chuỗi HTML. Trả về rỗng nếu không có chữ.
export function splitHtmlText(html: string): HtmlTextParts {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const nodes: Text[] = []
  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT)
  let node: Text | null
  while ((node = walker.nextNode() as Text | null)) {
    const text = node.textContent || ''
    // Bỏ node chỉ có khoảng trắng (kể cả &nbsp;) — giữ nguyên, không dịch.
    if (text.replace(/\u00a0/g, ' ').trim() !== '') nodes.push(node)
  }
  return {
    nodes,
    serialize: () => doc.body.innerHTML,
  }
}

// Đặt font cho toàn bộ chữ trong HTML: gán font-family lên phần tử cha
// trực tiếp của mỗi text node (span/p...). ProseMirror đọc lại thành mark
// fontname nên lần sửa sau vẫn giữ font; font-family inline cũng thắng
// defaultFontName của phần tử khi hiển thị.
export function setFontFamily(html: string, fontName: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT)
  let node: Text | null
  const parents = new Set<Element>()
  while ((node = walker.nextNode() as Text | null)) {
    if ((node.textContent || '').replace(/\u00a0/g, ' ').trim() === '') continue
    if (node.parentElement) parents.add(node.parentElement)
  }
  parents.forEach((el) => { (el as HTMLElement).style.fontFamily = fontName })
  return doc.body.innerHTML
}
