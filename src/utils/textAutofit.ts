import message from '@/utils/message'

// Tự co chữ khi tràn khung (tính năng #6)
//
// Cách hoạt động:
// - Chỉ áp cho hộp chữ thường có chiều cao cố định (fixedHeight): hộp chữ
//   không cố định chiều cao sẽ tự cao lên theo nội dung nên không bao giờ tràn.
// - Đo scrollHeight so với clientHeight của khung chứa text. Nếu tràn, giảm
//   cỡ chữ theo vòng lặp (mỗi vòng tối đa 20%, dừng ở 60% cỡ gốc) và kiểm
//   chứng bằng một bản sao ẩn của khung (không đụng vào DOM của ProseMirror
//   đang sửa) cho tới khi vừa khung.
// - Cỡ chữ trong PPTist nằm inline trong HTML nội dung (vd:
//   <span style="font-size: 24px;">), không có prop cỡ chữ riêng ở phần tử,
//   nên việc co chữ thực chất là viết lại HTML nội dung với các font-size
//   đã thu nhỏ theo cùng một tỉ lệ (giữ nguyên thứ bậc cỡ chữ trong đoạn).
// - Chỉ thu nhỏ, không bao giờ phóng to lại: sửa ngắn lại thì cỡ chữ giữ
//   nguyên như đã co.
//
// TẮT HẲN từ 2026-12-07 theo yêu cầu của user: app không được tự đổi cỡ chữ
// của user nữa (autofit cứ co lại cỡ chữ user đã tăng, kể cả khi chuyển
// slide). Công tắc AUTOFIT_ENABLED = false nên autofitTextContent luôn trả
// về "không co"; đặt lại true để bật lại tính năng.
export const AUTOFIT_ENABLED = false

export const AUTOFIT_MIN_SCALE = 0.6
export const AUTOFIT_DEFAULT_FONT_SIZE = 16

const AUTOFIT_MAX_SHRINK_PER_ROUND = 0.8
const AUTOFIT_MAX_ROUNDS = 12
const OVERFLOW_TOLERANCE_PX = 1
const NOTIFY_DEDUPE_MS = 3000

export interface AutofitResult {
  // HTML nội dung sau khi co (bằng nội dung gốc nếu không cần co)
  content: string
  // true khi cỡ chữ đã bị thu nhỏ
  fitted: boolean
  // tỉ lệ co đã áp dụng (1 = không đổi)
  scale: number
  // cỡ chữ lớn nhất trong đoạn trước khi co (px)
  fromFontSize: number
  // cỡ chữ lớn nhất trong đoạn sau khi co (px)
  toFontSize: number
  // true khi đã chạm sàn 60% mà vẫn còn tràn
  minScaleReached: boolean
}

const round1 = (value: number) => Math.max(1, Math.round(value * 10) / 10)

// Đọc cỡ chữ (px) từ một chuỗi CSS font-size, vd: "24px" -> 24
const parseFontSize = (fontSize: string): number | null => {
  if (!fontSize) return null
  const value = parseFloat(fontSize)
  return Number.isFinite(value) && value > 0 ? value : null
}

const isOverflowing = (container: HTMLElement) => {
  return container.scrollHeight > container.clientHeight + OVERFLOW_TOLERANCE_PX
}

// Cỡ chữ lớn nhất có ghi rõ trong nội dung; không có thì mặc định 16px
// (cỡ mặc định của ProseMirror khi đoạn text không mang mark fontsize)
export const getMaxFontSize = (content: string): number => {
  let max = 0
  const regex = /font-size:\s*([\d.]+)px/g
  let match: RegExpExecArray | null
  while ((match = regex.exec(content))) {
    const value = parseFloat(match[1])
    if (Number.isFinite(value) && value > max) max = value
  }
  return max > 0 ? max : AUTOFIT_DEFAULT_FONT_SIZE
}

