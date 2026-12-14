<template>
  <div class="app">
    <header class="topbar">
      <button class="btn ghost" @click="$emit('home')">⌂ Trang chủ</button>
      <input class="deck-title" v-model="deckTitle" aria-label="Tên bài thuyết trình" />
      <span class="saved">{{ savedAt ? 'Đã lưu ' + savedAt : 'Tự lưu trên trình duyệt' }}</span>
      <span class="spacer"></span>
      <button class="btn" :disabled="!undoStack.length" @click="undo" title="Hoàn tác (Ctrl+Z)">↶</button>
      <button class="btn" :disabled="!redoStack.length" @click="redo" title="Làm lại (Ctrl+Y)">↷</button>
      <button class="btn ai" @click="showAi = !showAi">✦ AI tạo slide</button>
      <button class="btn" @click="save(true)">💾 Lưu</button>
      <button class="btn" @click="exportJson">⬇ JSON</button>
      <label class="btn file-btn">📂 Mở PPTX<input type="file" accept=".pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation" hidden @change="importPptx" /></label>
      <label class="btn file-btn">⬆ Nhập JSON<input type="file" accept=".json,application/json" hidden @change="importJson" /></label>
      <button class="btn" @click="printPdf">🖨 In / PDF</button>
      <button class="btn" :disabled="pptxBusy" @click="exportPptx">{{ pptxBusy ? 'Đang xuất…' : '⬇ PPTX' }}</button>
      <button class="btn primary" @click="startPresent">▶ Trình chiếu</button>
    </header>

    <div v-if="showAi" class="ai-bar">
      <span>✦</span>
      <input v-model="aiPrompt" placeholder="Nhập chủ đề, ví dụ: Báo cáo tăng trưởng doanh thu quý IV cho ban giám đốc" @keydown.enter="aiCreate" />
      <select v-model.number="aiCount"><option :value="5">5 slide</option><option :value="8">8 slide</option><option :value="10">10 slide</option></select>
      <button class="btn primary" :disabled="aiBusy || !aiPrompt.trim()" @click="aiCreate">{{ aiBusy ? 'Đang tạo…' : 'Tạo bài mới' }}</button>
      <small>AI miễn phí, không cần key. Nếu dịch vụ bận, app tự dựng dàn ý mẫu để chủ sửa tiếp.</small>
    </div>
    <p v-if="notice" class="notice">{{ notice }}</p>

    <div class="toolbar">
      <button class="btn" @click="addSlide()">＋ Slide</button>
      <button class="btn" @click="duplicateSlide">⧉ Nhân bản slide</button>
      <button class="btn danger" @click="deleteSlide">🗑 Xóa slide</button>
      <span class="sep"></span>
      <button class="btn" @click="addText(false)">T Chữ</button>
      <button class="btn" @click="addText(true)">T Tiêu đề</button>
      <select v-model="shapeKind" class="sel" aria-label="Loại hình"><option value="rect">▭ Chữ nhật</option><option value="round">▢ Bo góc</option><option value="circle">● Tròn</option><option value="triangle">▲ Tam giác</option><option value="line">─ Đường kẻ</option><option value="arrow">➜ Mũi tên</option></select>
      <button class="btn" @click="addShape">＋ Hình</button>
      <label class="btn file-btn">🖼 Ảnh<input type="file" accept="image/*" hidden @change="addImageFile" /></label>
      <button class="btn" @click="addImageUrl">Ảnh từ link</button>
      <button class="btn" @click="addTable">▦ Bảng</button>
      <button class="btn" @click="addChart">📊 Biểu đồ</button>
      <span class="sep"></span>
      <span class="hint">Kéo để di chuyển · kéo góc dưới-phải để đổi cỡ · bấm đúp chữ để sửa</span>
    </div>

    <main>
      <aside class="slides">
        <div v-for="(s, i) in slides" :key="s.id" class="thumb" :class="{ on: i === cur }" @click="selectSlide(i)">
          <div class="thumb-canvas" :style="{ background: s.bg }">
            <div v-for="e in s.els" :key="e.id" class="mini" :style="miniStyle(e)">{{ e.type === 'text' ? e.text : '' }}</div>
          </div>
          <div class="thumb-meta"><b>{{ i + 1 }}</b><span>{{ s.title }}</span></div>
          <div class="thumb-actions">
            <button title="Đưa lên" @click.stop="moveSlide(i, -1)">↑</button>
            <button title="Đưa xuống" @click.stop="moveSlide(i, 1)">↓</button>
            <button title="Nhân bản" @click.stop="duplicateSlideAt(i)">⧉</button>
            <button title="Xóa" @click.stop="deleteSlideAt(i)">✕</button>
          </div>
        </div>
        <button class="btn wide" @click="addSlide()">＋ Thêm slide</button>
      </aside>

      <section class="stage" @pointerdown.self="selId = ''">
        <div ref="canvasRef" class="canvas" :style="{ background: slide.bg }" @pointerdown.self="selId = ''">
          <div v-for="e in slide.els" :key="e.id" class="el" :class="{ selected: e.id === selId }"
            :style="elStyle(e)" @pointerdown.stop="startDrag($event, e)" @dblclick.stop="editElement(e)">
            <div v-if="e.type === 'text'" class="text-el" :style="textStyle(e)">{{ e.text }}</div>
            <div v-else-if="e.type === 'shape'" class="shape-el" :class="'shape-' + e.shape" :style="{ background: e.fill, borderRadius: e.shape === 'round' ? '18px' : e.shape === 'circle' ? '50%' : '2px' }"></div>
            <img v-else-if="e.type === 'image'" class="img-el" :src="e.src" alt="Ảnh trong slide" draggable="false" />
            <table v-else-if="e.type === 'table'" class="table-el" :style="{ fontSize: fs(e.fontSize), fontFamily: e.fontFamily, color: e.color }">
              <tbody><tr v-for="(row, r) in e.rows" :key="r"><td v-for="(cell, c) in row" :key="c" :class="{ head: r === 0 }" :style="r === 0 ? { background: e.fill, color: '#fff' } : {}">{{ cell }}</td></tr></tbody>
            </table>
            <div v-else-if="e.type === 'chart'" class="chart-el">
              <div class="chart-title" :style="{ fontSize: fs(18), color: e.color }">{{ e.text }}</div>
              <div class="bars">
                <div v-for="d in e.data" :key="d.label" class="bar-wrap">
                  <span class="bar-val" :style="{ fontSize: fs(14), color: e.color }">{{ d.value }}</span>
                  <div class="bar" :style="{ height: barH(e, d.value) + '%', background: e.fill }"></div>
                  <span class="bar-lab" :style="{ fontSize: fs(14), color: e.color }">{{ d.label }}</span>
                </div>
              </div>
            </div>
            <span v-if="e.id === selId" class="resize" @pointerdown.stop="startResize($event, e)"></span>
          </div>
          <p v-if="!slide.els.length" class="empty">Slide trống — thêm chữ, hình, ảnh, bảng hoặc biểu đồ ở thanh công cụ.</p>
        </div>
        <div class="stage-foot">Slide {{ cur + 1 }} / {{ slides.length }} · 16:9 · {{ selected ? 'Đang chọn: ' + typeName(selected.type) : 'Chưa chọn phần tử' }}</div>
      </section>

      <aside class="panel">
        <h3>Slide</h3>
        <label>Tên slide<input v-model="slide.title" /></label>
        <label>Màu nền <input type="color" v-model="slide.bg" /></label>
        <label>Hiệu ứng chuyển slide
          <select v-model="slide.transition">
            <option v-for="t in transitions" :key="t.value" :value="t.value">{{ t.label }}</option>
          </select>
        </label>
        <button class="btn wide" @click="applyTransitionAll">Áp hiệu ứng cho toàn bài</button>
        <div class="swatches"><button v-for="c in palette" :key="c" :style="{ background: c }" @click="slide.bg = c"></button></div>
        <label>Bố cục nhanh
          <select @change="applyLayout(($event.target as HTMLSelectElement).value)">
            <option value="">Chọn bố cục…</option><option value="title">Trang bìa</option><option value="bullets">Tiêu đề + ý chính</option>
            <option value="two">Hai cột</option><option value="quote">Câu trích dẫn lớn</option><option value="blank">Trống</option>
          </select>
        </label>
        <h3>Tông màu toàn bài</h3>
        <div class="themes"><button v-for="t in themes" :key="t.name" :style="{ background: t.bg, color: t.text }" @click="applyTheme(t)">{{ t.name }}</button></div>
        <label>Ghi chú thuyết trình<textarea v-model="slide.notes" rows="3" placeholder="Ghi chú cho người trình bày…"></textarea></label>

        <template v-if="selected">
          <h3>Phần tử đang chọn</h3>
          <label v-if="selected.type === 'text' || selected.type === 'chart'">Nội dung<textarea v-model="selected.text" rows="3"></textarea></label>
          <label v-if="selected.type === 'table'">Dữ liệu bảng (mỗi dòng một hàng, cách nhau dấu |)<textarea :value="tableText" rows="5" @change="setTableText(($event.target as HTMLTextAreaElement).value)"></textarea></label>
          <label v-if="selected.type === 'chart'">Dữ liệu biểu đồ (Nhãn: số, mỗi dòng một cột)<textarea :value="chartText" rows="5" @change="setChartText(($event.target as HTMLTextAreaElement).value)"></textarea></label>
          <label>Font chữ
            <select v-model="selected.fontFamily"><option v-for="f in fonts" :key="f" :value="f">{{ f }}</option></select>
          </label>
          <label>Cỡ chữ (px)<input type="number" min="8" max="200" :value="selected.fontSize" @keydown.enter.prevent.stop="commitFontSize" @change="commitFontSize" /></label><label><input type="range" min="12" max="96" v-model.number="selected.fontSize" /></label>
          <div class="row">
            <button class="btn" :class="{ on: selected.bold }" @click="selected.bold = !selected.bold"><b>B</b></button>
            <button class="btn" :class="{ on: selected.italic }" @click="selected.italic = !selected.italic"><i>I</i></button>
            <button class="btn" :class="{ on: selected.underline }" @click="selected.underline = !selected.underline"><u>U</u></button>
            <button class="btn" @click="selected.align = 'left'">⇤</button>
            <button class="btn" @click="selected.align = 'center'">↔</button>
            <button class="btn" @click="selected.align = 'right'">⇥</button>
          </div>
          <label>Màu chữ <input type="color" v-model="selected.color" /></label>
          <label>Màu tô / nhấn <input type="color" v-model="selected.fill" /></label>
          <div class="swatches"><button v-for="c in palette" :key="c" :style="{ background: c }" @click="selected.fill = c"></button></div>
          <label>Độ mờ {{ Math.round(selected.opacity * 100) }}%<input type="range" min="10" max="100" :value="selected.opacity * 100" @input="selected.opacity = Number(($event.target as HTMLInputElement).value) / 100" /></label>
          <label>Xoay {{ selected.rotate }}°<input type="range" min="-180" max="180" v-model.number="selected.rotate" /></label>
          <div class="grid2">
            <label>Rộng<input type="number" v-model.number="selected.w" /></label>
            <label>Cao<input type="number" v-model.number="selected.h" /></label>
            <label>X<input type="number" v-model.number="selected.x" /></label>
            <label>Y<input type="number" v-model.number="selected.y" /></label>
          </div>
          <div class="row wrap">
            <button class="btn" @click="duplicateElement">⧉ Nhân bản</button>
            <button class="btn" @click="layer(1)">Đưa lên lớp</button>
            <button class="btn" @click="layer(-1)">Đưa xuống lớp</button>
            <button class="btn danger" @click="deleteElement">🗑 Xóa phần tử</button>
          </div>
        </template>
        <p v-else class="hint">Bấm vào một phần tử trên slide để đổi màu, cỡ, font, vị trí…</p>
      </aside>
    </main>

    <div v-if="present" class="present" @click="presentNext">
      <div :key="cur + slide.transition" class="canvas present-canvas" :class="'trans-' + slide.transition" :style="{ background: slide.bg }">
        <div v-for="e in slide.els" :key="e.id" class="el" :style="elStyle(e)">
          <div v-if="e.type === 'text'" class="text-el" :style="textStyle(e)">{{ e.text }}</div>
          <div v-else-if="e.type === 'shape'" class="shape-el" :class="'shape-' + e.shape" :style="{ background: e.fill, borderRadius: e.shape === 'round' ? '18px' : e.shape === 'circle' ? '50%' : '2px' }"></div>
          <img v-else-if="e.type === 'image'" class="img-el" :src="e.src" alt="" />
          <table v-else-if="e.type === 'table'" class="table-el" :style="{ fontSize: fs(e.fontSize), fontFamily: e.fontFamily, color: e.color }"><tbody><tr v-for="(row, r) in e.rows" :key="r"><td v-for="(cell, c) in row" :key="c" :class="{ head: r === 0 }" :style="r === 0 ? { background: e.fill, color: '#fff' } : {}">{{ cell }}</td></tr></tbody></table>
          <div v-else-if="e.type === 'chart'" class="chart-el"><div class="chart-title" :style="{ fontSize: fs(18), color: e.color }">{{ e.text }}</div><div class="bars"><div v-for="d in e.data" :key="d.label" class="bar-wrap"><span class="bar-val" :style="{ fontSize: fs(14), color: e.color }">{{ d.value }}</span><div class="bar" :style="{ height: barH(e, d.value) + '%', background: e.fill }"></div><span class="bar-lab" :style="{ fontSize: fs(14), color: e.color }">{{ d.label }}</span></div></div></div>
        </div>
      </div>
      <div class="present-bar" @click.stop>
        <button @click="presentPrev">‹ Trước</button><span>{{ cur + 1 }} / {{ slides.length }}</span>
        <button @click="presentNext">Tiếp ›</button><button @click="present = false">✕ Thoát (Esc)</button>
      </div>
      <p v-if="slide.notes" class="present-notes">{{ slide.notes }}</p>
    </div>

    <div class="print-area">
      <div v-for="s in slides" :key="s.id" class="print-slide canvas" :style="{ background: s.bg }">
        <div v-for="e in s.els" :key="e.id" class="el" :style="elStyle(e)">
          <div v-if="e.type === 'text'" class="text-el" :style="textStyle(e)">{{ e.text }}</div>
          <div v-else-if="e.type === 'shape'" class="shape-el" :class="'shape-' + e.shape" :style="{ background: e.fill, borderRadius: e.shape === 'round' ? '18px' : e.shape === 'circle' ? '50%' : '2px' }"></div>
          <img v-else-if="e.type === 'image'" class="img-el" :src="e.src" alt="" />
          <table v-else-if="e.type === 'table'" class="table-el" :style="{ fontSize: fs(e.fontSize), fontFamily: e.fontFamily, color: e.color }"><tbody><tr v-for="(row, r) in e.rows" :key="r"><td v-for="(cell, c) in row" :key="c" :class="{ head: r === 0 }" :style="r === 0 ? { background: e.fill, color: '#fff' } : {}">{{ cell }}</td></tr></tbody></table>
          <div v-else-if="e.type === 'chart'" class="chart-el"><div class="chart-title" :style="{ fontSize: fs(18), color: e.color }">{{ e.text }}</div><div class="bars"><div v-for="d in e.data" :key="d.label" class="bar-wrap"><span class="bar-val" :style="{ fontSize: fs(14), color: e.color }">{{ d.value }}</span><div class="bar" :style="{ height: barH(e, d.value) + '%', background: e.fill }"></div><span class="bar-lab" :style="{ fontSize: fs(14), color: e.color }">{{ d.label }}</span></div></div></div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { openPptxFile } from '@/utils/importPptxDeck'

