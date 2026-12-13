import axios from './axios'
import { jsonrepair } from 'jsonrepair'
import { translateKeywordViToEn } from '@/utils/viEnKeywords'

// export const SERVER_URL = 'http://localhost:5000'
export const SERVER_URL = (import.meta.env.MODE === 'development') ? '/api' : 'https://server.pptist.cn'

// --- Gemini AI: thay cho server demo đã chết của tác giả (server.pptist.cn) ---
// Key do user tự nhập trong hộp thoại AIPPT, chỉ lưu ở localStorage của trình duyệt.
export const GEMINI_API_KEY_STORAGE_KEY = 'pptist_gemini_api_key'
export const GEMINI_DEFAULT_MODEL = 'gemini-3.5-flash-lite'
export const GEMINI_IMAGE_MODEL = 'gemini-2.5-flash-image'
export const GEMINI_IMAGE_PRO_MODEL = 'gemini-3-pro-image'

// --- Muse (Meta Model API): lựa chọn AI thứ hai, thay Gemini ---
// Key lấy ở dev.meta.ai (bắt đầu bằng LLM_), chỉ lưu ở localStorage.
// Meta tính phí theo token dùng, không có gói miễn phí như Gemini.
// API tương thích OpenAI: POST https://api.meta.ai/v1/chat/completions
// với header Authorization: Bearer <key>.
// Lưu ý: chưa chắc api.meta.ai cho gọi trực tiếp từ trình duyệt (CORS);
// nếu bị chặn, lỗi mạng sẽ báo rõ là có thể cần proxy/server.
export type AIProvider = 'free' | 'gemini' | 'muse'
export const AI_PROVIDER_STORAGE_KEY = 'pptist_ai_provider'
export const META_API_KEY_STORAGE_KEY = 'pptist_meta_api_key'
export const META_DEFAULT_MODEL = 'muse-spark-1.3'
export const META_API_BASE = 'https://api.meta.ai/v1'

export const getAIProvider = (): AIProvider => {
  try {
    const saved = localStorage.getItem(AI_PROVIDER_STORAGE_KEY)
    if (saved === 'muse' || saved === 'gemini' || saved === 'free') return saved
    return 'free'
  }
  catch {
    return 'free'
  }
}

export const setAIProvider = (provider: AIProvider): void => {
  try {
    localStorage.setItem(AI_PROVIDER_STORAGE_KEY, provider)
  }
  catch {
    // Bỏ qua lỗi localStorage (VD: trình duyệt chặn ghi)
  }
}

export const getTextProviderName = (): string => getAIProvider() === 'muse' ? 'Muse' : getAIProvider() === 'free' ? 'AI miễn phí' : 'Gemini'

export const getMetaApiKey = (): string => {
  try {
    return localStorage.getItem(META_API_KEY_STORAGE_KEY) || ''
  }
  catch {
    return ''
  }
}

export const setMetaApiKey = (key: string): void => {
  try {
    if (key && key.trim()) localStorage.setItem(META_API_KEY_STORAGE_KEY, key.trim())
    else localStorage.removeItem(META_API_KEY_STORAGE_KEY)
  }
  catch {
    // Bỏ qua lỗi localStorage (VD: trình duyệt chặn ghi)
  }
}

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

// Model quá tải (HTTP 503, status UNAVAILABLE): Gemini trả message kiểu
// "This model is currently experiencing high demand..." — lỗi nhất thời,
// thử lại sau ít phút thường được.
const isGeminiOverloaded = (status: number, msg: string): boolean =>
  status === 503 || /UNAVAILABLE|overload|high demand/i.test(msg)