// Thu nhỏ mọi font-size trong HTML nội dung theo cùng một tỉ lệ.
// Mặc định chỉ thu nhỏ (scale >= 1 trả về nguyên vẹn) — dùng cho autofit.
// allowGrow = true: cho phép cả phóng to (dùng khi co đều vùng chọn nhiều,
// cỡ chữ phải co theo cả hai chiều); không đổi hành vi mặc định.
//
// - Các thẻ đã có font-size inline (span của mark fontsize, ol/ul) được
//   co trực tiếp giá trị đó.
// - Đoạn text trần (không nằm trong thẻ nào mang font-size mà ProseMirror
//   giữ lại được khi parse, tức span/ol/ul) được bọc thêm một span mang cỡ
//   chữ hiệu dụng đã co, để cỡ chữ không bị mất khi ProseMirror parse lại
//   nội dung (thẻ p không giữ font-size khi parse).
export const scaleContentFontSize = (content: string, scale: number, allowGrow = false, defaultFontSize: number = AUTOFIT_DEFAULT_FONT_SIZE): string => {
  if (scale === 1) return content
  if (scale > 1 && !allowGrow) return content

  const doc = new DOMParser().parseFromString(`<div>${content}</div>`, 'text/html')
  const root = doc.body.firstElementChild as HTMLElement | null
  if (!root) return content

  // Thẻ mang cỡ chữ mà ProseMirror giữ lại được khi parse nội dung
  const isSizeCarrier = (el: Element) => {
    const tag = el.tagName
    return tag === 'SPAN' || tag === 'OL' || tag === 'UL'
  }

  const walk = (el: Element, inheritedSize: number, covered: boolean) => {
    const htmlEl = el as HTMLElement
    const ownSize = parseFontSize(htmlEl.style?.fontSize || '')
    const effectiveSize = ownSize ?? inheritedSize
    const coveredHere = covered || (ownSize !== null && isSizeCarrier(el))

    if (ownSize !== null) htmlEl.style.fontSize = `${round1(ownSize * scale)}px`

    // Duyệt con: text trần chưa được bao thì bọc span cỡ chữ đã co
    const childNodes = Array.from(el.childNodes)
    for (const node of childNodes) {
      if (node.nodeType === Node.TEXT_NODE) {
        if (node.textContent && node.textContent.trim() && !coveredHere) {
          const span = doc.createElement('span')
          span.style.fontSize = `${round1(effectiveSize * scale)}px`
          node.parentNode?.insertBefore(span, node)
          span.appendChild(node)
        }
      }
      else if (node.nodeType === Node.ELEMENT_NODE) {
        walk(node as Element, effectiveSize, coveredHere)
      }
    }
  }

  walk(root, defaultFontSize, false)
  return root.innerHTML
}

// Đo thử nội dung ứng viên trên một bản sao ẩn của khung chứa text.
// Bản sao giữ nguyên kích thước, padding và class của khung thật nên đo
// được đúng chiều cao tràn, mà không đụng vào DOM của ProseMirror đang sửa.
const measurePreviewOverflow = (
  container: HTMLElement,
  candidateContent: string,
): { clientHeight: number; scrollHeight: number } | null => {
  const preview = container.cloneNode(true) as HTMLElement
  preview.removeAttribute('id')
  preview.style.position = 'fixed'
  preview.style.left = '-10000px'
  preview.style.top = '0'
  preview.style.visibility = 'hidden'
  preview.style.pointerEvents = 'none'
  // Ghi kích thước pixel cụ thể lên bản sao để đo đúng cả với khung không có
  // width/height inline (vd: chữ trong shape — kích thước ăn theo shape cha).
  // border-box + clientWidth/clientHeight tái tạo đúng kích thước nội dung
  // của khung thật dù box-sizing gốc là gì.
  preview.style.boxSizing = 'border-box'
  preview.style.width = `${container.clientWidth}px`
  preview.style.height = `${container.clientHeight}px`

  const editor = preview.querySelector('.ProseMirror') || preview.querySelector('.text')
  if (!editor) return null
  editor.innerHTML = candidateContent

  document.body.appendChild(preview)
  try {
    return { clientHeight: preview.clientHeight, scrollHeight: preview.scrollHeight }
  }
  finally {
    preview.remove()
  }
}

