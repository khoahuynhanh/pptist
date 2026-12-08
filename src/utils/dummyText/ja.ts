// Pool tiếng Nhật cho Text dummy: mẫu câu dạng khe + từ vựng theo chủ đề.
// Từ vựng chia theo lớp chữ (Kanji / Hiragana / Katakana) để điều khiển tỷ lệ:
// mục tiêu Kanji 35% / Hiragana 55% / Katakana 10% (dải chấp nhận 30–40% / 50–60% / 8–12%).
//
// Quy tắc quan trọng: Katakana CHỈ xuất hiện qua khe {katakana} (1 từ/câu).
// Mọi từ vựng khác (subject/context/action/...) đều không chứa Katakana, để
// dummyText.ts điều khiển tỷ lệ Katakana chính xác bằng độ dài từ ở khe đó.

export type JaTopicId = 'business' | 'marketing' | 'education' | 'finance' | 'health'

export type JaSlot = 'subject' | 'context' | 'action' | 'goal' | 'object' | 'method' | 'audience' | 'change' | 'katakana'

export interface JaTopic {
  label: string
  vocab: Partial<Record<JaSlot, string[]>>
}

export const JA_DEFAULT_TOPIC: JaTopicId = 'business'

// Từ mượn Katakana cho khe {katakana} — đủ độ dài 4/6/7 ký tự để chỉnh tỷ lệ
// Katakana về ~10% theo độ dài câu (4 ký tự cho câu ngắn, 6–7 cho câu dài).
export const JA_KATAKANA_WORDS: string[] = [
  'デジタル', 'クラウド', 'サービス', 'ビジネス',
  'テクノロジー', 'ソリューション', 'イノベーション',
  'プラットフォーム', 'マーケティング',
]

// Từ vựng dùng chung: phương pháp + sự thay đổi (không chứa Katakana).
const JA_SHARED_VOCAB: Record<'method' | 'change', string[]> = {
  method: ['自動化', '業務改善', '情報活用', '仕組みづくり'],
  change: ['変化', '成長', '拡大', '発展'],
}

export const JA_TOPICS: Record<JaTopicId, JaTopic> = {
  business: {
    label: 'ビジネスと現代テクノロジー',
    vocab: {
      subject: ['企業', '会社'],
      context: ['市場', '事業環境'],
      action: ['業務の効率化', '顧客体験の向上', '製品開発の加速'],
      goal: ['持続的な成長', '競争力の維持', '収益の拡大'],
      object: ['製品', '基盤', '顧客基盤', '仕組み'],
      audience: ['顧客', '利用者', '取引先'],
    },
  },
  marketing: {
    label: 'マーケティングと販売',
    vocab: {
      subject: ['企業', '会社'],
      context: ['消費者市場', '広告市場', 'SNS'],
      action: ['広告の最適化', '広報活動の強化', '顧客との対話の深化'],
      goal: ['企業価値の向上', '認知度の拡大', '売上の増加'],
      object: ['広告企画', '会社の評判', '販売の仕組み'],
      audience: ['消費者', '顧客', '読者'],
    },
  },
  education: {
    label: '教育と研修',
    vocab: {
      subject: ['学校', '教育機関'],
      context: ['通信教育', '人材育成', '生涯学習'],
      action: ['学習の個別化', '教育の電子化', '指導方法の改善'],
      goal: ['教育の質の向上', '学習効果の最大化', '人材の育成'],
      object: ['教育課程', '学習の仕組み', '教材'],
      audience: ['学習者', '学生', '教員'],
    },
  },
  finance: {
    label: '金融と銀行',
    vocab: {
      subject: ['銀行', '金融機関'],
      context: ['金融市場', '電子決済', '投資環境'],
      action: ['取引の電子化', '危機管理の強化', '相談窓口の拡充'],
      goal: ['収益性の向上', '信頼の構築', '資産の成長'],
      object: ['金融商品', '決済の仕組み', '取引情報'],
      audience: ['顧客', '投資家', '企業'],
    },
  },
  health: {
    label: '医療と健康',
    vocab: {
      subject: ['病院', '医療機関'],
      context: ['健康管理', '遠隔医療', '予防医療'],
      action: ['診療の質の向上', '記録の電子化', '看護の最適化'],
      goal: ['医療の質の向上', '患者満足度の向上', '健康寿命の延伸'],
      object: ['診療の仕組み', '健康記録', '見守りの仕組み'],
      audience: ['患者', '家族', '地域住民'],
    },
  },
}

export const getJaVocab = (topic: string): Record<JaSlot, string[]> => {
  const found = (JA_TOPICS as Record<string, JaTopic>)[topic] || JA_TOPICS[JA_DEFAULT_TOPIC]
  return {
    subject: found.vocab.subject || [],
    context: found.vocab.context || [],
    action: found.vocab.action || [],
    goal: found.vocab.goal || [],
    object: found.vocab.object || [],
    method: JA_SHARED_VOCAB.method,
    audience: found.vocab.audience || [],
    change: JA_SHARED_VOCAB.change,
    katakana: JA_KATAKANA_WORDS,
  }
}

export const JA_TOPIC_OPTIONS: { label: string, value: string }[] = (
  Object.keys(JA_TOPICS) as JaTopicId[]
).map(id => ({ label: JA_TOPICS[id].label, value: id }))