defineEmits<{ home: [] }>()

type ElType = 'text' | 'shape' | 'image' | 'table' | 'chart'
interface ChartDatum { label: string; value: number }
interface El {
  id: string; type: ElType; x: number; y: number; w: number; h: number
  text: string; src: string; shape: string; fill: string; color: string
  fontSize: number; fontFamily: string; bold: boolean; italic: boolean
  underline: boolean; align: 'left' | 'center' | 'right'
  rows: string[][]; data: ChartDatum[]; opacity: number; rotate: number
}
type Transition = 'none' | 'fade' | 'push' | 'wipe' | 'zoom' | 'split'
interface Slide { id: string; title: string; bg: string; notes: string; transition: Transition; els: El[] }

const W = 960, H = 540
const uid = () => Math.random().toString(36).slice(2, 10)
const fonts = ['Segoe UI', 'Arial', 'Times New Roman', 'Georgia', 'Verdana', 'Tahoma', 'Courier New']
const palette = ['#091540', '#0037b0', '#38bdf8', '#16a34a', '#f59e0b', '#dc2626', '#7c3aed', '#ec4899', '#ffffff', '#f8fafc', '#1a1b23', '#64748b']
const themes = [
  { name: 'Cobalt', bg: '#091540', text: '#ffffff', accent: '#38bdf8' },
  { name: 'Sáng', bg: '#ffffff', text: '#1a1b23', accent: '#0037b0' },
  { name: 'Xanh lá', bg: '#052e16', text: '#ffffff', accent: '#4ade80' },
  { name: 'Cam', bg: '#fff7ed', text: '#431407', accent: '#ea580c' },
  { name: 'Tím', bg: '#2e1065', text: '#ffffff', accent: '#c4b5fd' },
  { name: 'Tối sang', bg: '#111827', text: '#f9fafb', accent: '#d4af37' },
]

