// Thư viện icon Iconify: tìm kiếm + lấy SVG + chuyển thành dữ liệu shape
// để chèn vào slide. API công khai, không cần key: https://api.iconify.design

export interface IconifyCollectionInfo {
  name: string
  total: number
}

export interface IconifyIconItem {
  id: string // "material-symbols:home"
  prefix: string
  name: string
  collectionName: string
  previewUrl: string
}

export interface ParsedIconShape {
  viewBox: [number, number]
  path: string
  isStroke: boolean
  strokeWidth: number
}

// Các bộ icon mặc định: chỉ lấy bộ tô màu (fill) và bộ viền (stroke) phổ biến,
// miễn phí dùng thương mại (Apache 2.0 / MIT).
export const ICONIFY_PREFIXES = ['material-symbols', 'mdi', 'ic', 'tabler', 'lucide']

const API_BASE = 'https://api.iconify.design'
// Màu xem trước trong lưới kết quả (xám đậm trung tính)
const PREVIEW_COLOR = '%230F172A'

export async function searchIcons(query: string, start = 0, limit = 48): Promise<{ icons: IconifyIconItem[]; total: number }> {
  const url = `${API_BASE}/search?query=${encodeURIComponent(query)}&limit=${limit}&start=${start}&prefixes=${ICONIFY_PREFIXES.join(',')}`
  const res = await fetch(url)
  if (!res.ok) throw new Error('Không tìm được icon')
  const data = await res.json()
  const collections: Record<string, IconifyCollectionInfo> = data.collections || {}
  const icons: IconifyIconItem[] = (data.icons || []).map((id: string) => {
    const [prefix, ...rest] = id.split(':')
    const name = rest.join(':')
    return {
      id,
      prefix,
      name,
      collectionName: collections[prefix]?.name || prefix,
      previewUrl: `${API_BASE}/${prefix}/${name}.svg?color=${PREVIEW_COLOR}`,
    }
  })
  return { icons, total: data.total || 0 }
}

export async function fetchIconSvg(id: string): Promise<string> {
  const [prefix, ...rest] = id.split(':')
  const name = rest.join(':')
  const res = await fetch(`${API_BASE}/${prefix}/${name}.svg`)
  if (!res.ok) throw new Error('Không tải được icon')
  return res.text()
}

const num = (el: Element, attr: string, fallback = 0) => {
  const v = parseFloat(el.getAttribute(attr) || '')
  return Number.isFinite(v) ? v : fallback
}

// Chuyển các hình cơ bản trong SVG thành dữ liệu path (để gộp thành 1 path
// duy nhất cho shape của PPTist)
function elementToPath(el: Element): string {
  const tag = el.tagName.toLowerCase()
  if (tag === 'path') return el.getAttribute('d') || ''
  if (tag === 'circle') {
    const cx = num(el, 'cx'), cy = num(el, 'cy'), r = num(el, 'r')
    if (!r) return ''
    return `M ${cx - r} ${cy} a ${r} ${r} 0 1 0 ${r * 2} 0 a ${r} ${r} 0 1 0 ${-r * 2} 0`
  }
  if (tag === 'ellipse') {
    const cx = num(el, 'cx'), cy = num(el, 'cy'), rx = num(el, 'rx'), ry = num(el, 'ry')
    if (!rx || !ry) return ''
    return `M ${cx - rx} ${cy} a ${rx} ${ry} 0 1 0 ${rx * 2} 0 a ${rx} ${ry} 0 1 0 ${-rx * 2} 0`
  }
  if (tag === 'rect') {
    const x = num(el, 'x'), y = num(el, 'y'), w = num(el, 'width'), h = num(el, 'height')
    if (!w || !h) return ''
    const rx = Math.min(num(el, 'rx'), w / 2, h / 2)
    const ry = Math.min(num(el, 'ry', rx), w / 2, h / 2)
    if (!rx && !ry) return `M ${x} ${y} h ${w} v ${h} h ${-w} Z`
    return `M ${x + rx} ${y} h ${w - rx * 2} a ${rx} ${ry} 0 0 1 ${rx} ${ry} v ${h - ry * 2} a ${rx} ${ry} 0 0 1 ${-rx} ${ry} h ${-(w - rx * 2)} a ${rx} ${ry} 0 0 1 ${-rx} ${-ry} v ${-(h - ry * 2)} a ${rx} ${ry} 0 0 1 ${rx} ${-ry} Z`
  }
  if (tag === 'line') {
    return `M ${num(el, 'x1')} ${num(el, 'y1')} L ${num(el, 'x2')} ${num(el, 'y2')}`
  }
  if (tag === 'polyline' || tag === 'polygon') {
    const points = (el.getAttribute('points') || '').trim().split(/[\s,]+/).map(Number)
    if (points.length < 4) return ''
    let d = `M ${points[0]} ${points[1]}`
    for (let i = 2; i + 1 < points.length; i += 2) d += ` L ${points[i]} ${points[i + 1]}`
    return tag === 'polygon' ? d + ' Z' : d
  }
  return ''
}

