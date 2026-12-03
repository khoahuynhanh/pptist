import axios from './axios'
import { translateKeywordViToEn } from '@/utils/viEnKeywords'

// export const SERVER_URL = 'http://localhost:5000'
export const SERVER_URL = (import.meta.env.MODE === 'development') ? '/api' : 'https://server.pptist.cn'

// --- Gemini AI: thay cho server demo đã chết của tác giả (server.pptist.cn) ---
// Key do user tự nhập trong hộp thoại AIPPT, chỉ lưu ở localStorage của trình duyệt.
export const GEMINI_API_KEY_STORAGE_KEY = 'pptist_gemini_api_key'
export const GEMINI_DEFAULT_MODEL = 'gemini-3.5-flash-lite'
export const GEMINI_IMAGE_MODEL = 'gemini-2.5-flash-image'
export const GEMINI_IMAGE_PRO_MODEL = 'gemini-3-pro-image'

export const getGeminiApiKey = (): string => {
  try {
    return localStorage.getItem(GEMINI_API_KEY_STORAGE_KEY) || ''
  }
  catch {
    return ''
  }
}

export const setGeminiApiKey = (key: string): void => {
  try {
    if (key && key.trim()) localStorage.setItem(GEMINI_API_KEY_STORAGE_KEY, key.trim())
    else localStorage.removeItem(GEMINI_API_KEY_STORAGE_KEY)
  }
  catch {
    // Bỏ qua lỗi localStorage (VD: trình duyệt chặn ghi)
  }
}

const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models'

const LANGUAGE_NAMES: Record<string, string> = {
  'Tiếng Việt': 'tiếng Việt',
  '中文': 'tiếng Trung',
  'English': 'tiếng Anh',
  '日本語': 'tiếng Nhật',
}

const STYLE_NAMES: Record<string, string> = {
  '通用': 'chung, cân bằng',
  '学术风': 'học thuật, trang trọng',
  '职场风': 'công sở, chuyên nghiệp',
  '教育风': 'giáo dục, dễ hiểu',
  '营销风': 'marketing, thu hút, thuyết phục',
}

// Gọi Gemini API (generateContent, chờ full text) rồi bọc kết quả thành
// Response dạng stream, để code cũ (đọc stream từng chunk) chạy y như trước.
const geminiGenerateText = async (
  prompt: string,
  apiKey: string,
  model: string,
): Promise<string> => {
  // Timeout 90s: tránh trường hợp request treo khiến màn hình quay mãi không báo lỗi.
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 90000)
  let res: Response
  try {
    res = await fetch(`${GEMINI_API_BASE}/${model}:generateContent?key=${encodeURIComponent(apiKey)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.7 },
      }),
      signal: controller.signal,
    })
  }
  catch (err: any) {
    if (err?.name === 'AbortError') throw new Error('Gemini phản hồi quá lâu (hơn 90 giây), vui lòng thử lại')
    throw err
  }
  finally {
    clearTimeout(timer)
  }

  const data = await res.json().catch(() => null)
  if (!res.ok) {
    const msg = data?.error?.message || `Gemini API lỗi HTTP ${res.status}`
    throw new Error(msg)
  }

  const parts = data?.candidates?.[0]?.content?.parts || []
  const text = parts.map((p: any) => p.text || '').join('')
  if (!text.trim()) throw new Error('Gemini không trả về nội dung, vui lòng thử lại')
  return text
}

// Lỗi thường gặp khi tạo ảnh: dịch sang tiếng Việt dễ hiểu, ưu tiên
// thông điệp của API khi có.
const mapGeminiImageError = (status: number, msg: string): string => {
  if (status === 429) return 'Đã hết lượt tạo ảnh miễn phí (quota) — thử lại sau'
  if (status === 401 || status === 403) return 'Key Gemini không đúng hoặc hết quyền — kiểm tra lại key'
  if (status === 404) return 'Mô hình tạo ảnh không khả dụng với key này'
  if (status === 400) return 'Yêu cầu tạo ảnh không hợp lệ — thử mô tả khác'
  return msg || `Gemini API lỗi HTTP ${status}`
}

// Tạo ảnh bằng Gemini image model (Nano Banana): trả về data URL của ảnh.
// Model ảnh bắt buộc phải có responseModalities gồm IMAGE, nếu không API
// chỉ trả về text.
const geminiGenerateImage = async (
  prompt: string,
  apiKey: string,
  model: string,
  aspectRatio?: string,
): Promise<string> => {
  // Timeout 120s: tạo ảnh chậm hơn tạo text, tránh request treo khiến
  // màn hình quay mãi không báo lỗi.
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 120000)
  let res: Response
  try {
    res = await fetch(`${GEMINI_API_BASE}/${model}:generateContent?key=${encodeURIComponent(apiKey)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          responseModalities: ['TEXT', 'IMAGE'],
          ...(aspectRatio ? { imageConfig: { aspectRatio } } : {}),
        },
      }),
      signal: controller.signal,
    })
  }
  catch (err: any) {
    if (err?.name === 'AbortError') throw new Error('Gemini tạo ảnh quá lâu (hơn 120 giây), vui lòng thử lại')
    throw err
  }
  finally {
    clearTimeout(timer)
  }

  const data = await res.json().catch(() => null)
  if (!res.ok) {
    const msg = data?.error?.message || ''
    throw new Error(mapGeminiImageError(res.status, msg))
  }

  const parts = data?.candidates?.[0]?.content?.parts || []
  const imgPart = parts.find((p: any) => p.inlineData && p.inlineData.data)
  if (imgPart) {
    return `data:${imgPart.inlineData.mimeType || 'image/png'};base64,${imgPart.inlineData.data}`
  }
  const text = parts.map((p: any) => p.text || '').join('').trim()
  if (text) throw new Error(`Gemini không tạo được ảnh: ${text.slice(0, 200)}`)
  throw new Error('Gemini không trả về ảnh, vui lòng thử lại với mô tả khác')
}

