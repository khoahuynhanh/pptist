// Text dummy: sinh chữ giả chất lượng cao cho Tiếng Việt (VI) và Tiếng Nhật (JA).
// Sinh LOCAL hoàn toàn (không gọi Gemini): đúng số lượng tuyệt đối và đúng tỷ
// lệ chữ Nhật chỉ làm chắc được bằng code; Gemini không giữ được cả hai và tốn quota.
import { getViVocab, VI_FRAMES } from './dummyText/vi'
import { getJaVocab, JA_FRAMES, JA_KANJI_HIRAGANA_SWAPS, JA_KATAKANA_KANJI_SWAPS, JA_KATAKANA_WORDS } from './dummyText/ja'

export type DummyLang = 'vi' | 'ja'
export type DummyCountMode = 'sentences' | 'chars'

export interface GenerateDummyTextOptions {
  lang: DummyLang
  topic: string
  mode: DummyCountMode
  count: number
}

export interface ScriptRatio {
  kanji: number
  hiragana: number
  katakana: number
  total: number
  kanjiPct: number
  hiraganaPct: number
  katakanaPct: number
}

// Dải tỷ lệ chấp nhận cho tiếng Nhật (theo spec user: Kanji 30–40%,
// Hiragana 50–60%, Katakana 10%).
export const JA_RATIO_RANGES = {
  kanji: [30, 40],
  hiragana: [50, 60],
  katakana: [8, 12],
}

const pick = <T>(arr: T[]): T => arr[Math.floor(Math.random() * arr.length)]