// Đọc SVG của Iconify, gộp mọi hình thành 1 path + nhận biết icon tô màu
// (fill) hay icon viền (stroke) để chèn đúng kiểu shape
export function parseIconSvg(svgText: string): ParsedIconShape | null {
  const doc = new DOMParser().parseFromString(svgText, 'image/svg+xml')
  const svg = doc.querySelector('svg')
  if (!svg) return null
  const vb = (svg.getAttribute('viewBox') || '0 0 24 24').trim().split(/[\s,]+/).map(Number)
  const width = vb[2] || 24
  const height = vb[3] || 24
  let path = ''
  svg.querySelectorAll('path, circle, rect, ellipse, line, polyline, polygon').forEach(el => {
    const d = elementToPath(el)
    if (d) path += (path ? ' ' : '') + d
  })
  if (!path) return null
  const isStroke = /fill\s*=\s*["']none["']/.test(svgText)
  const strokeMatch = svgText.match(/stroke-width\s*=\s*["']([\d.]+)["']/)
  const strokeWidth = strokeMatch ? parseFloat(strokeMatch[1]) : 2
  return { viewBox: [width, height], path, isStroke, strokeWidth }
}

// Từ điển Việt → Anh cho các từ hay dùng khi tìm icon (tên icon là tiếng
// Anh nên gõ tiếng Việt thường không ra kết quả). Khớp cụm 2 từ trước rồi
// mới tới từng từ.
const VI_EN_DICT: Record<string, string> = {
  'nhà': 'home', 'trang chủ': 'home', 'người': 'user', 'người dùng': 'user',
  'cá nhân': 'user', 'tìm kiếm': 'search', 'tìm': 'search', 'cài đặt': 'settings',
  'điện thoại': 'phone', 'máy tính': 'computer', 'tiền': 'money', 'trái tim': 'heart',
  'yêu thích': 'heart', 'sao': 'star', 'mặt trời': 'sun', 'mặt trăng': 'moon',
  'mây': 'cloud', 'mưa': 'rain', 'xe': 'car', 'ô tô': 'car', 'máy bay': 'plane',
  'sách': 'book', 'bút': 'pen', 'đèn': 'lightbulb', 'khóa': 'lock',
  'mở khóa': 'unlock', 'kiểm tra': 'check', 'đúng': 'check', 'đóng': 'close',
  'sai': 'close', 'thêm': 'plus', 'cộng': 'plus', 'trừ': 'minus', 'xóa': 'delete',
  'chỉnh sửa': 'edit', 'sửa': 'edit', 'lưu': 'save', 'tải lên': 'upload',
  'tải xuống': 'download', 'ảnh': 'image', 'hình ảnh': 'image', 'video': 'video',
  'nhạc': 'music', 'âm thanh': 'volume', 'loa': 'volume', 'thông báo': 'bell',
  'chuông': 'bell', 'tin nhắn': 'message', 'thư': 'mail', 'email': 'mail',
  'lịch': 'calendar', 'đồng hồ': 'clock', 'thời gian': 'clock', 'địa điểm': 'location',
  'vị trí': 'location', 'bản đồ': 'map', 'giỏ hàng': 'cart', 'mua sắm': 'shopping',
  'cửa hàng': 'store', 'công ty': 'building', 'trường học': 'school',
  'bệnh viện': 'hospital', 'chìa khóa': 'key', 'cờ': 'flag', 'cúp': 'trophy',
  'giải thưởng': 'award', 'mũi tên': 'arrow', 'máy in': 'printer', 'in': 'printer',
  'wifi': 'wifi', 'pin': 'battery', 'camera': 'camera', 'máy ảnh': 'camera',
  'micro': 'mic', 'tai nghe': 'headphones', 'quà': 'gift', 'cười': 'smile',
  'cà phê': 'coffee', 'trái': 'left', 'phải': 'right', 'lên': 'up', 'xuống': 'down',
  'danh sách': 'list', 'menu': 'menu', 'bảo mật': 'shield', 'khiên': 'shield',
  'đăng nhập': 'login', 'đăng xuất': 'logout', 'chia sẻ': 'share', 'gửi': 'send',
  'cắt': 'cut', 'dán': 'paste', 'sao chép': 'copy', 'mắt': 'eye', 'xem': 'eye',
  'ẩn': 'eye-off', 'cảnh báo': 'alert', 'nguy hiểm': 'alert', 'thành công': 'check',
  'lỗi': 'x', 'trợ giúp': 'help', 'hỏi': 'help', 'câu hỏi': 'help',
}

export function translateViQuery(raw: string): { query: string; hint: string } {
  const text = raw.trim().toLowerCase()
  if (!text) return { query: '', hint: '' }
  const words = text.split(/\s+/)
  const out: string[] = []
  let translated = false
  for (let i = 0; i < words.length;) {
    const two = i + 1 < words.length ? `${words[i]} ${words[i + 1]}` : ''
    if (two && VI_EN_DICT[two]) {
      out.push(VI_EN_DICT[two])
      translated = true
      i += 2
    }
    else if (VI_EN_DICT[words[i]]) {
      out.push(VI_EN_DICT[words[i]])
      translated = true
      i += 1
    }
    else {
      out.push(words[i])
      i += 1
    }
  }
  const query = out.join(' ')
  return { query, hint: translated && query !== text ? `Đã dịch "${raw.trim()}" → "${query}"` : '' }
}
