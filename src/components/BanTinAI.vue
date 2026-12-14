<template>
  <div class="bt">
    <header>
      <button @click="$emit('home')">← Trang chủ</button>
      <h1>Bản tin AI</h1>
      <span>{{ status }}</span>
    </header>
    <section class="grid">
      <div class="card">
        <h2>1. Nhập sự kiện</h2>
        <label class="drop">
          Chọn thư mục sự kiện (mỗi thư mục con là 1 sự kiện)
          <input type="file" webkitdirectory multiple @change="onFolder" />
        </label>
        <input v-model="month" placeholder="Tháng bản tin, ví dụ 2026-12" />
        <textarea v-model="glossary" placeholder="Từ vựng bắt buộc, mỗi dòng: tiếng Việt = tiếng Nhật" />
        <div v-for="(ev, i) in events" :key="i" class="ev" :class="{ active: i === selected }" @click="selected = i">
          <b>{{ ev.name }}</b><span>{{ ev.photos.length }} ảnh</span>
          <textarea v-model="ev.note" placeholder="Nội dung sự kiện tiếng Việt" @click.stop />
        </div>
      </div>
      <div class="card">
        <h2>2. Template xem trước</h2>
        <div class="templates">
          <button v-for="t in templates" :key="t.id" :class="{ active: template === t.id }" @click="template = t.id">
            <i :style="{ background: t.color }"></i>{{ t.name }}
          </button>
        </div>
        <div v-if="current" class="preview" :style="{ borderColor: currentTemplate.color }">
          <img v-if="current.photos[0]" :src="current.photos[0]" />
          <h3>{{ current.titleJa || current.name }}</h3>
          <p>{{ current.summaryJa || 'Chưa có nội dung tiếng Nhật' }}</p>
        </div>
        <button class="primary" :disabled="!events.length || busy" @click="generateAll">AI viết tiếng Nhật</button>
        <p class="hint">Dùng key Gemini đã lưu trong app. Chưa có key thì tạo nội dung mẫu để thử.</p>
      </div>
      <div class="card">
        <h2>3. Kiểm duyệt</h2>
        <div v-for="(q, i) in qa" :key="i">{{ q }}</div>
        <textarea v-model="feedback" placeholder="Reject: ghi yêu cầu sửa cho sự kiện đang chọn" />
        <button :disabled="!current || busy" @click="reject">Reject + làm lại phần này</button>
        <button class="primary" :disabled="!events.length || busy" @click="exportPptx">Xuất PPTX</button>
      </div>
    </section>
  </div>
</template>

<script lang="ts" setup>
import { computed, ref } from 'vue'
import PptxGenJS from 'pptxgenjs'

defineEmits<{ (e: 'home'): void }>()

interface EventItem { name: string; note: string; photos: string[]; titleJa: string; summaryJa: string }

const month = ref(new Date().toISOString().slice(0, 7))
const glossary = ref('')
const feedback = ref('')
const status = ref('Sẵn sàng')
const busy = ref(false)
const selected = ref(0)
const template = ref('blue')
const events = ref<EventItem[]>([])
const qa = ref<string[]>([])
const templates = [
  { id: 'blue', name: 'Xanh công ty', color: '#005BAA' },
  { id: 'green', name: 'Xanh lá sáng', color: '#159947' },
  { id: 'warm', name: 'Ấm tạp chí', color: '#E86A17' },
]
const current = computed(() => events.value[selected.value])
const currentTemplate = computed(() => templates.find(t => t.id === template.value) || templates[0])

const readPhoto = (file: File) => new Promise<string>((resolve) => {
  const reader = new FileReader()
  reader.onload = () => resolve(String(reader.result || ''))
  reader.onerror = () => resolve('')
  reader.readAsDataURL(file)
})

const onFolder = async (e: Event) => {
  const files = Array.from((e.target as HTMLInputElement).files || [])
  const groups = new Map<string, EventItem>()
  for (const file of files) {
    const parts = ((file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name).split('/')
    const name = parts.length > 2 ? parts[1] : parts[0].replace(/\.[^.]+$/, '')
    if (!groups.has(name)) groups.set(name, { name, note: '', photos: [], titleJa: '', summaryJa: '' })
    const ev = groups.get(name)!
    if (file.type.startsWith('image/')) ev.photos.push(await readPhoto(file))
    else if (/\.(txt|md)$/i.test(file.name)) ev.note += await file.text()
  }
  events.value = [...groups.values()]
  selected.value = 0
  status.value = `Đã nhập ${events.value.length} sự kiện`
  runQa()
}

const gemini = async (prompt: string) => {
  const key = localStorage.getItem('pptist_gemini_api_key') || ''
  if (!key) return ''
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(key)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
  })
  if (!res.ok) throw new Error(`Gemini lỗi ${res.status}`)
  const data = await res.json()
  return data?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text || '').join('') || ''
}