// Bọc một đoạn text thành Response có body là ReadableStream,
// để các chỗ đang đọc stream (AIPPTDialog, RichTextBase) không cần sửa.
const textToStreamResponse = (text: string): Response => {
  const encoder = new TextEncoder()
  const chunks: string[] = []
  // Cắt text thành từng đoạn ngắn để giữ hiệu ứng gõ chữ dần
  for (let i = 0; i < text.length; i += 120) {
    chunks.push(text.slice(i, i + 120))
  }
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk))
      controller.close()
    },
  })
  return new Response(stream)
}

const requireApiKey = (): string => {
  const key = getGeminiApiKey()
  if (!key) throw new Error('Chưa nhập key Gemini. Mở menu ☰ → AIPPT để nhập key.')
  return key
}

const buildOutlinePrompt = (content: string, language: string): string => {
  const langName = LANGUAGE_NAMES[language] || language
  return `Bạn là chuyên gia thiết kế bài thuyết trình. Hãy lập dàn ý cho bài thuyết trình với chủ đề: "${content}".
Yêu cầu:
- Viết TOÀN BỘ nội dung bằng ${langName}.
- Chỉ trả về dàn ý dạng markdown, đúng cấu trúc sau, KHÔNG thêm lời giải thích, KHÔNG bọc trong code block:
# {Tiêu đề bài thuyết trình}
## {Tên chương 1}
### {Tên mục 1.1}
- {Ý chính ngắn gọn}
- {Ý chính ngắn gọn}
### {Tên mục 1.2}
- {Ý chính ngắn gọn}
## {Tên chương 2}
...
- Gồm 4-6 chương, mỗi chương 2-3 mục, mỗi mục 2-4 ý chính.
- Tiêu đề bài và tên chương/mục ngắn gọn (dưới 12 từ); mỗi ý chính là một câu ngắn (dưới 20 từ).`
}

