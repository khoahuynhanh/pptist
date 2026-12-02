import axios from './axios'

// export const SERVER_URL = 'http://localhost:5000'
export const SERVER_URL = (import.meta.env.MODE === 'development') ? '/api' : 'https://server.pptist.cn'

// --- Gemini AI: thay cho server demo đã chết của tác giả (server.pptist.cn) ---
// Key do user tự nhập trong hộp thoại AIPPT, chỉ lưu ở localStorage của trình duyệt.
export const GEMINI_API_KEY_STORAGE_KEY = 'pptist_gemini_api_key'
export const GEMINI_DEFAULT_MODEL = 'gemini-3.5-flash-lite'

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
- Gồm 4-6 chương, mỗi chương 2-4 mục, mỗi mục 2-4 ý chính.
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
- Mỗi slide "content" có 2-4 items, mỗi item gồm "title" ngắn và "text" diễn giải.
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

export default {
  getMockData(filename: string): Promise<any> {
    return axios.get(`./mocks/${filename}.json`)
  },

  // Tìm ảnh qua Openverse (api.openverse.org) — miễn phí, không cần key.
  // Server demo cũ của tác giả (server.pptist.cn) đã chết (403) nên chuyển sang đây.
  // Trả về đúng hình dạng UI đang dùng: { data: [{id, width, height, src}], total }.
  searchImage(body: ImageSearchPayload): Promise<any> {
    const pageSize = Math.min(body.per_page || 20, 50)
    const page = body.page || 1
    const params: Record<string, string | number> = {
      q: body.query,
      page_size: pageSize,
      page,
    }
    // Openverse dùng aspect_ratio: wide (ngang) / tall (dọc) / square (vuông)
    if (body.orientation === 'landscape') params.aspect_ratio = 'wide'
    else if (body.orientation === 'portrait') params.aspect_ratio = 'tall'
    else if (body.orientation === 'square') params.aspect_ratio = 'square'

    return axios.get('https://api.openverse.org/v1/images/', { params }).then((res: any) => {
      const results = (res.results || []).filter((item: any) => item.url)
      return {
        data: results.map((item: any, index: number) => ({
          id: (page - 1) * pageSize + index,
          width: item.width || 800,
          height: item.height || 600,
          src: item.url,
        })),
        total: res.result_count || 0,
      }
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
}