function mkEl(partial: Partial<El>): El {
  return {
    id: uid(), type: 'text', x: 80, y: 80, w: 420, h: 70, text: '', src: '', shape: 'rect',
    fill: '#0037b0', color: '#1a1b23', fontSize: 28, fontFamily: 'Segoe UI', bold: false,
    italic: false, underline: false, align: 'left', rows: [], data: [], opacity: 1, rotate: 0,
    ...partial,
  }
}
function titleEl(text: string, color = '#ffffff'): El {
  return mkEl({ text, x: 64, y: 52, w: 832, h: 110, fontSize: 48, bold: true, color })
}
function bodyEl(lines: string[], color = '#e2e8f0'): El {
  return mkEl({ text: lines.map(l => '• ' + l).join('\n'), x: 72, y: 190, w: 800, h: 280, fontSize: 28, color })
}
const transitions: { value: Transition; label: string }[] = [
  { value: 'none', label: 'Không hiệu ứng' }, { value: 'fade', label: 'Mờ dần (Fade)' },
  { value: 'push', label: 'Đẩy ngang (Push)' }, { value: 'wipe', label: 'Lau màn (Wipe)' },
  { value: 'zoom', label: 'Phóng to (Zoom)' }, { value: 'split', label: 'Tách đôi (Split)' },
]
function mkSlide(title: string, bg = '#091540', els: El[] = []): Slide {
  return { id: uid(), title, bg, notes: '', transition: 'fade', els }
}
function defaultDeck(): Slide[] {
  return [
    mkSlide('Trang bìa', '#091540', [
      mkEl({ type: 'shape', shape: 'round', x: 64, y: 64, w: 120, h: 10, fill: '#38bdf8' }),
      mkEl({ text: 'Bài thuyết trình của chủ', x: 64, y: 110, w: 832, h: 130, fontSize: 56, bold: true, color: '#ffffff' }),
      mkEl({ text: 'Bấm đúp để sửa chữ · kéo để di chuyển · AI tạo slide ở thanh trên', x: 64, y: 270, w: 800, h: 80, fontSize: 26, color: '#bae6fd' }),
    ]),
    mkSlide('Nội dung chính', '#ffffff', [
      titleEl('Ý chính nổi bật, chữ phụ nhỏ hơn', '#091540'),
      bodyEl(['Phần chính dùng chữ đậm và cỡ lớn', 'Phần phụ giải thích ngắn gọn, dễ đọc', 'Mỗi slide chỉ giữ một thông điệp'], '#334155'),
    ]),
  ]
}
function normalize(raw: unknown): Slide[] | null {
  if (!Array.isArray(raw) || !raw.length) return null
  try {
    return raw.map((s: any) => {
      const els = (Array.isArray(s?.els) ? s.els : []).map((e: any) => mkEl({
        ...e, id: String(e?.id || uid()),
        rows: Array.isArray(e?.rows) ? e.rows.map((r: any) => (Array.isArray(r) ? r.map(String) : [String(r)])) : [],
        data: Array.isArray(e?.data) ? e.data.map((d: any) => ({ label: String(d?.label || ''), value: Number(d?.value) || 0 })) : [],
      }))
      const slide = mkSlide(String(s?.title || 'Slide'), String(s?.bg || '#ffffff'), els)
      slide.notes = String(s?.notes || '')
      if (transitions.some(t => t.value === s?.transition)) slide.transition = s.transition
      return slide
    })
  } catch { return null }
}
function loadDeck(): Slide[] {
  try {
    const saved = JSON.parse(localStorage.getItem('office-slides-new-v2') || 'null')
    const deck = normalize(saved?.slides)
    if (deck) return deck
    const old = normalize(JSON.parse(localStorage.getItem('office-slides-new') || 'null')?.map?.((s: any) => ({
      title: s.title, bg: s.bg,
      els: (s.els || []).map((e: any) => ({ type: 'text', text: e.text, x: e.x, y: e.y, w: 700, h: 80, color: e.c || '#fff', fontSize: 32, bold: true })),
    })))
    if (old) return old
  } catch { /* dùng bài mẫu */ }
  return defaultDeck()
}

