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
  opts: { systemInstruction?: string; temperature?: number } = {},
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

// Ảnh → Mẫu sạch: trích xuất NỘI DUNG slide thành JSON có cấu trúc.
// KHÁC với Ảnh → Layout (hỏi tọa độ/kích thước để tách layer — Gemini
// đoán tọa độ khác nhau mỗi lần chạy nên vỡ layout 3 lần): prompt này
// TUYỆT ĐỐI KHÔNG hỏi tọa độ/kích thước/vị trí, chỉ hỏi nội dung chữ
// (tiêu đề, mục, bước, thành viên, footer). Bố cục do code tính sẵn
// (xem utils/templateRebuild) nên không thể lệch. Ngoại lệ duy nhất:
// photoHint — hộp ÁNG CHỪNG quanh mặt thành viên, chỉ dùng để cắt avatar
// (cắt lệch ít vẫn chấp nhận được), không dùng dựng bố cục.
export const buildExtractContentPrompt = (): string => `You are an expert slide-content extractor. The image provided shows ONE presentation slide. Return ONLY ONE JSON object, no text outside JSON, no code block fences.
# Task
Read the slide and extract its CONTENT as structured data. Do NOT report any coordinates, sizes, positions, or boxes for layout — only the text content and the structure below.
# Rules
- Copy ALL visible text verbatim, in its original language (Vietnamese and Japanese alike). Do not translate, summarize, invent, or omit text — including small footer text and page numbers.
- header: the small line at the very top of the slide (team name, project name, logo text, e.g. "GENKI team - AI Genki Automation"). It is NOT the main title — never put the top line into "title".
- title: the main heading of the slide — the largest heading text, usually below the top line and above the body content (e.g. "Tong quan du an").
- subtitle: a short subtitle under the title, if there is one; otherwise omit.
- sections: the main content blocks of the slide, in reading order (top to bottom, left to right). Each has heading (the section heading), label (a short tag/chip text that belongs to the section, often inside a small colored chip — e.g. "Tong quan" from a chip that reads "Tong quan" in brackets; strip any brackets; otherwise omit), body (the paragraph text of the section, full text). If the chip text is the section's only heading-like text, put it in label and omit heading.
- stepsTitle: the heading above the workflow steps, if there is one; otherwise omit.
- steps: if the slide shows a workflow/process with numbered or arrow-connected stages, list each stage title in order. Otherwise an empty list.
- membersTitle: the heading above the team member cards, if there is one (e.g. "Thanh vien nhom"); otherwise omit.
- members: if the slide shows team members, list each person with name and role (the text under the name). Otherwise an empty list. For each member, if their portrait photo is clearly visible, include photoHint: a ROUGH box {"x":0,"y":0,"w":100,"h":100} in 0-1000 coordinates relative to the whole image, covering just the face/head — approximate is fine, it is only used to crop a small avatar. If no clear portrait, omit photoHint.
- footer: the small copyright/footer line at the bottom, if any; otherwise omit.
- pageNumber: the page/slide number text, if visible; otherwise omit.
- illustration: one short phrase describing the main illustration or photo on the slide (e.g. "robot + laptop", "team photo outdoors"), or "" if there is none. Do NOT give its position or size.
# JSON shape
{
  "header": "...",
  "title": "...",
  "subtitle": "...",
  "sections": [{"heading": "...", "label": "...", "body": "..."}],
  "stepsTitle": "...",
  "steps": [{"title": "..."}],
  "membersTitle": "...",
  "members": [{"name": "...", "role": "...", "photoHint": {"x": 0, "y": 0, "w": 100, "h": 100}}],
  "footer": "...",
  "pageNumber": "1",
  "illustration": "robot + laptop"
}
# Field notes
- Omit optional fields instead of inventing values.
- Do not merge two different sections into one; keep each section's body separate.
- Keep numbers, brand names (SORIMACHI, Genki, FirstPenguin) and dates exactly as shown.`

const EXTRACT_SYSTEM_INSTRUCTION = 'Bạn là chuyên gia trích xuất nội dung slide. Chỉ trả về đúng một JSON object, không thêm chữ ngoài JSON, không bọc code block.'

// Trích xuất nội dung slide từ ảnh (Ảnh → Mẫu sạch): dùng chung
// geminiAnalyzeImage (vision) với prompt chỉ hỏi nội dung, không hỏi tọa độ.
export const geminiExtractSlideContent = async (
  imageBase64: string,
  mimeType: string,
  apiKey: string,
): Promise<string> => geminiAnalyzeImage(
  imageBase64,
  mimeType,
  buildExtractContentPrompt(),
  apiKey,
  { systemInstruction: EXTRACT_SYSTEM_INSTRUCTION, temperature: 0.2 },
)

// Dịch lỗi text của Gemini sang tiếng Việt dễ hiểu.
export const mapGeminiTextError = (err: any): string => {
  const msg = (err?.message || '').toString()
  if (/API key not valid|API_KEY_INVALID|401|403/i.test(msg)) return 'Key Gemini không đúng hoặc hết quyền — kiểm tra lại key'
  if (/quota|429|RESOURCE_EXHAUSTED/i.test(msg)) return 'Đã hết lượt dùng miễn phí (quota) — thử lại sau'
  if (/404|not found|NOT_FOUND/i.test(msg)) return 'Mô hình dịch không khả dụng với key này'
  if (/quá lâu|timeout|AbortError/i.test(msg)) return 'Gemini phản hồi quá lâu, vui lòng thử lại'
  return msg || 'Gọi Gemini thất bại, vui lòng thử lại'
}

const requireApiKey = (): string => {
  const key = getGeminiApiKey()
  if (!key) throw new Error('Chưa nhập key Gemini. Mở menu ☰ → AIPPT để nhập key.')
  return key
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
- Gồm 4-5 chương, mỗi chương 2-3 mục, mỗi mục 2-4 ý chính.
- Tiêu đề bài và tên chương/mục ngắn gọn (dưới 12 từ), cụ thể và có quan điểm — tránh tên chung chung kiểu "Giới thiệu chung", "Tổng quan", "Kết luận".
- Mỗi ý chính là một câu ngắn (dưới 20 từ), diễn đạt một khẳng định cụ thể, không phải câu đệm.`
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
    return geminiGenerateText(prompt, apiKey, model, { systemInstruction: AIPPT_SYSTEM_PROMPT, temperature: 0.7 }).then(textToStreamResponse)
  },

  AIPPT({
    content,
    language,
    style,
    model,
  }: AIPPTPayload): Promise<any> {
    const apiKey = requireApiKey()
    const prompt = buildSlidesPrompt(content, language, style)
    return geminiGenerateText(prompt, apiKey, model, { systemInstruction: AIPPT_SYSTEM_PROMPT, temperature: 0.4 }).then(textToStreamResponse)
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