// Gọi Gemini API (generateContent, chờ full text) rồi bọc kết quả thành
// Response dạng stream, để code cũ (đọc stream từng chunk) chạy y như trước.
const geminiGenerateText = async (
  prompt: string,
  apiKey: string,
  model: string,
  opts: { systemInstruction?: string; temperature?: number } = {},
): Promise<string> => {
  // Model quá tải (503) thì thử lại tối đa 1 lần sau 3 giây: lỗi quá tải
  // của Gemini thường chỉ nhất thời, thử lại là chạy. Mỗi lần thử có
  // timeout riêng 90s, tránh request treo khiến màn hình quay mãi không báo lỗi.
  for (let attempt = 1; attempt <= 2; attempt++) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 90000)
    let res: Response
    try {
      res = await fetch(`${GEMINI_API_BASE}/${model}:generateContent?key=${encodeURIComponent(apiKey)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          // systemInstruction: "sổ tay vận hành" của model — Gemini ưu tiên
          // nó hơn prompt thường nên vai trò + hợp đồng output + ràng buộc
          // cứng đặt ở đây, không nhồi hết vào prompt người dùng.
          ...(opts.systemInstruction ? { systemInstruction: { parts: [{ text: opts.systemInstruction }] } } : {}),
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { temperature: opts.temperature ?? 0.7 },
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
    if (res.ok) {
      const parts = data?.candidates?.[0]?.content?.parts || []
      const text = parts.map((p: any) => p.text || '').join('')
      if (!text.trim()) throw new Error('Gemini không trả về nội dung, vui lòng thử lại')
      return text
    }

    const msg = data?.error?.message || `Gemini API lỗi HTTP ${res.status}`
    if (isGeminiOverloaded(res.status, msg) && attempt < 2) {
      await new Promise(resolve => setTimeout(resolve, 3000))
      continue
    }
    // Lỗi text của Gemini dịch sang tiếng Việt dễ hiểu (kể cả message
    // nguyên văn tiếng Anh của Google) để toast không hiện tiếng Anh.
    throw new Error(mapGeminiTextError({ message: msg }))
  }
  throw new Error('Gọi Gemini thất bại, vui lòng thử lại')
}

// Model quá tải: Meta trả 503 hoặc message kiểu "overloaded".
const isMetaOverloaded = (status: number, msg: string): boolean =>
  status === 503 || /overload|high demand|UNAVAILABLE/i.test(msg)

// Dịch lỗi của Meta Model API sang tiếng Việt dễ hiểu. status 0 = lỗi
// mạng/fetch (VD: CORS bị chặn, mất mạng) — fetch không trả HTTP status.
const mapMetaTextError = (status: number, msg: string): string => {
  if (status === 0) return 'Không gọi được tới Meta API từ trình duyệt (có thể bị chặn CORS hoặc mất mạng) — thử lại sau, hoặc cần thêm proxy/server mới dùng được Muse'
  if (status === 401 || status === 403 || /invalid.*key|unauthorized|incorrect api key/i.test(msg)) return 'Key Muse (Meta) không đúng hoặc hết quyền — kiểm tra lại key'
  if (status === 429 || /rate limit|quota/i.test(msg)) return 'Đã hết lượt dùng Meta API — thử lại sau'
  if (status === 503 || /overload|high demand|UNAVAILABLE/i.test(msg)) return 'Model Muse đang quá tải, vui lòng thử lại sau ít phút'
  if (status === 404 || /not found/i.test(msg)) return 'Mô hình Muse không khả dụng với key này'
  return msg || 'Gọi Muse thất bại, vui lòng thử lại'
}

// Gọi Muse qua Meta Model API (tương thích OpenAI chat completions).
// Trả về text thuần như geminiGenerateText để các hàm AIPPT dùng chung.
// Model quá tải (503) thì thử lại tối đa 1 lần sau 3 giây, giống Gemini.
// Lỗi mạng/fetch (kể cả CORS bị chặn) thì fetch ném TypeError — dịch
// thành thông báo tiếng Việt nói rõ khả năng bị chặn từ trình duyệt.
const metaGenerateText = async (
  prompt: string,
  apiKey: string,
  model: string,
  opts: { systemInstruction?: string; temperature?: number } = {},
): Promise<string> => {
  for (let attempt = 1; attempt <= 2; attempt++) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 90000)
    let res: Response
    try {
      res = await fetch(`${META_API_BASE}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          messages: [
            ...(opts.systemInstruction ? [{ role: 'system', content: opts.systemInstruction }] : []),
            { role: 'user', content: prompt },
          ],
          temperature: opts.temperature ?? 0.7,
        }),
        signal: controller.signal,
      })
    }
    catch (err: any) {
      if (err?.name === 'AbortError') throw new Error('Muse phản hồi chậm (hơn 90 giây), vui lòng thử lại')
      throw new Error(mapMetaTextError(0, ''))
    }
    finally {
      clearTimeout(timer)
    }

    const data = await res.json().catch(() => null)
    if (res.ok) {
      const text = data?.choices?.[0]?.message?.content || ''
      if (!text.trim()) throw new Error('Muse không trả về nội dung, vui lòng thử lại')
      return text
    }

    const msg = data?.error?.message || ''
    if (isMetaOverloaded(res.status, msg) && attempt < 2) {
      await new Promise(resolve => setTimeout(resolve, 3000))
      continue
    }
    throw new Error(mapMetaTextError(res.status, msg))
  }
  throw new Error('Gọi Muse thất bại, vui lòng thử lại')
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