const writeEvent = async (ev: EventItem, fb = '') => {
  const prompt = `Viết bản tin sự kiện tiếng Nhật ngắn. Trả đúng JSON {"title":"...","summary":"..."}. Từ vựng bắt buộc:\n${glossary.value}\nSự kiện: ${ev.name}\nNội dung: ${ev.note}\nYêu cầu sửa: ${fb}`
  const text = await gemini(prompt)
  if (text) {
    const json = JSON.parse(text.replace(/```json|```/g, '').trim())
    ev.titleJa = String(json.title || ev.name).slice(0, 60)
    ev.summaryJa = String(json.summary || '').slice(0, 320)
  } else {
    ev.titleJa = ev.name
    ev.summaryJa = ev.note || '今月はイベントを開催しました。皆さまのご協力に感謝いたします。'
  }
}

const runQa = () => {
  qa.value = []
  events.value.forEach((ev, i) => {
    if (!ev.photos.length) qa.value.push(`Sự kiện ${i + 1}: chưa có ảnh`)
    if (ev.titleJa.length > 60) { ev.titleJa = ev.titleJa.slice(0, 60); qa.value.push(`Sự kiện ${i + 1}: đã tự rút ngắn tiêu đề`) }
    if (ev.summaryJa.length > 320) { ev.summaryJa = ev.summaryJa.slice(0, 320); qa.value.push(`Sự kiện ${i + 1}: đã tự rút ngắn nội dung`) }
  })
  if (!qa.value.length && events.value.length) qa.value.push('QA đạt: đủ ảnh, chữ không tràn khung')
}

const generateAll = async () => {
  busy.value = true; status.value = 'AI đang viết...'
  try {
    for (const ev of events.value) await writeEvent(ev)
    for (let round = 0; round < 2; round++) runQa()
    status.value = 'Đã viết xong, chờ kiểm duyệt'
  } catch (err) { status.value = String(err) } finally { busy.value = false }
}

const reject = async () => {
  if (!current.value) return
  busy.value = true; status.value = 'Đang làm lại phần bị Reject...'
  try { await writeEvent(current.value, feedback.value); runQa(); status.value = 'Đã làm lại xong' }
  catch (err) { status.value = String(err) } finally { busy.value = false }
}

const exportPptx = async () => {
  busy.value = true
  try {
    const pptx = new PptxGenJS()
    pptx.defineLayout({ name: 'WIDE', width: 13.333, height: 7.5 })
    pptx.layout = 'WIDE'
    const cover = pptx.addSlide()
    cover.background = { color: currentTemplate.value.color.replace('#', '') }
    cover.addText(`Bản tin ${month.value}`, { x: 0.7, y: 2.6, w: 12, h: 1, fontSize: 44, bold: true, color: 'FFFFFF', fontFace: 'Noto Sans JP' })
    for (const ev of events.value) {
      const slide = pptx.addSlide()
      slide.addShape('rect', { x: 0, y: 0, w: 13.333, h: 0.18, fill: { color: currentTemplate.value.color.replace('#', '') } })
      if (ev.photos[0]) slide.addImage({ data: ev.photos[0], x: 0.6, y: 0.7, w: 7.2, h: 5.6 })
      slide.addText(ev.titleJa || ev.name, { x: 8.1, y: 0.8, w: 4.6, h: 1.2, fontSize: 30, bold: true, fontFace: 'Noto Sans JP' })
      slide.addText(ev.summaryJa, { x: 8.1, y: 2.2, w: 4.6, h: 3.8, fontSize: 18, fontFace: 'Noto Sans JP' })
    }
    await pptx.writeFile({ fileName: `ban-tin-ai-${month.value}.pptx` })
    status.value = 'Đã xuất PPTX'
  } finally { busy.value = false }
}
</script>

<style scoped>
.bt{position:fixed;inset:0;z-index:9999;background:#f4f7fb;color:#17233b;font-family:system-ui;overflow:auto}
header{display:flex;gap:16px;align-items:center;padding:16px 24px;background:#fff}
header h1{margin:0;font-size:26px}header span{margin-left:auto;color:#52627d}
.grid{display:grid;grid-template-columns:repeat(3,1fr);gap:16px;padding:20px}
.card{background:#fff;border-radius:14px;padding:18px;display:flex;flex-direction:column;gap:12px}
input,textarea{width:100%;box-sizing:border-box;padding:10px;border:1px solid #ccd6e4;border-radius:8px}
textarea{min-height:74px}button{padding:10px 14px;border:1px solid #ccd6e4;border-radius:8px;background:#fff;cursor:pointer}
.primary{background:#005baa;color:#fff;border-color:#005baa}.drop{border:2px dashed #8fb6d9;padding:18px;border-radius:10px;text-align:center}
.drop input{display:none}.ev{border:1px solid #e1e8f2;border-radius:10px;padding:10px;display:flex;flex-direction:column;gap:8px}
.ev.active,.templates button.active{outline:2px solid #005baa}.templates{display:flex;gap:8px;flex-wrap:wrap}
.templates i{display:block;height:34px;border-radius:6px;margin-bottom:6px}.preview{border:4px solid;border-radius:12px;padding:12px}
.preview img{width:100%;height:220px;object-fit:cover;border-radius:8px}.hint{color:#52627d}
@media(max-width:900px){.grid{grid-template-columns:1fr}}
</style>