const deckTitle = ref(localStorage.getItem('office-slides-new-title') || 'Bài thuyết trình chưa đặt tên')
const slides = ref<Slide[]>(loadDeck())
const cur = ref(0)
const selId = ref('')
const present = ref(false)
const showAi = ref(false)
const aiPrompt = ref('')
const aiCount = ref(8)
const aiBusy = ref(false)
const notice = ref('')
const savedAt = ref('')
const shapeKind = ref('rect')
const pptxBusy = ref(false)
const canvasRef = ref<HTMLElement | null>(null)
const undoStack = ref<string[]>([])
const redoStack = ref<string[]>([])

const slide = computed(() => slides.value[Math.min(cur.value, slides.value.length - 1)])
const selected = computed(() => slide.value.els.find(e => e.id === selId.value) || null)
const tableText = computed(() => selected.value?.rows.map(r => r.join(' | ')).join('\n') || '')
const chartText = computed(() => selected.value?.data.map(d => `${d.label}: ${d.value}`).join('\n') || '')

const fs = (px: number) => (px / 9.6) + 'cqw'
function elStyle(e: El) {
  return {
    left: (e.x / W * 100) + '%', top: (e.y / H * 100) + '%',
    width: (e.w / W * 100) + '%', height: (e.h / H * 100) + '%',
    opacity: e.opacity, transform: `rotate(${e.rotate}deg)`,
  }
}
function miniStyle(e: El) {
  return {
    left: (e.x / W * 100) + '%', top: (e.y / H * 100) + '%',
    width: (e.w / W * 100) + '%', height: (e.h / H * 100) + '%',
    background: e.type === 'shape' || e.type === 'chart' ? e.fill : e.type === 'image' ? '#cbd5e1' : 'transparent',
    color: e.color, fontSize: '5px', fontWeight: e.bold ? '700' : '400', overflow: 'hidden', lineHeight: '1.2',
  }
}
function textStyle(e: El) {
  return {
    fontSize: fs(e.fontSize), fontFamily: e.fontFamily, color: e.color,
    fontWeight: e.bold ? '700' : '400', fontStyle: e.italic ? 'italic' : 'normal',
    textDecoration: e.underline ? 'underline' : 'none', textAlign: e.align,
  }
}
function barH(e: El, v: number) {
  const max = Math.max(...e.data.map(d => d.value), 1)
  return Math.max(4, v / max * 78)
}
function typeName(t: ElType) {
  return { text: 'Chữ', shape: 'Hình', image: 'Ảnh', table: 'Bảng', chart: 'Biểu đồ' }[t]
}
function flash(msg: string) {
  notice.value = msg
  window.setTimeout(() => { if (notice.value === msg) notice.value = '' }, 5000)
}

// --- Lịch sử / lưu ---
function snapshot() { return JSON.stringify({ title: deckTitle.value, slides: slides.value, cur: cur.value }) }
function pushHistory() {
  undoStack.value.push(snapshot())
  if (undoStack.value.length > 50) undoStack.value.shift()
  redoStack.value = []
}
function restore(json: string) {
  const data = JSON.parse(json)
  const deck = normalize(data.slides)
  if (!deck) return
  deckTitle.value = data.title || deckTitle.value
  slides.value = deck
  cur.value = Math.min(data.cur || 0, deck.length - 1)
  selId.value = ''
}
function undo() {
  const prev = undoStack.value.pop()
  if (!prev) return
  redoStack.value.push(snapshot()); restore(prev)
}
function redo() {
  const next = redoStack.value.pop()
  if (!next) return
  undoStack.value.push(snapshot()); restore(next)
}
function save(manual = false) {
  try {
    localStorage.setItem('office-slides-new-v2', JSON.stringify({ title: deckTitle.value, slides: slides.value }))
    localStorage.setItem('office-slides-new-title', deckTitle.value)
    savedAt.value = new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })
    if (manual) flash('Đã lưu bài thuyết trình trên trình duyệt này.')
  } catch { flash('Không lưu được: bộ nhớ trình duyệt đã đầy (ảnh quá lớn). Hãy xuất JSON để giữ bản sao.') }
}
let saveTimer = 0
watch([slides, deckTitle], () => {
  window.clearTimeout(saveTimer)
  saveTimer = window.setTimeout(() => save(), 700)
}, { deep: true })

// --- Slide ---
function selectSlide(i: number) { cur.value = i; selId.value = '' }
function addSlide(after = cur.value) {
  pushHistory()
  const s = mkSlide('Slide ' + (slides.value.length + 1), '#ffffff', [
    titleEl('Tiêu đề mới', '#091540'),
    bodyEl(['Ý chính thứ nhất', 'Ý chính thứ hai'], '#334155'),
  ])
  slides.value.splice(after + 1, 0, s)
  cur.value = after + 1; selId.value = ''
}
function duplicateSlideAt(i: number) {
  pushHistory()
  const copy: Slide = JSON.parse(JSON.stringify(slides.value[i]))
  copy.id = uid(); copy.title += ' (bản sao)'
  copy.els.forEach(e => { e.id = uid() })
  slides.value.splice(i + 1, 0, copy)
  cur.value = i + 1; selId.value = ''
}
function duplicateSlide() { duplicateSlideAt(cur.value) }
function deleteSlideAt(i: number) {
  if (slides.value.length <= 1) { flash('Bài phải còn ít nhất 1 slide.'); return }
  pushHistory()
  slides.value.splice(i, 1)
  cur.value = Math.max(0, Math.min(cur.value, slides.value.length - 1)); selId.value = ''
}
function deleteSlide() { deleteSlideAt(cur.value) }
function moveSlide(i: number, dir: number) {
  const j = i + dir
  if (j < 0 || j >= slides.value.length) return
  pushHistory()
  const [s] = slides.value.splice(i, 1)
  slides.value.splice(j, 0, s)
  cur.value = j
}
function applyLayout(kind: string) {
  if (!kind) return
  pushHistory()
  const dark = ['#091540', '#052e16', '#2e1065', '#111827'].includes(slide.value.bg)
  const main = dark ? '#ffffff' : '#091540', sub = dark ? '#e2e8f0' : '#334155'
  if (kind === 'blank') slide.value.els = []
  else if (kind === 'title') slide.value.els = [
    mkEl({ text: slide.value.title, x: 64, y: 150, w: 832, h: 140, fontSize: 60, bold: true, color: main, align: 'center' }),
    mkEl({ text: 'Dòng giới thiệu ngắn', x: 164, y: 320, w: 632, h: 60, fontSize: 26, color: sub, align: 'center' }),
  ]
  else if (kind === 'bullets') slide.value.els = [titleEl(slide.value.title, main), bodyEl(['Ý chính 1', 'Ý chính 2', 'Ý chính 3'], sub)]
  else if (kind === 'two') slide.value.els = [
    titleEl(slide.value.title, main),
    mkEl({ text: 'Cột trái\n• Ý A\n• Ý B', x: 64, y: 190, w: 400, h: 260, fontSize: 27, color: sub }),
    mkEl({ text: 'Cột phải\n• Ý C\n• Ý D', x: 496, y: 190, w: 400, h: 260, fontSize: 27, color: sub }),
  ]
  else if (kind === 'quote') slide.value.els = [
    mkEl({ text: '“Câu nói nổi bật nhất của bài.”', x: 104, y: 170, w: 752, h: 160, fontSize: 46, bold: true, italic: true, color: main, align: 'center' }),
    mkEl({ text: '— Nguồn trích dẫn', x: 304, y: 360, w: 352, h: 50, fontSize: 22, color: sub, align: 'center' }),
  ]
  selId.value = ''
}
function applyTheme(t: typeof themes[number]) {
  pushHistory()
  slides.value.forEach(s => {
    s.bg = t.bg
    s.els.forEach(e => {
      if (e.type === 'text' || e.type === 'table' || e.type === 'chart') e.color = t.text
      if (e.type === 'shape' || e.type === 'chart' || e.type === 'table') e.fill = t.accent
    })
  })
  flash('Đã áp tông màu ' + t.name + ' cho toàn bài.')
}