// Dịch hàng loạt đoạn text slide qua Gemini, trả về đúng JSON map key -> bản dịch.
// texts: {"0": "đoạn gốc", ...} — key giữ nguyên, value là bản dịch.
export const geminiTranslateTexts = async (
  texts: Record<string, string>,
  fromLang: string,
  toLang: string,
  apiKey: string,
): Promise<Record<string, string>> => {
  const keys = Object.keys(texts)
  if (!keys.length) return {}

  const systemInstruction = `Bạn là dịch giả chuyên nghiệp dịch nội dung slide thuyết trình.
# Hợp đồng output
- Chỉ trả về MỘT JSON object duy nhất, đúng các key đã cho, không thêm key, không bớt key, không thêm text ngoài JSON, không bọc code block.
- Mỗi value là bản dịch của đoạn text tương ứng, giữ đúng 1 đoạn (không tách thêm đoạn mới, không gộp 2 đoạn).
# Ràng buộc cứng
- Dịch tự nhiên, ngắn gọn, phù hợp văn phong slide thuyết trình.
- Giữ nguyên tên riêng, tên thương hiệu/công ty (VD SORIMACHI, Genki, FirstPenguin), số, ngày tháng, URL, địa chỉ email.
- Không bịa thêm nội dung, không giải thích, không thêm chú thích.`

  const prompt = `Dịch các đoạn text sau từ ${fromLang} sang ${toLang}. Chỉ trả về JSON object với đúng các key đã cho, không thêm text ngoài JSON, không bọc code block:\n${JSON.stringify(texts)}`

  const raw = await geminiGenerateText(prompt, apiKey, GEMINI_DEFAULT_MODEL, { systemInstruction, temperature: 0.3 })
  const cleaned = raw.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim()
  try {
    const parsed = JSON.parse(cleaned)
    if (parsed && typeof parsed === 'object') return parsed as Record<string, string>
    throw new Error('Gemini trả về JSON không đúng định dạng')
  }
  catch {
    const parsed = JSON.parse(jsonrepair(cleaned))
    if (parsed && typeof parsed === 'object') return parsed as Record<string, string>
    throw new Error('Gemini trả về JSON không đúng định dạng, vui lòng thử lại')
  }
}