const buildSlidesPrompt = (outline: string, language: string, style: string): string => {
  const langName = LANGUAGE_NAMES[language] || language
  const styleName = STYLE_NAMES[style] || style
  return `Bạn là chuyên gia thiết kế bài thuyết trình. Dựa vào dàn ý markdown dưới đây, hãy tạo nội dung các slide.
Phong cách: ${styleName}. Viết TOÀN BỘ nội dung bằng ${langName}.

DÀN Ý:
${outline}

Yêu cầu định dạng — CHỈ trả về các dòng JSON (JSONL), mỗi dòng là một JSON object hoàn chỉnh nằm trên MỘT dòng duy nhất (không xuống dòng trong object), KHÔNG thêm lời giải thích, KHÔNG bọc trong code block, KHÔNG thêm text ngoài JSON:
- Dòng 1 (trang bìa): {"type":"cover","data":{"title":"<tiêu đề bài>","text":"<1-2 câu giới thiệu ngắn>"}}
- Dòng 2 (mục lục): {"type":"contents","data":{"items":["<tên chương 1>","<tên chương 2>",...]}}
- Với mỗi chương: một dòng {"type":"transition","data":{"title":"<tên chương>","text":"<1 câu giới thiệu chương>"}} rồi với mỗi mục trong chương đó, một dòng {"type":"content","data":{"title":"<tên mục>","items":[{"title":"<tiêu đề ý, 2-6 từ>","text":"<1-2 câu diễn giải, dưới 30 từ>"}, ...]}}
- Dòng cuối: {"type":"end"}
Quy tắc:
- Mỗi slide "content" có 2-4 items; mỗi item BẮT BUỘC có đủ cả "title" (2-6 từ) và "text" (1-2 câu diễn giải, dưới 30 từ) — không được bỏ trống "text", không được chỉ có "title".
- Giữ nguyên các con số (5, 10, 2025...) trong nội dung, không viết số thành chữ.
- Giữ đúng thứ tự chương/mục trong dàn ý. Dùng dấu ngoặc kép cho chuỗi JSON, không thêm dấu phẩy thừa.`
}

const AI_WRITING_COMMANDS: Record<string, string> = {
  '美化改写': 'Viết lại đoạn văn sau cho hay hơn, mạch lạc và tự nhiên hơn, giữ nguyên ý chính và độ dài tương đương.',
  '扩写丰富': 'Mở rộng đoạn văn sau, bổ sung chi tiết và giải thích để nội dung phong phú hơn, giữ nguyên ý chính.',
  '精简提炼': 'Rút gọn đoạn văn sau, giữ lại ý chính, diễn đạt ngắn gọn súc tích.',
}

interface ImageSearchPayload {
  query: string;
  orientation?: 'landscape' | 'portrait' | 'square' | 'all';
  locale?: 'zh' | 'en';
  order?: 'popular' | 'latest';
  size?: 'large' | 'medium' | 'small';
  image_type?: 'all' | 'photo' | 'illustration' | 'vector';
  page?: number;
  per_page?: number;
}

interface AIPPTOutlinePayload {
  content: string
  language: string
  model: string
}

interface AIPPTPayload {
  content: string
  language: string
  style: string
  model: string
}

interface AIWritingPayload {
  content: string
  command: string
}

interface GenerateImagePayload {
  prompt: string
  model: string
  aspectRatio?: string
}