// --- Phần tử ---
function addEl(e: El) { pushHistory(); slide.value.els.push(e); selId.value = e.id }
function addText(isTitle: boolean) {
  const dark = ['#091540', '#052e16', '#2e1065', '#111827'].includes(slide.value.bg)
  addEl(mkEl({
    text: isTitle ? 'Tiêu đề mới' : 'Chữ mới — bấm đúp để sửa',
    x: 90, y: isTitle ? 70 : 210, w: 760, h: isTitle ? 100 : 70,
    fontSize: isTitle ? 48 : 28, bold: isTitle, color: dark ? '#ffffff' : '#1a1b23',
  }))
}
function addShape() {
  const line = shapeKind.value === 'line'
  addEl(mkEl({ type: 'shape', shape: shapeKind.value, x: 320, y: line ? 270 : 180, w: line ? 320 : 260, h: line ? 8 : 170, fill: '#38bdf8' }))
}
function addImageFile(ev: Event) {
  const file = (ev.target as HTMLInputElement).files?.[0]
  if (!file) return
  const reader = new FileReader()
  reader.onload = () => addEl(mkEl({ type: 'image', src: String(reader.result), x: 240, y: 90, w: 480, h: 340 }))
  reader.readAsDataURL(file)
  ;(ev.target as HTMLInputElement).value = ''
}
function addImageUrl() {
  const url = prompt('Dán link ảnh (https://…)')
  if (url && /^https?:\/\//.test(url)) addEl(mkEl({ type: 'image', src: url, x: 240, y: 90, w: 480, h: 340 }))
  else if (url) flash('Link ảnh chưa đúng, cần bắt đầu bằng https://')
}
function addTable() {
  addEl(mkEl({
    type: 'table', x: 110, y: 130, w: 740, h: 280, fontSize: 24, color: '#1a1b23', fill: '#0037b0',
    rows: [['Hạng mục', 'Quý trước', 'Quý này'], ['Doanh thu', '100', '128'], ['Chi phí', '70', '76'], ['Lợi nhuận', '30', '52']],
  }))
}
function addChart() {
  addEl(mkEl({
    type: 'chart', text: 'Doanh thu theo quý', x: 150, y: 110, w: 660, h: 360, color: '#1a1b23', fill: '#0037b0',
    data: [{ label: 'Q1', value: 40 }, { label: 'Q2', value: 65 }, { label: 'Q3', value: 55 }, { label: 'Q4', value: 90 }],
  }))
}
function editElement(e: El) {
  selId.value = e.id
  if (e.type === 'text' || e.type === 'chart') {
    const t = prompt('Sửa nội dung', e.text)
    if (t !== null) { pushHistory(); e.text = t }
  } else flash('Sửa dữ liệu ở cột bên phải.')
}
function deleteElement() {
  if (!selected.value) return
  pushHistory()
  slide.value.els = slide.value.els.filter(e => e.id !== selId.value)
  selId.value = ''
}
function duplicateElement() {
  if (!selected.value) return
  pushHistory()
  const copy: El = JSON.parse(JSON.stringify(selected.value))
  copy.id = uid(); copy.x += 28; copy.y += 28
  slide.value.els.push(copy); selId.value = copy.id
}
function layer(dir: number) {
  const i = slide.value.els.findIndex(e => e.id === selId.value)
  const j = i + dir
  if (i < 0 || j < 0 || j >= slide.value.els.length) return
  pushHistory()
  const [e] = slide.value.els.splice(i, 1)
  slide.value.els.splice(j, 0, e)
}
function setTableText(text: string) {
  if (!selected.value) return
  pushHistory()
  selected.value.rows = text.split('\n').filter(l => l.trim()).map(l => l.split('|').map(c => c.trim()))
}
function setChartText(text: string) {
  if (!selected.value) return
  pushHistory()
  selected.value.data = text.split('\n').filter(l => l.trim()).map(l => {
    const [label, value] = l.split(':')
    return { label: (label || '').trim(), value: Number((value || '').replace(/[^\d.-]/g, '')) || 0 }
  })
}

// --- Kéo thả / đổi cỡ (chuột + cảm ứng) ---
function scaleFactor() {
  const rect = canvasRef.value?.getBoundingClientRect()
  return rect ? W / rect.width : 1
}
function pointerTrack(ev: PointerEvent, onMove: (dx: number, dy: number) => void) {
  const sx = ev.clientX, sy = ev.clientY, k = scaleFactor()
  const move = (e: PointerEvent) => onMove((e.clientX - sx) * k, (e.clientY - sy) * k)
  const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up) }
  addEventListener('pointermove', move); addEventListener('pointerup', up)
}
function startDrag(ev: PointerEvent, e: El) {
  selId.value = e.id
  const ox = e.x, oy = e.y
  let moved = false
  pointerTrack(ev, (dx, dy) => {
    if (!moved && Math.abs(dx) + Math.abs(dy) > 3) { pushHistory(); moved = true }
    e.x = Math.round(Math.max(-e.w + 40, Math.min(W - 40, ox + dx)))
    e.y = Math.round(Math.max(0, Math.min(H - 24, oy + dy)))
  })
}
function startResize(ev: PointerEvent, e: El) {
  const ow = e.w, oh = e.h
  pushHistory()
  pointerTrack(ev, (dx, dy) => {
    e.w = Math.round(Math.max(40, Math.min(W, ow + dx)))
    e.h = Math.round(Math.max(24, Math.min(H, oh + dy)))
  })
}

