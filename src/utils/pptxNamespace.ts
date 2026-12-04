// Chuẩn hóa tiền tố namespace trong file PPTX do python-pptx (vd: Genki xuất)
// ghi bằng tiền tố tự sinh ns0:/ns1:/ns2: thay vì chuẩn p:/r:/a:.
//
// pptxtojson 3.0.2 tra cứu phần tử theo đúng tên có tiền tố chuẩn (p:sldSz,
// Relationship, ...) nên gặp file này thì sập ngay lúc đọc presentation.xml:
// `Cannot read properties of undefined (reading 'p:sldSz')` — không mở được
// slide nào, dù nội dung file hoàn toàn hợp lệ (đã xác minh 04/12 trên file
// AI_NATIVE_CHALLENGE_2026________GENKI.pptx: 8 slide, 121KB).
//
// Cách làm: mở file zip (JSZip), duyệt mọi part .xml/.rels; part nào chứa
// tiền tố dạng ns\d+ thì đọc các khai báo xmlns:nsN="URI" trong part đó và
// đổi tiền tố theo đúng URI. Part không có ns\d+ thì giữ nguyên bytes.
// File chuẩn (không có ns\d+) trả về đúng buffer gốc, không đổi byte nào.

// Import trực tiếp file JS của jszip (KHÔNG qua entry `jszip`): file
// `index.d.ts` của gói có `/// <reference types="node" />` nên import tĩnh
// từ entry sẽ kéo @types/node vào chương trình TS, khiến setTimeout /
// setInterval toàn cục resolve về chữ ký Node (trả `Timeout`) thay vì DOM
// (trả `number`) và làm vỡ type-check ở các file dùng timer. Import file JS
// trực tiếp thì Vite vẫn bundle đúng code JSZip, còn TS không đọc .d.ts đó.
// (Cùng cách làm với src/utils/pptxSvg.ts.)
// @ts-ignore — jszip/dist/jszip.min.js không có type declaration riêng.
import JSZip from 'jszip/dist/jszip.min.js'

/** Tiền tố chuẩn cho từng namespace OOXML thường gặp trong file PPTX. */
const STANDARD_PREFIX: Record<string, string> = {
  'http://schemas.openxmlformats.org/presentationml/2006/main': 'p',
  'http://schemas.openxmlformats.org/officeDocument/2006/relationships': 'r',
  'http://schemas.openxmlformats.org/drawingml/2006/main': 'a',
  // Hai namespace này trong file chuẩn dùng xmlns mặc định (không tiền tố).
  'http://schemas.openxmlformats.org/package/2006/relationships': '',
  'http://schemas.openxmlformats.org/package/2006/content-types': '',
}

interface PrefixMapping {
  from: string
  to: string
  uri: string
}

/** Đổi tiền tố nsN trong một chuỗi XML theo đúng URI đã khai báo trong nó. */
const normalizeXmlText = (xml: string): string => {
  const declRe = /xmlns:(ns\d+)=(?:"([^"]+)"|'([^']+)')/g
  const mappings: PrefixMapping[] = []
  let decl: RegExpExecArray | null
  // eslint-disable-next-line no-cond-assign
  while ((decl = declRe.exec(xml))) {
    const uri = decl[2] ?? decl[3] ?? ''
    const std = STANDARD_PREFIX[uri]
    if (std === undefined) continue
    mappings.push({ from: decl[1], to: std, uri })
  }
  if (!mappings.length) return xml
  let result = xml
  for (const { from, to, uri } of mappings) {
    if (to === '') {
      // Về xmlns mặc định: bỏ tiền tố khỏi khai báo rồi khỏi mọi thẻ.
      result = result.replace(`xmlns:${from}="${uri}"`, `xmlns="${uri}"`)
      result = result.replace(`xmlns:${from}='${uri}'`, `xmlns='${uri}'`)
      result = result.split(`${from}:`).join('')
    }
    else {
      result = result.replace(`xmlns:${from}=`, `xmlns:${to}=`)
      result = result.split(`${from}:`).join(`${to}:`)
    }
  }
  return result
}

/**
 * Chuẩn hóa tiền tố namespace của mọi part XML trong file PPTX.
 * Trả về ArrayBuffer mới đã chuẩn hóa; file chuẩn (không chứa tiền tố
 * dạng ns\d+) thì trả về đúng buffer gốc, không đổi byte nào.
 */
export const normalizePptxNamespaces = async (arrayBuffer: ArrayBuffer): Promise<ArrayBuffer> => {
  const zip = await JSZip.loadAsync(arrayBuffer)
  let changed = false
  for (const path of Object.keys(zip.files)) {
    const file = zip.files[path]
    if (file.dir) continue
    if (!/\.xml$|\.rels$/i.test(path)) continue
    const text = await file.async('text')
    if (!/\bns\d+:/.test(text)) continue
    const normalized = normalizeXmlText(text)
    if (normalized !== text) {
      zip.file(path, normalized)
      changed = true
    }
  }
  if (!changed) return arrayBuffer
  return await zip.generateAsync({ type: 'arraybuffer', compression: 'DEFLATE' })
}