// Khung mẫu câu tiếng Nhật. Mỗi khung có đúng 1 khe {katakana} và nhiều trợ từ /
// đuôi động từ / phó từ Hiragana (さらに、しっかりと、少しずつ、ながら、
// ています…) để tỷ lệ gốc đã gần đích (Kanji 35 / Hiragana 55 / Katakana 10);
// phần lệch còn lại do dummyText.ts chỉnh bằng đổi từ đồng nghĩa theo lớp chữ.
export const JA_FRAMES: string[] = [
  '{subject}は{context}の変化に合わせて、{katakana}を使いながら{action}を進めています。',
  'さらに、{subject}は{katakana}を通じて{goal}を目指し、{action}にも取り組んでいます。',
  '{subject}は{action}を進めることで、{audience}に{object}をしっかりと提供し、{katakana}を活用して{goal}を実現しています。',
  '{katakana}を取り入れることで、{subject}は{action}ができるようになり、{context}での競争力を高めています。',
  '今後、{subject}は{method}に力を入れて、{katakana}も使いながら{action}を進め、{goal}を大切にしていきます。',
  '{audience}の声にこたえるため、{subject}は{katakana}と{method}を組み合わせて、{object}を少しずつ改善しています。',
  '{context}が広がるなかで、{subject}は{katakana}を活用して{action}に取り組み、{goal}に貢献しています。',
  '{subject}は{object}の{change}を大切にしながら、{katakana}による{action}を進めています。',
]

// Đổi từ đồng nghĩa theo lớp chữ (dùng khi tỷ lệ lệch khỏi dải):
// Kanji <-> Hiragana (cùng nghĩa, khác cách viết), Katakana <-> Kanji.
export const JA_KANJI_HIRAGANA_SWAPS: { kanji: string, hiragana: string }[] = [
  { kanji: '会社', hiragana: 'かいしゃ' },
  { kanji: '企業', hiragana: 'きぎょう' },
  { kanji: '市場', hiragana: 'しじょう' },
  { kanji: '事業', hiragana: 'じぎょう' },
  { kanji: '技術', hiragana: 'ぎじゅつ' },
  { kanji: '成長', hiragana: 'せいちょう' },
  { kanji: '顧客', hiragana: 'こきゃく' },
  { kanji: '開発', hiragana: 'かいはつ' },
  { kanji: '戦略', hiragana: 'せんりゃく' },
  { kanji: '目標', hiragana: 'もくひょう' },
  { kanji: '改善', hiragana: 'かいぜん' },
  { kanji: '製品', hiragana: 'せいひん' },
  { kanji: '価値', hiragana: 'かち' },
  { kanji: '効率', hiragana: 'こうりつ' },
  { kanji: '体験', hiragana: 'たいけん' },
  { kanji: '向上', hiragana: 'こうじょう' },
  { kanji: '競争', hiragana: 'きょうそう' },
  { kanji: '実現', hiragana: 'じつげん' },
  { kanji: '提供', hiragana: 'ていきょう' },
  { kanji: '対応', hiragana: 'たいおう' },
  { kanji: '導入', hiragana: 'どうにゅう' },
  { kanji: '投資', hiragana: 'とうし' },
  { kanji: '拡大', hiragana: 'かくだい' },
  { kanji: '変化', hiragana: 'へんか' },
  { kanji: '発展', hiragana: 'はってん' },
  { kanji: '教育', hiragana: 'きょういく' },
  { kanji: '学習', hiragana: 'がくしゅう' },
  { kanji: '効果', hiragana: 'こうか' },
  { kanji: '電子', hiragana: 'でんし' },
  { kanji: '機関', hiragana: 'きかん' },
  { kanji: '金融', hiragana: 'きんゆう' },
  { kanji: '資産', hiragana: 'しさん' },
  { kanji: '強化', hiragana: 'きょうか' },
  { kanji: '管理', hiragana: 'かんり' },
  { kanji: '医療', hiragana: 'いりょう' },
  { kanji: '健康', hiragana: 'けんこう' },
  { kanji: '患者', hiragana: 'かんじゃ' },
  { kanji: '学校', hiragana: 'がっこう' },
  { kanji: '診療', hiragana: 'しんりょう' },
  { kanji: '記録', hiragana: 'きろく' },
  { kanji: '看護', hiragana: 'かんご' },
  { kanji: '指導', hiragana: 'しどう' },
  { kanji: '方法', hiragana: 'ほうほう' },
  { kanji: '活用', hiragana: 'かつよう' },
  { kanji: '推進', hiragana: 'すいしん' },
  { kanji: '貢献', hiragana: 'こうけん' },
  { kanji: '仕組み', hiragana: 'しくみ' },
  { kanji: '環境', hiragana: 'かんきょう' },
  { kanji: '決済', hiragana: 'けっさい' },
  { kanji: '取引', hiragana: 'とりひき' },
  { kanji: '相談', hiragana: 'そうだん' },
  { kanji: '窓口', hiragana: 'まどぐち' },
  { kanji: '拡充', hiragana: 'かくじゅう' },
]

export const JA_KATAKANA_KANJI_SWAPS: { katakana: string, kanji: string }[] = [
  { katakana: 'ビジネス', kanji: '事業' },
  { katakana: 'テクノロジー', kanji: '技術' },
  { katakana: 'データ', kanji: '資料' },
  { katakana: 'サービス', kanji: '対応' },
  { katakana: 'プラットフォーム', kanji: '基盤' },
  { katakana: 'ソリューション', kanji: '解決策' },
  { katakana: 'イノベーション', kanji: '革新' },
  { katakana: 'マーケティング', kanji: '販売促進' },
]