// Tính nội dung đã co chữ để vừa khung chứa text.
// Chỉ thu nhỏ, không phóng to; dừng ở 60% cỡ gốc dù vẫn còn tràn.
export const autofitTextContent = (content: string, container: HTMLElement): AutofitResult => {
  const fromFontSize = getMaxFontSize(content)
  const notFitted: AutofitResult = {
    content,
    fitted: false,
    scale: 1,
    fromFontSize,
    toFontSize: fromFontSize,
    minScaleReached: false,
  }

  // Tự co chữ đang TẮT (AUTOFIT_ENABLED = false): không bao giờ co, kể cả
  // khi tràn khung — chữ giữ đúng cỡ user đặt, tràn thì cứ tràn.
  if (!AUTOFIT_ENABLED) return notFitted

  if (!content.trim() || container.clientHeight <= 0) return notFitted
  if (!isOverflowing(container)) return notFitted

  let scale = 1
  let bestContent = content
  let minScaleReached = false
  let measure = { clientHeight: container.clientHeight, scrollHeight: container.scrollHeight }

  for (let round = 0; round < AUTOFIT_MAX_ROUNDS; round++) {
    const ratio = measure.clientHeight / measure.scrollHeight
    // Ước lượng tỉ lệ cần co từ độ tràn, nhưng mỗi vòng co tối đa 20%
    // để tránh co lố khi số dòng thay đổi lúc chữ nhỏ lại
    let nextScale = Math.max(scale * AUTOFIT_MAX_SHRINK_PER_ROUND, scale * ratio)
    nextScale = Math.min(nextScale, scale * 0.95)
    nextScale = Math.max(nextScale, AUTOFIT_MIN_SCALE)
    if (nextScale >= scale) break

    const candidate = scaleContentFontSize(content, nextScale)
    const preview = measurePreviewOverflow(container, candidate)
    // Không đo được bản sao thì dừng, không co mù
    if (!preview) break

    scale = nextScale
    bestContent = candidate
    if (scale <= AUTOFIT_MIN_SCALE) minScaleReached = true

    // Bản sao đo được thì vừa khung -> nhận kết quả, không cần co thêm
    if (preview.scrollHeight <= preview.clientHeight + OVERFLOW_TOLERANCE_PX) break
    measure = preview
    if (minScaleReached) break
  }

  return {
    content: bestContent,
    fitted: bestContent !== content,
    scale,
    fromFontSize,
    toFontSize: round1(fromFontSize * scale),
    minScaleReached,
  }
}

// Toast 1 dòng khi đã co chữ ở một slide; chống spam khi nhiều hộp chữ
// trên cùng một slide cùng bị co trong thời gian ngắn.
let lastNotify = { slideNo: -1, time: 0 }
export const notifyAutofitted = (slideNo: number) => {
  const now = Date.now()
  if (lastNotify.slideNo === slideNo && now - lastNotify.time < NOTIFY_DEDUPE_MS) return
  lastNotify = { slideNo, time: now }
  message.info(`Đã co chữ ở slide ${slideNo}`)
}

// Cảnh báo khi đã co tới sàn 60% mà vẫn còn tràn: chữ sẽ bị kẹp ở mép khung,
// user cần tăng cỡ khung hoặc bớt chữ. Chống spam như notifyAutofitted.
let lastMinScaleNotify = { slideNo: -1, time: 0 }
export const notifyAutofitMinScale = (slideNo: number) => {
  const now = Date.now()
  if (lastMinScaleNotify.slideNo === slideNo && now - lastMinScaleNotify.time < NOTIFY_DEDUPE_MS) return
  lastMinScaleNotify = { slideNo, time: now }
  message.warning(`Chữ ở slide ${slideNo} vẫn tràn sau khi co nhỏ nhất, hãy tăng cỡ khung hoặc bớt chữ`)
}

// --- Chống co lặp khi nạp slide -------------------------------------------
// Khi mở lại một slide, hộp chữ nào vẫn tràn dù đã co tới sàn 60% sẽ bị
// co tiếp mỗi lần mở nếu không chặn. Ghi nhớ nội dung sau lần co lúc nạp
// slide để lần mở sau với cùng nội dung thì bỏ qua; người dùng sửa nội dung
// thì hash đổi và lần nạp sau được co lại bình thường.
const hashContent = (content: string): number => {
  let hash = 0
  for (let i = 0; i < content.length; i++) {
    hash = (hash * 31 + content.charCodeAt(i)) | 0
  }
  return hash
}

const loadFittedCache = new Map<string, number>()

export const shouldAutofitOnLoad = (elementId: string, content: string): boolean => {
  return loadFittedCache.get(elementId) !== hashContent(content)
}

export const markAutofittedOnLoad = (elementId: string, content: string) => {
  loadFittedCache.set(elementId, hashContent(content))
}