// --- AI miễn phí ---
function deckFromOutline(topic: string, items: { title: string; bullets: string[] }[]): Slide[] {
  const out: Slide[] = [mkSlide(topic, '#091540', [
    mkEl({ type: 'shape', shape: 'round', x: 64, y: 64, w: 120, h: 10, fill: '#38bdf8' }),
    mkEl({ text: topic, x: 64, y: 110, w: 832, h: 160, fontSize: 54, bold: true, color: '#ffffff' }),
    mkEl({ text: 'Bài thuyết trình tạo bằng AI miễn phí — Office Tiếng Việt', x: 64, y: 300, w: 800, h: 60, fontSize: 25, color: '#bae6fd' }),
  ])]
  items.forEach((item, i) => {
    const dark = i % 3 === 2
    out.push(mkSlide(item.title, dark ? '#091540' : '#ffffff', [
      titleEl(item.title, dark ? '#ffffff' : '#091540'),
      bodyEl(item.bullets.slice(0, 4), dark ? '#e2e8f0' : '#334155'),
      mkEl({ type: 'shape', shape: 'round', x: 64, y: 478, w: 90, h: 8, fill: '#38bdf8' }),
    ]))
  })
  return out
}
async function aiCreate() {
  const topic = aiPrompt.value.trim()
  if (!topic || aiBusy.value) return
  aiBusy.value = true
  flash('AI đang tạo bài…')
  const prompt = `Tạo dàn ý bài thuyết trình tiếng Việt về: "${topic}". Đúng ${aiCount.value - 1} mục nội dung (không tính trang bìa). Mỗi slide một thông điệp, tiêu đề là khẳng định mạnh, tối đa 4 ý, mỗi ý dưới 16 từ, ý chính rõ ràng. Chỉ trả về JSON array, không giải thích, dạng: [{"title":"...","bullets":["...","..."]}]`
  try {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 90000)
    const res = await fetch('https://text.pollinations.ai/openai', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: [{ role: 'user', content: prompt }], temperature: 0.7 }),
      signal: controller.signal,
    }).finally(() => clearTimeout(timer))
    if (!res.ok) throw new Error('HTTP ' + res.status)
    const data = await res.json()
    const text = String(data?.choices?.[0]?.message?.content || '')
    const match = text.match(/\[[\s\S]*\]/)
    const items = match ? JSON.parse(match[0]) : null
    if (!Array.isArray(items) || !items.length) throw new Error('AI trả về không đúng định dạng')
    pushHistory()
    deckTitle.value = topic
    slides.value = deckFromOutline(topic, items.map((it: any) => ({
      title: String(it?.title || 'Nội dung'),
      bullets: (Array.isArray(it?.bullets) ? it.bullets : []).map(String).filter(Boolean),
    })))
    cur.value = 0; selId.value = ''
    flash('AI đã tạo xong ' + slides.value.length + ' slide. Chủ sửa chữ/hình trực tiếp trên slide.')
  } catch {
    pushHistory()
    deckTitle.value = topic
    slides.value = deckFromOutline(topic, [
      { title: 'Vấn đề cần giải quyết', bullets: ['Bối cảnh hiện tại của ' + topic, 'Điểm đau lớn nhất cần xử lý', 'Vì sao phải làm ngay'] },
      { title: 'Giải pháp đề xuất', bullets: ['Cách làm chính, gọn và rõ', 'Bước 1: chuẩn bị', 'Bước 2: triển khai', 'Bước 3: đo kết quả'] },
      { title: 'Lợi ích mang lại', bullets: ['Tiết kiệm thời gian', 'Giảm chi phí', 'Tăng chất lượng rõ rệt'] },
      { title: 'Kế hoạch hành động', bullets: ['Tuần 1: khởi động', 'Tuần 2–3: triển khai', 'Tuần 4: tổng kết, cải tiến'] },
      { title: 'Kết luận', bullets: ['Thông điệp chính cần nhớ', 'Hành động tiếp theo ngay hôm nay'] },
    ].slice(0, Math.max(2, aiCount.value - 1)))
    cur.value = 0; selId.value = ''
    flash('AI miễn phí đang bận nên em dựng dàn ý mẫu trước — chủ sửa nội dung trực tiếp, hoặc bấm tạo lại sau ít phút.')
  } finally { aiBusy.value = false }
}

// --- Hiệu ứng chuyển slide ---
function applyTransitionAll() {
  pushHistory()
  slides.value.forEach(s => { s.transition = slide.value.transition })
  flash('Đã áp hiệu ứng chuyển slide cho toàn bài.')
}
const transitionXml: Record<Transition, string> = {
  none: '',
  fade: '<p:transition xmlns:p14="http://schemas.microsoft.com/office/powerpoint/2010/main" spd="med" p14:dur="700"><p:fade thruBlk="1"/></p:transition>',
  push: '<p:transition spd="med"><p:push dir="l"/></p:transition>',
  wipe: '<p:transition spd="med"><p:wipe dir="l"/></p:transition>',
  zoom: '<p:transition xmlns:p14="http://schemas.microsoft.com/office/powerpoint/2010/main" spd="med" p14:dur="700"><p:zoom thruBlk="1"/></p:transition>',
  split: '<p:transition spd="med"><p:split orient="horz" dir="out"/></p:transition>',
}