// Phân tích ảnh bằng Gemini vision: gửi prompt text + ảnh (base64) rồi trả
// về text (thường là JSON layout cho tính năng Ảnh → Layout). Model mặc định
// đã chứng minh đọc được ảnh (multimodal).
export const geminiAnalyzeImage = async (
  imageBase64: string,
  mimeType: string,
  prompt: string,
  apiKey: string,
  opts: { systemInstruction?: string; temperature?: number } = {},
): Promise<string> => {
  // Timeout 90s: tránh trường hợp request treo khiến màn hình quay mãi không báo lỗi.
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 90000)
  let res: Response
  try {
    res = await fetch(`${GEMINI_API_BASE}/${GEMINI_DEFAULT_MODEL}:generateContent?key=${encodeURIComponent(apiKey)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...(opts.systemInstruction ? { systemInstruction: { parts: [{ text: opts.systemInstruction }] } } : {}),
        contents: [{ parts: [
          { text: prompt },
          { inlineData: { mimeType, data: imageBase64 } },
        ] }],
        generationConfig: { temperature: opts.temperature ?? 0.2 },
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

// Dịch lỗi text của Gemini sang tiếng Việt dễ hiểu.
export const mapGeminiTextError = (err: any): string => {
  const msg = (err?.message || '').toString()
  if (/API key not valid|API_KEY_INVALID|401|403/i.test(msg)) return 'Key Gemini không đúng hoặc hết quyền — kiểm tra lại key'
  if (/quota|429|RESOURCE_EXHAUSTED/i.test(msg)) return 'Đã hết lượt dùng miễn phí (quota) — thử lại sau'
  if (/503|UNAVAILABLE|overload|high demand/i.test(msg)) return 'Model AI đang quá tải, vui lòng thử lại sau ít phút'
  if (/404|not found|NOT_FOUND/i.test(msg)) return 'Mô hình dịch không khả dụng với key này'
  if (/quá lâu|timeout|AbortError/i.test(msg)) return 'Gemini phản hồi quá lâu, vui lòng thử lại'
  return msg || 'Gọi Gemini thất bại, vui lòng thử lại'
}


// --- AI miễn phí không cần key (Pollinations Classic API) ---
// POST https://text.pollinations.ai/openai tương thích OpenAI, không cần
// đăng ký/key. Giới hạn phía dịch vụ: lượt dùng theo IP, prompt tối đa
// khoảng 16.000 ký tự và câu trả lời bị giới hạn độ dài, nên prompt dài
// được cắt gọn và dàn ý dùng bản rút gọn (xem buildOutlinePrompt).
const POLLINATIONS_API_URL = 'https://text.pollinations.ai/openai'
export const FREE_DEFAULT_MODEL = 'pollinations-free'

const pollinationsGenerateText = async (
  prompt: string,
  opts: { systemInstruction?: string; temperature?: number } = {},
): Promise<string> => {
  const system = opts.systemInstruction || ''
  const budget = 15000 - system.length
  const trimmedPrompt = prompt.length > budget
    ? prompt.slice(0, Math.floor(budget * 0.7)) + '\n...[đã cắt bớt cho AI miễn phí]...\n' + prompt.slice(-Math.floor(budget * 0.3))
    : prompt
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 120000)
  let res: Response
  try {
    res = await fetch(POLLINATIONS_API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messages: [
          ...(system ? [{ role: 'system', content: system }] : []),
          { role: 'user', content: trimmedPrompt },
        ],
        temperature: opts.temperature ?? 0.7,
      }),
      signal: controller.signal,
    })
  }
  catch (err: any) {
    if (err?.name === 'AbortError') throw new Error('AI miễn phí phản hồi quá lâu (hơn 120 giây), vui lòng thử lại')
    throw new Error('Không gọi được AI miễn phí (mất mạng hoặc dịch vụ tạm ngưng) — thử lại sau, hoặc chọn Gemini/Muse trong Cài đặt')
  }
  finally {
    clearTimeout(timer)
  }
  const data = await res.json().catch(() => null)
  if (!res.ok) {
    if (res.status === 402 || res.status === 429) throw new Error('AI miễn phí đã hết lượt dùng tạm thời — đợi ít phút rồi thử lại, hoặc nhập key Gemini trong Cài đặt để dùng tiếp')
    throw new Error(data?.error?.message || `AI miễn phí lỗi HTTP ${res.status}, vui lòng thử lại`)
  }
  const text = data?.choices?.[0]?.message?.content || ''
  if (!text.trim()) throw new Error('AI miễn phí không trả về nội dung, vui lòng thử lại')
  return text
}

const requireApiKey = (): string => {
  const key = getGeminiApiKey()
  if (!key) throw new Error('Chưa nhập key Gemini. Mở menu ☰ → AIPPT để nhập key.')
  return key
}

// Key của nhà cung cấp AI đang chọn (Gemini mặc định, Muse nếu đã chọn).
export const getTextProviderKey = (): string => getAIProvider() === 'free' ? 'free' : getAIProvider() === 'muse' ? getMetaApiKey() : getGeminiApiKey()

// Thông báo khi chưa nhập key của nhà cung cấp đang chọn.
export const getMissingTextKeyMessage = (): string => getAIProvider() === 'muse'
  ? 'Chưa nhập key Muse (Meta) — bấm nút Cài đặt (bánh răng) trên thanh công cụ để nhập key'
  : 'Chưa nhập key Gemini — bấm nút Cài đặt (bánh răng) trên thanh công cụ để nhập key'

// Thông báo chung khi gọi AI sinh chữ thất bại, theo nhà cung cấp đang chọn.
export const getTextGenFailedMessage = (): string => getAIProvider() === 'muse'
  ? 'Gọi Muse thất bại, vui lòng thử lại'
  : getAIProvider() === 'free'
    ? 'Gọi AI miễn phí thất bại, vui lòng thử lại'
    : 'Gọi Gemini thất bại, vui lòng thử lại'

// Sinh chữ bằng nhà cung cấp đang chọn. Muse luôn dùng model mặc định
// muse-spark-1.3 (model Gemini trong settings không gọi được qua Meta API).
// Dịch, phân tích ảnh và tạo ảnh vẫn chỉ chạy Gemini (dùng requireApiKey
// và geminiGenerateText/geminiAnalyzeImage/geminiGenerateImage trực tiếp).
const generateText = (
  prompt: string,
  model: string,
  opts: { systemInstruction?: string; temperature?: number } = {},
): Promise<string> => {
  if (getAIProvider() === 'free') {
    return pollinationsGenerateText(prompt, opts)
  }
  if (getAIProvider() === 'muse') {
    const key = getMetaApiKey()
    if (!key) throw new Error('Chưa nhập key Muse (Meta). Mở menu ☰ → Cài đặt để nhập key.')
    return metaGenerateText(prompt, key, META_DEFAULT_MODEL, opts)
  }
  const key = getGeminiApiKey()
  if (!key) throw new Error('Chưa nhập key Gemini. Mở menu ☰ → AIPPT để nhập key.')
  return geminiGenerateText(prompt, key, model, opts)
}

// System instruction cho AIPPT (theo mẫu 7 mục của agent tạo slide dùng
// trong production: vai trò -> hợp đồng output -> ràng buộc cứng -> cách
// suy luận -> xử lý lỗi; ví dụ mẫu nằm trong từng prompt bước).
// Đặt ở systemInstruction của Gemini để model ưu tiên hơn prompt thường.
const AIPPT_SYSTEM_PROMPT = `# Vai trò
Bạn là chuyên gia thiết kế bài thuyết trình. Nhiệm vụ duy nhất của bạn là biến một chủ đề thành dàn ý rồi thành nội dung slide hoàn chỉnh, đúng định dạng máy đọc được. Bạn không trò chuyện, không giải thích, không viết văn xuôi ngoài định dạng đã giao.

# Hợp đồng output
- Bước dàn ý: chỉ trả markdown theo đúng cấu trúc đã cho, không bọc code block.
- Bước slide: chỉ trả các dòng JSON (JSONL), mỗi dòng là một JSON object hoàn chỉnh trên MỘT dòng, không bọc code block, không thêm text ngoài JSON.

# Ràng buộc cứng
- Viết TOÀN BỘ nội dung bằng đúng ngôn ngữ đã chỉ định.
- Không bịa số liệu, ngày tháng, tên riêng hay trích dẫn mà dàn ý/chủ đề không có.
- Không dùng câu đệm rỗng ("Như chúng ta đã biết", "Trong slide này", "Tóm lại") và không lặp lại tiêu đề trong phần diễn giải.
- Giữ nguyên các con số (5, 10, 2025...) — không viết số thành chữ.
- Mọi mục trong dàn ý đều phải có slide tương ứng, đúng thứ tự, không bỏ, không gộp, không thêm mục mới.

# Cách suy luận
Trước khi viết, xác định: bài này nói với ai, muốn người nghe làm gì sau khi nghe xong. Sắp xếp chương theo mạch: mở đầu thu hút -> vấn đề/bối cảnh -> nội dung chính -> hành động/kết luận. Mỗi ý trong slide phải là một khẳng định cụ thể, có thể kiểm chứng bằng ví dụ hoặc con số.

# Thiết kế đẹp như NotebookLM/Gemini
- Mỗi slide một thông điệp chính, tiêu đề là khẳng định mạnh, chữ ít, ý lớn.
- Ưu tiên số liệu, ví dụ, so sánh trước/sau, quy trình 3 bước, câu hỏi mở đầu.
- Nội dung phải giàu hình ảnh trong đầu người nghe: màu sắc, hình ảnh, biểu đồ được gợi ý qua từ ngữ cụ thể.
- Không nhồi chữ; mỗi slide tối đa 4 ý, mỗi ý dưới 16 từ.

# Xử lý lỗi
- Chủ đề mơ hồ: vẫn tạo bài với cách hiểu hợp lý nhất, không hỏi lại, không từ chối.
- Không đủ thông tin chi tiết: viết ở mức tổng quát nhưng cụ thể, không bịa chi tiết giả.`

const buildOutlinePrompt = (content: string, language: string): string => {
  const langName = LANGUAGE_NAMES[language] || language
  return `Hãy lập dàn ý cho bài thuyết trình với chủ đề: "${content}".
Viết TOÀN BỘ nội dung bằng ${langName}.
Chỉ trả về dàn ý dạng markdown, đúng cấu trúc sau, KHÔNG thêm lời giải thích, KHÔNG bọc trong code block:
# {Tiêu đề bài thuyết trình}
## {Tên chương 1}
### {Tên mục 1.1}
- {Ý chính ngắn gọn}
- {Ý chính ngắn gọn}
### {Tên mục 1.2}
- {Ý chính ngắn gọn}
## {Tên chương 2}
...
Quy tắc dàn ý:
- Mạch bài: mở đầu thu hút -> vấn đề/bối cảnh -> nội dung chính -> hành động/kết luận.
- Gồm ${getAIProvider() === 'free' ? '3 chương, mỗi chương 2 mục, mỗi mục 2-3 ý chính' : '4-5 chương, mỗi chương 2-3 mục, mỗi mục 2-4 ý chính'}.
- Tiêu đề bài và tên chương/mục ngắn gọn (dưới 12 từ), cụ thể và có quan điểm — tránh tên chung chung kiểu "Giới thiệu chung", "Tổng quan", "Kết luận".
- Mỗi ý chính là một câu ngắn (dưới 20 từ), diễn đạt một khẳng định cụ thể, không phải câu đệm.`
}

// Lập dàn ý từ văn bản dài người dùng dán vào (bài viết, tài liệu, ghi
// chú): đọc kỹ văn bản, rút ý chính rồi xếp thành dàn ý đúng cấu trúc
// như lập dàn ý từ chủ đề. Chỉ dùng thông tin có trong văn bản, không
// bịa thêm số liệu hay chi tiết.
const buildOutlineFromTextPrompt = (content: string, language: string): string => {
  const langName = LANGUAGE_NAMES[language] || language
  return `Đọc kỹ văn bản dưới đây, rút ra ý chính rồi lập dàn ý cho bài thuyết trình.
Viết TOÀN BỘ nội dung bằng ${langName}.
Chỉ trả về dàn ý dạng markdown, đúng cấu trúc sau, KHÔNG thêm lời giải thích, KHÔNG bọc trong code block:
# {Tiêu đề bài thuyết trình}
## {Tên chương 1}
### {Tên mục 1.1}
- {Ý chính ngắn gọn}
- {Ý chính ngắn gọn}
### {Tên mục 1.2}
- {Ý chính ngắn gọn}
## {Tên chương 2}
...
Quy tắc dàn ý:
- Mạch bài: mở đầu thu hút -> vấn đề/bối cảnh -> nội dung chính -> hành động/kết luận.
- Gồm ${getAIProvider() === 'free' ? '3 chương, mỗi chương 2 mục, mỗi mục 2-3 ý chính' : '4-5 chương, mỗi chương 2-3 mục, mỗi mục 2-4 ý chính'}.
- Tiêu đề bài và tên chương/mục ngắn gọn (dưới 12 từ), cụ thể và có quan điểm — tránh tên chung chung kiểu "Giới thiệu chung", "Tổng quan", "Kết luận".
- Mỗi ý chính là một câu ngắn (dưới 20 từ), diễn đạt một khẳng định cụ thể, không phải câu đệm.
- Chỉ dùng thông tin có trong văn bản dưới đây, không bịa thêm số liệu, ngày tháng, tên riêng hay trích dẫn.

VĂN BẢN:
${content}`
}

const buildSlidesPrompt = (outline: string, language: string, style: string): string => {
  const langName = LANGUAGE_NAMES[language] || language
  const styleName = STYLE_NAMES[style] || style
  return `Dựa vào dàn ý markdown dưới đây, hãy tạo nội dung các slide.
Phong cách: ${styleName}. Viết TOÀN BỘ nội dung bằng ${langName}.

DÀN Ý:
${outline}

Yêu cầu định dạng — CHỈ trả về các dòng JSON (JSONL), mỗi dòng là một JSON object hoàn chỉnh nằm trên MỘT dòng duy nhất (không xuống dòng trong object), KHÔNG thêm lời giải thích, KHÔNG bọc trong code block, KHÔNG thêm text ngoài JSON:
- Dòng 1 (trang bìa): {"type":"cover","data":{"title":"<tiêu đề bài>","text":"<1-2 câu giới thiệu ngắn>"}}
- Dòng 2 (mục lục): {"type":"contents","data":{"items":["<tên chương 1>","<tên chương 2>",...]}}
- Với mỗi chương: một dòng {"type":"transition","data":{"title":"<tên chương>","text":"<1 câu giới thiệu chương>"}} rồi với mỗi mục trong chương đó, một dòng {"type":"content","data":{"title":"<tên mục>","items":[{"title":"<tiêu đề ý, 2-6 từ>","text":"<1-2 câu diễn giải, dưới 30 từ>"}, ...]}}
- Dòng cuối: {"type":"end"}

Ví dụ mẫu (làm đúng theo hình dạng này):
{"type":"cover","data":{"title":"Uống đủ nước mỗi ngày","text":"Nước chiếm 60% cơ thể — uống đúng cách giúp tỉnh táo, khỏe da và làm việc hiệu quả hơn."}}
{"type":"contents","data":{"items":["Vì sao cơ thể cần nước","Uống bao nhiêu là đủ","Thói quen uống nước đúng cách"]}}
{"type":"transition","data":{"title":"Vì sao cơ thể cần nước","text":"Nước tham gia vào gần như mọi hoạt động sống của cơ thể."}}
{"type":"content","data":{"title":"Nước làm gì trong cơ thể","items":[{"title":"Vận chuyển dinh dưỡng","text":"Nước đưa vitamin và khoáng chất đến tế bào, đồng thời mang chất thải ra ngoài qua thận."},{"title":"Điều hòa thân nhiệt","text":"Khi trời nóng, cơ thể toát mồ hôi để hạ nhiệt — mất nước khiến thân nhiệt tăng nhanh."},{"title":"Bảo vệ khớp và não","text":"Dịch khớp cần nước để bôi trơn, não mất 2% nước đã giảm rõ khả năng tập trung."}]}}
{"type":"end"}

Quy tắc nội dung:
- Mỗi slide "content" có 2-4 items; mỗi item BẮT BUỘC có đủ cả "title" (2-6 từ) và "text" (1-2 câu diễn giải, dưới 30 từ) — không được bỏ trống "text", không được chỉ có "title".
- "title" của item là một khẳng định/kết luận cụ thể (VD "Nước đưa vitamin đến tế bào"), không phải nhãn chung chung (VD "Lợi ích", "Giới thiệu").
- "text" diễn giải bằng câu đầy đủ, có ví dụ hoặc con số cụ thể; không lặp lại "title", không dùng câu đệm rỗng.
- Mỗi mục trong dàn ý phải có đúng MỘT dòng "content" tương ứng, đúng thứ tự — không bỏ mục nào, không gộp 2 mục vào 1 slide, không thêm mục mới.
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

interface AIPPTOutlineFromTextPayload {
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

interface AIRemarkPayload {
  content: string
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
      timeout: 15000,
    }).then((res: any) => res?.query?.searchinfo?.totalhits || 0)

    // Bước 2: lấy 1 trang ảnh kèm kích thước + ảnh thu nhỏ 800px (thumburl).
    const pagePromise = axios.get(apiBase, {
      params: {
        action: 'query', format: 'json', generator: 'search',
        gsrsearch: searchText, gsrnamespace: 6,
        gsrlimit: pageSize, gsroffset: offset,
        prop: 'imageinfo', iiprop: 'url|size', iiurlwidth: 800, origin: '*',
      },
      timeout: 15000,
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
    const prompt = buildOutlinePrompt(content, language)
    return generateText(prompt, model, { systemInstruction: AIPPT_SYSTEM_PROMPT, temperature: 0.7 }).then(textToStreamResponse)
  },

  // Lập dàn ý từ văn bản dài dán vào: cắt tối đa 15000 ký tự để prompt
  // không quá dài, rồi rút thành dàn ý bằng cùng cấu trúc như từ chủ đề.
  AIPPT_OutlineFromText({
    content,
    language,
    model,
  }: AIPPTOutlineFromTextPayload): Promise<any> {
    const prompt = buildOutlineFromTextPrompt(content.slice(0, 15000), language)
    return generateText(prompt, model, { systemInstruction: AIPPT_SYSTEM_PROMPT, temperature: 0.7 }).then(textToStreamResponse)
  },

  AIPPT({
    content,
    language,
    style,
    model,
  }: AIPPTPayload): Promise<any> {
    const prompt = buildSlidesPrompt(content, language, style)
    return generateText(prompt, model, { systemInstruction: AIPPT_SYSTEM_PROMPT, temperature: 0.4 }).then(textToStreamResponse)
  },

  AI_Writing({
    content,
    command,
  }: AIWritingPayload): Promise<any> {
    const instruction = AI_WRITING_COMMANDS[command] || 'Viết lại đoạn văn sau cho hay hơn, giữ nguyên ý chính.'
    const prompt = `${instruction}\n\nĐoạn văn:\n${content}\n\nChỉ trả về đoạn văn đã viết lại, không thêm lời giải thích, tiêu đề hay dấu ngoặc. Viết bằng cùng ngôn ngữ với đoạn gốc.`
    return generateText(prompt, GEMINI_DEFAULT_MODEL).then(textToStreamResponse)
  },

  // Viết ghi chú thuyết trình bằng AI: từ nội dung chữ trên slide, sinh
  // 3-5 ý ngắn để người thuyết trình nói, mỗi ý một dòng. Chỉ dùng thông
  // tin có trong nội dung slide, không bịa thêm.
  AI_Remark({
    content,
  }: AIRemarkPayload): Promise<any> {
    const prompt = `Bạn là người viết ghi chú thuyết trình. Dựa vào nội dung slide dưới đây, viết ghi chú cho người thuyết trình: 3-5 ý ngắn, mỗi ý một dòng, diễn đạt bằng lời tự nhiên như đang nói trước khán giả, chỉ dùng thông tin có trong nội dung slide, không bịa thêm số liệu hay chi tiết.\n\nNội dung slide:\n${content}\n\nChỉ trả về các ý ghi chú, mỗi ý một dòng, không thêm tiêu đề, lời giải thích hay dấu ngoặc. Viết bằng cùng ngôn ngữ với nội dung slide.`
    return generateText(prompt, GEMINI_DEFAULT_MODEL, { temperature: 0.5 }).then(textToStreamResponse)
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