export default {
  getMockData(filename: string): Promise<any> {
    return axios.get(`./mocks/${filename}.json`)
  },

  // Tìm ảnh qua Wikimedia Commons (commons.wikimedia.org) — miễn phí, không cần key.
  // Openverse (api.openverse.org) bị Cloudflare dựng tường "Verify you are human"
  // nên app không tìm được ảnh nào; Commons không có tường này, CORS mở (origin=*).
  // Trả về đúng hình dạng UI đang dùng: { data: [{id, width, height, src}], total }.
  searchImage(body: ImageSearchPayload): Promise<any> {
    const pageSize = Math.min(body.per_page || 20, 50)
    const page = body.page || 1

    // Commons tìm tiếng Việt cho kết quả kém ("con chó" ra tranh minh họa,
    // "phong cảnh" ra sắc phong triều Nguyễn) nên dịch từ khóa sang tiếng Anh trước.
    const query = translateKeywordViToEn((body.query || '').trim())
    if (!query) {
      return Promise.reject(new Error('Vui lòng nhập từ khóa tìm kiếm'))
    }

    const apiBase = 'https://commons.wikimedia.org/w/api.php'
    const searchText = `${query} filetype:bitmap`
    const offset = (page - 1) * pageSize

    // Bước 1: lấy tổng số kết quả. generator=search KHÔNG trả searchinfo.totalhits
    // (đã kiểm chứng bằng curl) nên phải gọi thêm list=search với srlimit=1.
    const totalPromise = axios.get(apiBase, {
      params: {
        action: 'query', format: 'json', list: 'search',
        srsearch: searchText, srnamespace: 6, srlimit: 1, origin: '*',
      },
    }).then((res: any) => res?.query?.searchinfo?.totalhits || 0)

    // Bước 2: lấy 1 trang ảnh kèm kích thước + ảnh thu nhỏ 800px (thumburl).
    const pagePromise = axios.get(apiBase, {
      params: {
        action: 'query', format: 'json', generator: 'search',
        gsrsearch: searchText, gsrnamespace: 6,
        gsrlimit: pageSize, gsroffset: offset,
        prop: 'imageinfo', iiprop: 'url|size', iiurlwidth: 800, origin: '*',
      },
    }).then((res: any) => {
      if (res?.error) {
        throw new Error('Wikimedia Commons báo lỗi, thử lại sau')
      }
      const pages = Object.values(res?.query?.pages || {}) as any[]
      return pages
        .map((pageItem) => {
          const info = (pageItem.imageinfo && pageItem.imageinfo[0]) || {}
          // thumburl là ảnh thu nhỏ 800px để hiện lưới + chèn slide; ảnh gốc
          // nhỏ hơn 800px thì không có thumburl, dùng thẳng url gốc.
          return {
            width: info.width || 0,
            height: info.height || 0,
            src: info.thumburl || info.url || '',
          }
        })
        // Chỉ nhận file bitmap thật (jpg/png/webp); bỏ SVG/PDF/video.
        .filter((item) => item.src && item.width > 0 && item.height > 0
          && /\.(jpe?g|png|webp)(\?|$)/i.test(item.src))
        // Commons không có lọc theo tỉ lệ khung hình nên lọc ở client.
        // Ngưỡng 1.1: lệch dưới 10% vẫn tính là vuông.
        // Lưu ý: lọc sau khi lấy trang nên một trang có thể trả ít hơn
        // per_page — panel sẽ tải thêm trang sau khi người dùng cuộn.
        .filter((item) => {
          if (body.orientation === 'landscape') return item.width > item.height * 1.1
          if (body.orientation === 'portrait') return item.height > item.width * 1.1
          if (body.orientation === 'square') {
            return item.width <= item.height * 1.1 && item.height <= item.width * 1.1
          }
          return true // 'all' = không lọc
        })
    })

    return Promise.all([totalPromise, pagePromise])
      .then(([total, items]: [number, any[]]) => ({
        data: items.map((item, index) => ({
          id: (page - 1) * pageSize + index,
          width: item.width,
          height: item.height,
          src: item.src,
        })),
        total,
      }))
      .catch((err) => {
        if (err instanceof Error) throw err
        // Mọi lỗi mạng/API đều reject bằng Error tiếng Việt để panel hiện toast.
        throw new Error('Không kết nối được tới Wikimedia Commons, kiểm tra mạng rồi thử lại')
      })
  },

  AIPPT_Outline({
    content,
    language,
    model,
  }: AIPPTOutlinePayload): Promise<any> {
    const apiKey = requireApiKey()
    const prompt = buildOutlinePrompt(content, language)
    return geminiGenerateText(prompt, apiKey, model).then(textToStreamResponse)
  },

  AIPPT({
    content,
    language,
    style,
    model,
  }: AIPPTPayload): Promise<any> {
    const apiKey = requireApiKey()
    const prompt = buildSlidesPrompt(content, language, style)
    return geminiGenerateText(prompt, apiKey, model).then(textToStreamResponse)
  },

  AI_Writing({
    content,
    command,
  }: AIWritingPayload): Promise<any> {
    const apiKey = requireApiKey()
    const instruction = AI_WRITING_COMMANDS[command] || 'Viết lại đoạn văn sau cho hay hơn, giữ nguyên ý chính.'
    const prompt = `${instruction}\n\nĐoạn văn:\n${content}\n\nChỉ trả về đoạn văn đã viết lại, không thêm lời giải thích, tiêu đề hay dấu ngoặc. Viết bằng cùng ngôn ngữ với đoạn gốc.`
    return geminiGenerateText(prompt, apiKey, GEMINI_DEFAULT_MODEL).then(textToStreamResponse)
  },

  // Tạo ảnh AI bằng Gemini (Nano Banana): trả về data URL để chèn vào slide.
  generateImage({
    prompt,
    model,
    aspectRatio,
  }: GenerateImagePayload): Promise<string> {
    const apiKey = requireApiKey()
    if (!prompt || !prompt.trim()) return Promise.reject(new Error('Vui lòng nhập mô tả ảnh'))
    return geminiGenerateImage(prompt.trim(), apiKey, model, aspectRatio)
  },
}