// --- Xuất / nhập / in / trình chiếu ---
function exportJson() {
  const blob = new Blob([JSON.stringify({ app: 'Office Tiếng Việt — Slide', title: deckTitle.value, slides: slides.value }, null, 2)], { type: 'application/json' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = (deckTitle.value || 'bai-thuyet-trinh').replace(/[^\p{L}\p{N} -]/gu, '').trim().replace(/\s+/g, '-') + '.json'
  a.click()
  URL.revokeObjectURL(a.href)
}
function commitFontSize(ev: Event) { ev.preventDefault(); ev.stopPropagation(); const v=Number((ev.target as HTMLInputElement).value); if(selected.value && Number.isFinite(v) && v>0) selected.value.fontSize=Math.min(200,Math.max(8,Math.round(v))) }
async function importPptx(ev: Event) { const f=(ev.target as HTMLInputElement).files?.[0]; if(!f) return; try { const deck=await openPptxFile(f); const parsed=normalize(deck.slides); if(parsed){pushHistory();slides.value=parsed;deckTitle.value=deck.title;cur.value=0;selId.value='';flash('Đã mở '+f.name)} } catch { flash('Không mở được file PPTX này.') } }
function importJson(ev: Event) {
  const file = (ev.target as HTMLInputElement).files?.[0]
  if (!file) return
  file.text().then(text => {
    const data = JSON.parse(text)
    const deck = normalize(Array.isArray(data) ? data : data.slides)
    if (!deck) { flash('File JSON không đúng định dạng bài thuyết trình.'); return }
    pushHistory()
    slides.value = deck
    if (data.title) deckTitle.value = String(data.title)
    cur.value = 0; selId.value = ''
    flash('Đã nhập bài gồm ' + deck.length + ' slide.')
  }).catch(() => flash('Không đọc được file JSON này.'))
  ;(ev.target as HTMLInputElement).value = ''
}
async function exportPptx() {
  if (pptxBusy.value) return
  pptxBusy.value = true
  flash('Đang xuất file PPTX…')
  try {
    const [{ default: PptxGenJS }, { default: JSZip }] = await Promise.all([import('pptxgenjs'), import('jszip')])
    const pptx: any = new PptxGenJS()
    pptx.layout = 'LAYOUT_WIDE' // 13.33 x 7.5 inch (16:9)
    pptx.title = deckTitle.value
    pptx.author = 'Huỳnh Anh Khoa — Office Tiếng Việt'
    const sx = (v: number) => v / W * 13.333, sy = (v: number) => v / H * 7.5
    const hex = (c: string) => (c || '#000000').replace('#', '').slice(0, 6).toUpperCase()
    const shapeMap: Record<string, string> = { rect: 'rect', round: 'roundRect', circle: 'ellipse', triangle: 'triangle', line: 'rect', arrow: 'rightArrow' }
    for (const s of slides.value) {
      const sl = pptx.addSlide()
      sl.background = { color: hex(s.bg) }
      for (const e of s.els) {
        const box = { x: sx(e.x), y: sy(e.y), w: Math.max(sx(e.w), 0.1), h: Math.max(sy(e.h), 0.05), rotate: e.rotate || 0, transparency: Math.round((1 - e.opacity) * 100) }
        try {
          if (e.type === 'text') {
            sl.addText(e.text, { ...box, fontSize: Math.max(8, Math.round(e.fontSize * 0.75)), fontFace: e.fontFamily, color: hex(e.color), bold: e.bold, italic: e.italic, underline: e.underline ? { style: 'sng' } : undefined, align: e.align, valign: 'top', margin: 0, lineSpacingMultiple: 1.15 })
          } else if (e.type === 'shape') {
            sl.addShape(shapeMap[e.shape] || 'rect', { ...box, fill: { color: hex(e.fill) }, line: { type: 'none' } })
          } else if (e.type === 'image' && e.src) {
            sl.addImage(e.src.startsWith('data:') ? { data: e.src, ...box } : { path: e.src, ...box })
          } else if (e.type === 'table' && e.rows.length) {
            const rows = e.rows.map((row, r) => row.map(cell => ({
              text: cell,
              options: { fontSize: Math.max(9, Math.round(e.fontSize * 0.6)), fontFace: e.fontFamily, bold: r === 0, color: r === 0 ? 'FFFFFF' : hex(e.color), fill: { color: r === 0 ? hex(e.fill) : 'FFFFFF' }, valign: 'middle' },
            })))
            sl.addTable(rows, { x: box.x, y: box.y, w: box.w, h: box.h, border: { type: 'solid', color: 'CBD5E1', pt: 1 } })
          } else if (e.type === 'chart' && e.data.length) {
            sl.addChart(pptx.ChartType.bar, [{ name: e.text || 'Dữ liệu', labels: e.data.map(d => d.label), values: e.data.map(d => d.value) }],
              { x: box.x, y: box.y, w: box.w, h: box.h, barDir: 'col', chartColors: [hex(e.fill)], showTitle: !!e.text, title: e.text, titleColor: hex(e.color), titleFontSize: 16, showLegend: false, showValue: true, dataLabelColor: hex(e.color), catAxisLabelColor: hex(e.color), valAxisLabelColor: hex(e.color) })
          }
        } catch { /* bỏ qua phần tử lỗi (vd ảnh link hỏng) để file vẫn xuất được */ }
      }
      if (s.notes) sl.addNotes(s.notes)
    }
    let blob = await pptx.write({ outputType: 'blob' }) as Blob
    // pptxgenjs không có API hiệu ứng chuyển slide: chèn XML transition vào từng slide trong gói PPTX
    try {
      const zip = await JSZip.loadAsync(blob)
      for (let i = 0; i < slides.value.length; i++) {
        const xml = transitionXml[slides.value[i].transition]
        const file = zip.file(`ppt/slides/slide${i + 1}.xml`)
        if (!xml || !file) continue
        let text = await file.async('string')
        if (!text.includes('<p:transition')) {
          // transition phải nằm sau timing (nếu có) và trước extLst; chèn ngay trước </p:sld> khi không có extLst
          text = text.includes('<p:extLst>') ? text.replace('<p:extLst>', xml + '<p:extLst>') : text.replace('</p:sld>', xml + '</p:sld>')
          zip.file(`ppt/slides/slide${i + 1}.xml`, text)
        }
      }
      blob = await zip.generateAsync({ type: 'blob', mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' })
    } catch { /* giữ file gốc nếu chèn hiệu ứng lỗi */ }
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = (deckTitle.value || 'bai-thuyet-trinh').replace(/[^\p{L}\p{N} -]/gu, '').trim().replace(/\s+/g, '-') + '.pptx'
    a.click()
    URL.revokeObjectURL(a.href)
    flash('Đã xuất PPTX gồm ' + slides.value.length + ' slide (kèm hiệu ứng chuyển slide). Mở bằng PowerPoint để kiểm tra.')
  } catch (err) {
    flash('Xuất PPTX thất bại: ' + (err instanceof Error ? err.message : 'lỗi không rõ') + '. Hãy thử xuất JSON để giữ bản sao.')
  } finally { pptxBusy.value = false }
}
function printPdf() { save(); flash('Trong hộp in, chọn “Lưu dưới dạng PDF”.'); window.setTimeout(() => window.print(), 150) }
function startPresent() { present.value = true }
function presentNext() { if (cur.value < slides.value.length - 1) cur.value++; else present.value = false }
function presentPrev() { if (cur.value > 0) cur.value-- }

function onKey(e: KeyboardEvent) {
  const tag = (e.target as HTMLElement)?.tagName
  const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT'
  if (present.value) {
    if (e.key === 'Escape') present.value = false
    else if (['ArrowRight', 'ArrowDown', ' ', 'PageDown'].includes(e.key)) { e.preventDefault(); presentNext() }
    else if (['ArrowLeft', 'ArrowUp', 'PageUp'].includes(e.key)) presentPrev()
    return
  }
  if (typing) return
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undo() }
  else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); redo() }
  else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); save(true) }
  else if ((e.key === 'Delete' || e.key === 'Backspace') && selId.value) deleteElement()
  else if (e.key === 'ArrowDown' && selected.value) selected.value.y += 4
  else if (e.key === 'ArrowUp' && selected.value) selected.value.y -= 4
  else if (e.key === 'ArrowLeft' && selected.value) selected.value.x -= 4
  else if (e.key === 'ArrowRight' && selected.value) selected.value.x += 4
}
onMounted(() => addEventListener('keydown', onKey))
onBeforeUnmount(() => removeEventListener('keydown', onKey))
</script>