const shuffle = <T>(arr: T[]): T[] => {
  const out = [...arr]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

// Đếm ký tự (kana/kanji/katakana đều nằm trong BMP nên 1 ký tự = 1 đơn vị length).
export const countChars = (text: string): number => text.length

const isKanji = (ch: string): boolean => {
  const c = ch.codePointAt(0) || 0
  return (c >= 0x4e00 && c <= 0x9fff) || (c >= 0x3400 && c <= 0x4dbf)
}
const isHiragana = (ch: string): boolean => {
  const c = ch.codePointAt(0) || 0
  return c >= 0x3040 && c <= 0x309f
}
const isKatakana = (ch: string): boolean => {
  const c = ch.codePointAt(0) || 0
  return c >= 0x30a0 && c <= 0x30ff
}

// Đo tỷ lệ Kanji/Hiragana/Katakana. Mẫu số chỉ tính 3 lớp này (loại dấu câu,
// số, chữ Latin, khoảng trắng) để phản ánh đúng giao diện thực tế.
export const measureScriptRatio = (text: string): ScriptRatio => {
  let kanji = 0
  let hiragana = 0
  let katakana = 0
  for (const ch of text) {
    if (isKanji(ch)) kanji++
    else if (isHiragana(ch)) hiragana++
    else if (isKatakana(ch)) katakana++
  }
  const total = kanji + hiragana + katakana
  const pct = (n: number) => (total === 0 ? 0 : (n / total) * 100)
  return { kanji, hiragana, katakana, total, kanjiPct: pct(kanji), hiraganaPct: pct(hiragana), katakanaPct: pct(katakana) }
}

const isRatioInRange = (r: ScriptRatio): boolean =>
  r.kanjiPct >= JA_RATIO_RANGES.kanji[0] && r.kanjiPct <= JA_RATIO_RANGES.kanji[1] &&
  r.hiraganaPct >= JA_RATIO_RANGES.hiragana[0] && r.hiraganaPct <= JA_RATIO_RANGES.hiragana[1] &&
  r.katakanaPct >= JA_RATIO_RANGES.katakana[0] && r.katakanaPct <= JA_RATIO_RANGES.katakana[1]

// Điền mẫu câu: {slot} thay bằng 1 từ trong kho của khe đó. Một khe xuất hiện
// 2 lần trong cùng câu sẽ nhận 2 từ khác nhau (không lặp từ trong câu).
const fillTemplate = (template: string, vocab: Record<string, string[]>): string => {
  const used = new Set<string>()
  return template.replace(/\{(\w+)\}/g, (_, key: string) => {
    const options = vocab[key] || []
    if (!options.length) return ''
    const fresh = options.filter(w => !used.has(w))
    const word = pick(fresh.length ? fresh : options)
    used.add(word)
    return word
  })
}

interface SentenceGenerator {
  next: () => string
}

// Sinh câu theo vòng: xáo trộn khung mẫu, đi hết vòng rồi xáo lại; câu sinh ra
// không trùng câu ngay trước đó (thử lại tối đa 5 lần với lựa chọn khác).
const createSentenceGenerator = (frames: string[], vocab: Record<string, string[]>): SentenceGenerator => {
  let order = shuffle(frames.map((_, i) => i))
  let pos = 0
  let last = ''
  const next = (): string => {
    for (let attempt = 0; attempt < 5; attempt++) {
      if (pos >= order.length) {
        order = shuffle(frames.map((_, i) => i))
        pos = 0
      }
      const sentence = fillTemplate(frames[order[pos]], vocab)
      pos++
      if (sentence !== last) {
        last = sentence
        return sentence
      }
    }
    const sentence = fillTemplate(frames[order[pos % order.length]], vocab)
    last = sentence
    return sentence
  }
  return { next }
}

// Cắt ở ranh giới từ cuối cùng ≤ maxLen (không cắt giữa từ).
// Tiếng Việt: ranh giới là khoảng trắng. Tiếng Nhật: ranh giới là sau trợ từ
// Hiragana, sau dấu 、/。 hoặc khoảng trắng (tiếng Nhật không dùng khoảng trắng
// tách từ). Không tìm thấy ranh giới thì trả về '' (câu này bị bỏ).
const JA_PARTICLES = new Set(['は', 'が', 'を', 'に', 'の', 'で', 'と', 'へ', 'や', 'か', 'も', 'ね', 'よ', '、', '。', ' '])

const cutAtWordBoundary = (text: string, maxLen: number, lang: DummyLang): string => {
  if (text.length <= maxLen) return text
  if (lang === 'vi') {
    const cut = text.lastIndexOf(' ', maxLen)
    if (cut <= 0) return ''
    return text.slice(0, cut)
  }
  for (let i = Math.min(maxLen, text.length); i > 0; i--) {
    if (JA_PARTICLES.has(text[i - 1])) return text.slice(0, i)
  }
  return ''
}

// Khoảng cách tới tỷ lệ đích (Kanji 35 / Hiragana 55 / Katakana 10): càng nhỏ càng tốt.
const jaRatioDistance = (r: ScriptRatio): number =>
  Math.abs(r.kanjiPct - 35) + Math.abs(r.hiraganaPct - 55) + Math.abs(r.katakanaPct - 10)

// Katakana chỉ xuất hiện qua đúng 1 khe {katakana} nên chỉnh được chính xác bằng
// độ dài từ: thử mọi từ Katakana trong pool, chọn từ đưa tỷ lệ Katakana gần
// 10% nhất (4 ký tự cho câu ngắn, 6–7 cho câu dài).
const fixKatakanaLength = (sentence: string): string => {
  let currentWord = ''
  for (const w of JA_KATAKANA_WORDS) {
    if (sentence.includes(w)) {
      currentWord = w
      break
    }
  }
  if (!currentWord) return sentence
  let best = sentence
  let bestDist = jaRatioDistance(measureScriptRatio(sentence))
  for (const candidate of JA_KATAKANA_WORDS) {
    if (candidate === currentWord) continue
    const next = sentence.replace(currentWord, candidate)
    const d = jaRatioDistance(measureScriptRatio(next))
    if (d < bestDist - 0.01) {
      best = next
      bestDist = d
    }
  }
  return best
}

// Chỉnh tỷ lệ chữ Nhật bằng đổi từ đồng nghĩa theo lớp chữ (không viết lại câu).
// Mỗi vòng thử MỌI phép đổi khả thi, chỉ nhận phép đưa tỷ lệ gần đích nhất
// (tránh dao động qua lại như đổi mù từng phép một). Tối đa 6 vòng.
const adjustJaRatio = (sentence: string): string => {
  let current = fixKatakanaLength(sentence)
  let best = current
  let bestDist = jaRatioDistance(measureScriptRatio(current))
  if (isRatioInRange(measureScriptRatio(current))) return current
  for (let round = 0; round < 6; round++) {
    if (isRatioInRange(measureScriptRatio(current))) return current
    const candidates: string[] = []
    for (const s of JA_KATAKANA_KANJI_SWAPS) {
      if (current.includes(s.katakana)) candidates.push(current.replace(s.katakana, s.kanji))
      if (current.includes(s.kanji)) candidates.push(current.replace(s.kanji, s.katakana))
    }
    // Đổi độ dài từ Katakana (cùng khe, khác từ): sau khi cân Kanji/Hiragana,
    // tổng độ dài câu đã đổi nên tỷ lệ Katakana có thể lệch lại — thử lại ở đây.
    for (const w of JA_KATAKANA_WORDS) {
      if (current.includes(w)) {
        for (const c of JA_KATAKANA_WORDS) {
          if (c !== w) candidates.push(current.replace(w, c))
        }
        break
      }
    }
    for (const s of JA_KANJI_HIRAGANA_SWAPS) {
      if (current.includes(s.kanji)) candidates.push(current.replace(s.kanji, s.hiragana))
      if (current.includes(s.hiragana)) candidates.push(current.replace(s.hiragana, s.kanji))
    }
    let next = ''
    let nextDist = bestDist
    for (const c of candidates) {
      const d = jaRatioDistance(measureScriptRatio(c))
      if (d < nextDist - 0.01) {
        next = c
        nextDist = d
      }
    }
    if (!next) return best
    current = next
    if (nextDist < bestDist) {
      best = current
      bestDist = nextDist
    }
  }
  return best
}

const SENTENCE_END_VI = '.'
const SENTENCE_END_JA = '。'

// Sinh đúng N câu (mỗi câu 1 phần tử mảng).
const generateSentences = (gen: SentenceGenerator, count: number, lang: DummyLang): string[] => {
  const out: string[] = []
  for (let i = 0; i < count; i++) {
    let s = gen.next()
    if (lang === 'ja') s = adjustJaRatio(s)
    out.push(s)
  }
  return out
}

// Sinh chữ đủ N ký tự: sinh câu cho tới khi tổng ≥ N, rồi cắt câu cuối ở ranh
// giới từ cuối cùng ≤ N. Kết quả ≤ N, thiếu tối đa 1 từ so với N (tiếng Nhật:
// thiếu tối đa 1 câu nếu câu cuối không cắt được ở ranh giới từ).
// Câu cuối bị cắt mà còn chỗ (≤ N) thì thêm dấu kết câu cho trọn câu.
const generateChars = (gen: SentenceGenerator, count: number, lang: DummyLang): string[] => {
  const sentences: string[] = []
  let total = 0
  while (total < count) {
    let s = gen.next()
    if (lang === 'ja') s = adjustJaRatio(s)
    sentences.push(s)
    total += s.length
  }
  if (total > count) {
    const last = sentences[sentences.length - 1]
    const budget = count - (total - last.length)
    const cut = cutAtWordBoundary(last, budget, lang)
    if (cut.length > 0) {
      const end = lang === 'ja' ? SENTENCE_END_JA : SENTENCE_END_VI
      const finished = cut.endsWith(end) ? cut : (cut.length + 1 <= budget ? cut + end : cut)
      sentences[sentences.length - 1] = finished
    }
    else sentences.pop()
  }
  return sentences
}

// Sinh chữ giả. Trả về mảng câu (mỗi câu là 1 phần tử; dialog nối thành <p>).
// Chủ đề không khớp pool nào → rơi về pool mặc định (không báo lỗi, không bịa pool).
// Tiếng Nhật: sinh lại tối đa 3 lần, giữ bản có tỷ lệ chung gần đích nhất
// (cắt câu cuối ở chế độ số ký tự có thể làm lệch tỷ lệ chung).
export const generateDummyText = (options: GenerateDummyTextOptions): string[] => {
  const { lang, topic, mode, count } = options
  if (lang === 'ja') {
    const gen = createSentenceGenerator(JA_FRAMES, getJaVocab(topic))
    const build = () => (mode === 'chars' ? generateChars(gen, count, 'ja') : generateSentences(gen, count, 'ja'))
    let best = build()
    let bestDist = jaRatioDistance(measureScriptRatio(best.join('')))
    for (let attempt = 0; attempt < 2 && !isRatioInRange(measureScriptRatio(best.join(''))); attempt++) {
      const next = build()
      const d = jaRatioDistance(measureScriptRatio(next.join('')))
      if (d < bestDist) {
        best = next
        bestDist = d
      }
    }
    return best
  }
  const gen = createSentenceGenerator(VI_FRAMES, getViVocab(topic))
  return mode === 'chars' ? generateChars(gen, count, 'vi') : generateSentences(gen, count, 'vi')
}

// Thoát ký tự HTML khi đưa câu vào thẻ <p> (câu có thể chứa & < >).
export const escapeHtml = (text: string): string =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