<style scoped>
.app{position:fixed;inset:0;z-index:9000;background:#eef1f6;font-family:'Segoe UI',Arial,sans-serif;color:#1a1b23;display:flex;flex-direction:column}
.topbar{min-height:52px;background:#fff;display:flex;gap:8px;align-items:center;padding:6px 12px;flex-wrap:wrap;box-shadow:0 1px 6px #0001}
.deck-title{font-size:16px;font-weight:700;border:1px solid transparent;border-radius:8px;padding:7px 10px;min-width:210px}
.deck-title:hover,.deck-title:focus{border-color:#cbd5e1;outline:none}
.saved{font-size:12px;color:#64748b}.spacer{flex:1}
.btn{padding:8px 12px;border-radius:9px;border:1px solid #d7dde8;background:#fff;cursor:pointer;font-size:14px;display:inline-flex;align-items:center;gap:4px}
.btn:hover:not(:disabled){border-color:#0037b0;color:#0037b0}.btn:disabled{opacity:.4;cursor:default}
.btn.primary{background:#0037b0;color:#fff;border-color:#0037b0}.btn.primary:hover:not(:disabled){color:#fff;background:#1d4ed8}
.btn.ai{background:#091540;color:#7dd3fc;border-color:#091540}.btn.danger:hover{border-color:#dc2626;color:#dc2626}
.btn.on{background:#dbeafe;border-color:#0037b0}.btn.wide{width:100%;justify-content:center}
.file-btn{cursor:pointer}
.ai-bar{display:flex;gap:10px;align-items:center;padding:10px 14px;background:#091540;color:#e0f2fe;flex-wrap:wrap}
.ai-bar input{flex:1;min-width:260px;padding:10px 14px;border-radius:999px;border:1px solid #253d8f;font-size:15px}
.ai-bar select{padding:9px;border-radius:9px}.ai-bar small{color:#93c5fd}
.notice{margin:0;padding:8px 14px;background:#fef9c3;color:#713f12;font-size:14px}
.toolbar{display:flex;gap:8px;align-items:center;padding:8px 12px;background:#f8fafc;border-bottom:1px solid #e2e8f0;flex-wrap:wrap}
.sep{width:1px;height:24px;background:#cbd5e1}.sel{padding:8px;border-radius:9px;border:1px solid #d7dde8}
.hint{font-size:13px;color:#64748b}
main{flex:1;display:flex;min-height:0}
.slides{width:196px;background:#fff;border-right:1px solid #e2e8f0;padding:12px;overflow:auto}
.thumb{border:2px solid #e5e7eb;border-radius:12px;padding:6px;margin-bottom:10px;cursor:pointer;background:#fff}
.thumb.on{border-color:#0037b0;box-shadow:0 4px 14px #0037b022}
.thumb-canvas{position:relative;aspect-ratio:16/9;border-radius:7px;overflow:hidden;border:1px solid #e5e7eb}
.mini{position:absolute;white-space:pre-wrap;word-break:break-word}
.thumb-meta{display:flex;gap:7px;align-items:center;padding:6px 2px 2px;font-size:13px}
.thumb-meta span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.thumb-actions{display:flex;gap:4px}.thumb-actions button{flex:1;border:1px solid #e5e7eb;background:#f8fafc;border-radius:6px;cursor:pointer;padding:2px}
.stage{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;padding:18px;overflow:auto}
.canvas{position:relative;width:min(960px,100%);aspect-ratio:16/9;border-radius:12px;box-shadow:0 14px 44px #0f172a33;overflow:hidden;container-type:inline-size;flex:none}
.stage-foot{font-size:13px;color:#64748b}
.empty{position:absolute;inset:0;display:grid;place-items:center;color:#94a3b8;font-size:18px;padding:20px;text-align:center}
.el{position:absolute;cursor:move;touch-action:none}
.el.selected{outline:2px solid #38bdf8;outline-offset:2px}
.text-el{width:100%;height:100%;white-space:pre-wrap;word-break:break-word;line-height:1.28;overflow:hidden}
.shape-el{width:100%;height:100%}
.shape-triangle{clip-path:polygon(50% 0,100% 100%,0 100%)}
.shape-arrow{clip-path:polygon(0 35%,65% 35%,65% 10%,100% 50%,65% 90%,65% 65%,0 65%)}
.img-el{width:100%;height:100%;object-fit:cover;border-radius:10px;display:block}
.table-el{width:100%;height:100%;border-collapse:collapse;background:#fff}
.table-el td{border:1px solid #cbd5e1;padding:.45em .6em;vertical-align:middle}
.table-el td.head{font-weight:700}
.chart-el{width:100%;height:100%;display:flex;flex-direction:column;padding:2%}
.chart-title{font-weight:700;text-align:center;margin-bottom:2%}
.bars{flex:1;display:flex;align-items:flex-end;gap:4%;padding:0 3%}
.bar-wrap{flex:1;height:100%;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;gap:4px}
.bar{width:72%;border-radius:8px 8px 0 0;min-height:4px}
.bar-val{font-weight:700}.bar-lab{white-space:nowrap}
.resize{position:absolute;right:-9px;bottom:-9px;width:18px;height:18px;border-radius:50%;background:#fff;border:3px solid #0037b0;cursor:nwse-resize;touch-action:none}
.panel{width:264px;background:#fff;border-left:1px solid #e2e8f0;padding:14px;overflow:auto}
.panel h3{margin:16px 0 10px;font-size:14px;text-transform:uppercase;letter-spacing:.04em;color:#0037b0}
.panel h3:first-child{margin-top:0}
.panel label{display:block;font-size:13px;color:#475569;margin-bottom:12px}
.panel input[type=text],.panel input:not([type]),.panel textarea,.panel select,.panel input[type=number]{width:100%;margin-top:5px;padding:8px;border:1px solid #d7dde8;border-radius:8px;font:inherit;box-sizing:border-box}
.panel input[type=color]{width:52px;height:32px;border:none;background:none;vertical-align:middle;cursor:pointer}
.panel input[type=range]{width:100%}
.swatches{display:flex;flex-wrap:wrap;gap:6px;margin:-4px 0 12px}
.swatches button{width:26px;height:26px;border-radius:8px;border:1px solid #cbd5e1;cursor:pointer}
.themes{display:grid;grid-template-columns:1fr 1fr;gap:7px;margin-bottom:12px}
.themes button{padding:9px 4px;border-radius:9px;border:1px solid #cbd5e1;cursor:pointer;font-weight:600}
.row{display:flex;gap:6px;margin-bottom:12px}.row.wrap{flex-wrap:wrap}
.grid2{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.present{position:fixed;inset:0;z-index:9999;background:#020617;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:18px}
.present-canvas{width:min(1280px,96vw);max-height:82vh}
.present-bar{display:flex;gap:14px;align-items:center;color:#e2e8f0}
.present-bar button{padding:9px 16px;border-radius:999px;border:1px solid #334155;background:#0f172a;color:#fff;cursor:pointer}
.present-notes{color:#94a3b8;margin:0;max-width:900px;text-align:center}
.trans-fade{animation:transFade .6s ease both}.trans-push{animation:transPush .55s ease both}
.trans-wipe{animation:transWipe .6s ease both}.trans-zoom{animation:transZoom .55s ease both}
.trans-split{animation:transSplit .6s ease both}
@keyframes transFade{from{opacity:0}to{opacity:1}}
@keyframes transPush{from{opacity:.4;transform:translateX(70px)}to{opacity:1;transform:none}}
@keyframes transWipe{from{clip-path:inset(0 100% 0 0)}to{clip-path:inset(0 0 0 0)}}
@keyframes transZoom{from{opacity:0;transform:scale(.82)}to{opacity:1;transform:scale(1)}}
@keyframes transSplit{from{clip-path:inset(50% 0 50% 0)}to{clip-path:inset(0 0 0 0)}}
.print-area{display:none}
@media(max-width:900px){
  .slides{width:118px;padding:8px}.panel{display:none}.deck-title{min-width:140px}.saved{display:none}
  .stage{padding:10px}.hint{display:none}
}
@media print{
  .app{position:static;background:#fff}
  .topbar,.ai-bar,.notice,.toolbar,main,.present{display:none!important}
  .print-area{display:block}
  .print-slide{width:100%;box-shadow:none;border-radius:0;page-break-after:always;break-after:page}
  @page{size:landscape;margin:8mm}
}
</style>
