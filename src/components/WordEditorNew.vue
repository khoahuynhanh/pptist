<template>
  <div class="word-app">
    <header class="word-bar">
      <button class="icon-btn" title="Trang chủ Office Tiếng Việt" @click="$emit('home')">⌂</button>
      <input class="word-title" v-model="docTitle" aria-label="Tên văn bản" />
      <span class="saved">{{ savedAt ? 'Đã lưu ' + savedAt : 'Tự lưu trên trình duyệt' }}</span>
      <span class="spacer"></span>
      <label class="btn">📂 Mở DOCX/.txt/.html<input type="file" accept=".docx,.txt,.html,.htm,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain,text/html" hidden @change="openTextFile" /></label>
      <button class="btn" @click="save(true)">💾 Lưu</button>
      <button class="btn primary" :disabled="docxBusy" @click="exportDocx">{{ docxBusy ? 'Đang xuất…' : '⬇ Tải DOCX' }}</button>
      <button class="btn" @click="printPdf">🖨 In / PDF</button>
    </header>

    <div class="ribbon-tabs">
      <span :class="{ active: ribbonTab === 'home' }" @click="ribbonTab = 'home'">Trang chủ</span>
      <span :class="{ active: ribbonTab === 'insert' }" @click="ribbonTab = 'insert'">Chèn</span>
      <span :class="{ active: ribbonTab === 'layout' }" @click="ribbonTab = 'layout'">Bố cục</span>
    </div>

    <div class="ribbon" v-if="ribbonTab === 'home'">
      <div class="ribbon-group">
        <div class="ribbon-row">
          <select v-model="fontName" @change="exec('fontName', fontName)" aria-label="Font chữ">
            <option>Times New Roman</option><option>Arial</option><option>Calibri</option>
            <option>Segoe UI</option><option>Georgia</option><option>Courier New</option>
          </select>
          <select v-model.number="fontPt" @change="applyFontSize" aria-label="Cỡ chữ">
            <option v-for="n in [8,9,10,11,12,13,14,16,18,20,24,28,32,36,48]" :key="n" :value="n">{{ n }}</option>
          </select>
          <button title="Tăng cỡ chữ" @mousedown.prevent @click="bumpSize(2)">A⁺</button>
          <button title="Giảm cỡ chữ" @mousedown.prevent @click="bumpSize(-2)">A⁻</button>
          <button title="Xóa định dạng" @mousedown.prevent @click="exec('removeFormat')">A⌫</button>
        </div>
        <div class="ribbon-row">
          <button class="b" title="Đậm (Ctrl+B)" @mousedown.prevent @click="exec('bold')">B</button>
          <button class="i" title="Nghiêng (Ctrl+I)" @mousedown.prevent @click="exec('italic')">I</button>
          <button class="u" title="Gạch chân (Ctrl+U)" @mousedown.prevent @click="exec('underline')">U</button>
          <button class="s" title="Gạch ngang" @mousedown.prevent @click="exec('strikeThrough')">ab</button>
          <button title="Chỉ số dưới" @mousedown.prevent @click="exec('subscript')">x₂</button>
          <button title="Chỉ số trên" @mousedown.prevent @click="exec('superscript')">x²</button>
          <label class="color-btn" title="Màu chữ">A<input type="color" v-model="textColor" @input="exec('foreColor', textColor)" /></label>
          <label class="color-btn hl" title="Tô sáng">A<input type="color" v-model="highlight" @input="exec('hiliteColor', highlight)" /></label>
        </div>
        <div class="ribbon-label">Font chữ</div>
      </div>
      <div class="ribbon-group">
        <div class="ribbon-row">
          <button title="Danh sách dấu chấm" @mousedown.prevent @click="exec('insertUnorderedList')">☰•</button>
          <button title="Danh sách đánh số" @mousedown.prevent @click="exec('insertOrderedList')">☰1</button>
          <button title="Giảm thụt lề" @mousedown.prevent @click="exec('outdent')">⇤</button>
          <button title="Tăng thụt lề" @mousedown.prevent @click="exec('indent')">⇥</button>
          <select v-model="heading" @change="applyHeading" aria-label="Kiểu đoạn">
            <option value="p">Đoạn thường</option><option value="h1">Tiêu đề 1</option>
            <option value="h2">Tiêu đề 2</option><option value="h3">Tiêu đề 3</option>
            <option value="blockquote">Trích dẫn</option>
          </select>
        </div>
        <div class="ribbon-row">
          <button title="Căn trái" @mousedown.prevent @click="exec('justifyLeft')">☰</button>
          <button title="Căn giữa" @mousedown.prevent @click="exec('justifyCenter')">≡</button>
          <button title="Căn phải" @mousedown.prevent @click="exec('justifyRight')">☰</button>
          <button title="Căn đều hai bên" @mousedown.prevent @click="exec('justifyFull')">☰</button>
          <label class="inline">Giãn dòng
            <select v-model.number="lineHeight" @change="applyLineHeight">
              <option :value="1">1.0</option><option :value="1.15">1.15</option>
              <option :value="1.5">1.5</option><option :value="2">2.0</option>
            </select>
          </label>
          <button title="Hoàn tác" @mousedown.prevent @click="exec('undo')">↶</button>
          <button title="Làm lại" @mousedown.prevent @click="exec('redo')">↷</button>
        </div>
        <div class="ribbon-label">Đoạn văn</div>
      </div>
      <div class="ribbon-group">
        <div class="ribbon-row">
          <input class="find" v-model="findText" placeholder="Tìm…" aria-label="Tìm" />
          <input class="find" v-model="replaceText" placeholder="Thay bằng…" aria-label="Thay bằng" />
        </div>
        <div class="ribbon-row">
          <button @click="findNext">Tìm tiếp</button>
          <button @click="replaceAll">Thay tất cả</button>
        </div>
        <div class="ribbon-label">Tìm &amp; thay</div>
      </div>
    </div>

    <div class="ribbon" v-else-if="ribbonTab === 'insert'">
      <div class="ribbon-group"><div class="ribbon-row big">
        <button @click="insertTable"><b>▦</b><span>Bảng</span></button>
        <label class="big-btn"><b>🖼</b><span>Hình ảnh</span><input type="file" accept="image/*" hidden @change="insertImageFile" /></label>
        <button @click="insertImageUrl"><b>🔗</b><span>Ảnh từ link</span></button>
        <button @click="insertLink"><b>⛓</b><span>Liên kết</span></button>
        <button @click="insertHtml('<hr/>')"><b>─</b><span>Đường kẻ</span></button>
        <button @click="insertPageBreak"><b>↵</b><span>Ngắt trang</span></button>
        <button @click="insertDate"><b>📅</b><span>Ngày tháng</span></button>
        <button @click="insertSignature"><b>✒</b><span>Khối ký tên</span></button>
      </div><div class="ribbon-label">Chèn</div></div>
    </div>

    <div class="ribbon" v-else>
      <div class="ribbon-group"><div class="ribbon-row">
        <label class="inline">Khổ giấy
          <select v-model="paper"><option value="A4">A4</option><option value="A5">A5</option><option value="Letter">Letter</option></select>
        </label>
        <label class="inline">Hướng
          <select v-model="orientation"><option value="portrait">Dọc</option><option value="landscape">Ngang</option></select>
        </label>
        <label class="inline">Lề
          <select v-model="marginPreset">
            <option value="admin">Hành chính VN</option><option value="normal">Thường</option>
            <option value="narrow">Hẹp</option><option value="wide">Rộng</option>
          </select>
        </label>
      </div><div class="ribbon-row">
        <button @click="insertPageBreak">↵ Ngắt trang</button>
        <label class="inline"><input type="checkbox" v-model="showRuler" /> Thước kẻ</label>
        <label class="inline">Thu phóng
          <select v-model.number="zoom"><option :value="0.7">70%</option><option :value="0.85">85%</option><option :value="1">100%</option><option :value="1.2">120%</option></select>
        </label>
      </div><div class="ribbon-label">Thiết lập trang</div></div>
      <div class="ribbon-group"><div class="ribbon-row">
        <label class="inline">Đầu trang<input class="find wide" v-model="headerText" placeholder="Chữ đầu mỗi trang in" /></label>
      </div><div class="ribbon-row">
        <label class="inline">Cuối trang<input class="find wide" v-model="footerText" placeholder="Chữ cuối trang / số trang" /></label>
      </div><div class="ribbon-label">Đầu / cuối trang (khi in)</div></div>
    </div>

    <p v-if="notice" class="notice">{{ notice }}</p>

    <div class="word-main">
      <aside class="word-pages">
        <div class="pages-head">Trang</div>
        <div v-for="n in pageCount" :key="n" class="page-thumb" :class="{ active: n === activePage }" @click="goPage(n)">
          <span class="page-num">{{ String(n).padStart(2, '0') }}</span>
          <div class="page-sheet"><i></i><i></i><i></i><i class="short"></i></div>
        </div>
      </aside>

      <div ref="scrollRef" class="word-scroll" @scroll="onScroll">
        <div v-if="showRuler" class="ruler" :style="{ width: pageW + 'mm' }"><span v-for="cm in rulerMarks" :key="cm" :style="{ left: cm * 10 + 'mm' }">{{ cm }}</span></div>
        <div class="sheet-wrap" :style="{ transform: `scale(${zoom})` }">
          <div ref="editorRef" class="sheet" contenteditable="true" spellcheck="false"
            :style="sheetStyle" @input="onInput" @keyup="syncSelection" @mouseup="syncSelection"></div>
        </div>
      </div>

      <aside class="word-panel">
        <h4>AI VIẾT VĂN BẢN MIỄN PHÍ</h4>
        <textarea v-model="aiPrompt" rows="3" placeholder="Ví dụ: viết đơn xin nghỉ phép 2 ngày vì việc gia đình"></textarea>
        <button class="panel-btn" :disabled="aiBusy || !aiPrompt.trim()" @click="aiWrite">{{ aiBusy ? 'AI đang viết…' : '✦ AI viết và chèn vào văn bản' }}</button>

        <h4>KIỂM TRA CHÍNH TẢ</h4>
        <button class="panel-btn" :disabled="spellBusy" @click="spellCheck">{{ spellBusy ? 'Đang kiểm tra…' : '✓ Kiểm tra lỗi chính tả tiếng Việt' }}</button>
        <div class="spell-result" v-if="spellResult">{{ spellResult }}</div>

        <h4>MẪU VĂN BẢN HÀNH CHÍNH</h4>
        <button class="tpl" v-for="t in templates" :key="t.name" @click="insertTemplate(t)">{{ t.name }}</button>
        <p class="panel-note">Mẫu theo thể thức Nghị định 30/2020/NĐ-CP: quốc hiệu, tiêu ngữ, địa danh ngày tháng, kính gửi, ký tên. Bấm mẫu sẽ chèn tại vị trí con trỏ.</p>
      </aside>
    </div>

    <footer class="word-status">
      <span>Trang {{ activePage }} / {{ pageCount }} (ước tính)</span>
      <span>{{ wordCount }} từ · {{ charCount }} ký tự</span>
      <span>{{ paper }} {{ orientation === 'portrait' ? 'dọc' : 'ngang' }}</span>
      <span class="spacer"></span>
      <span>Office Tiếng Việt — Văn bản tự viết</span>
    </footer>
    <div class="print-head">{{ headerText }}</div>
    <div class="print-foot">{{ footerText }}</div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'

defineEmits<{ home: [] }>()

const editorRef = ref<HTMLElement | null>(null)
const scrollRef = ref<HTMLElement | null>(null)
const ribbonTab = ref<'home' | 'insert' | 'layout'>('home')
const docTitle = ref('Văn bản chưa đặt tên')
const savedAt = ref('')
const notice = ref('')
const fontName = ref('Times New Roman')
const fontPt = ref(13)
const textColor = ref('#1a1b23')
const highlight = ref('#fef08a')
const heading = ref('p')
const lineHeight = ref(1.5)
const findText = ref('')
const replaceText = ref('')
const paper = ref<'A4' | 'A5' | 'Letter'>('A4')
const orientation = ref<'portrait' | 'landscape'>('portrait')
const marginPreset = ref<'admin' | 'normal' | 'narrow' | 'wide'>('admin')
const showRuler = ref(true)
const zoom = ref(0.85)
const headerText = ref('')
const footerText = ref('')
const pageCount = ref(1)
const activePage = ref(1)
const wordCount = ref(0)
const charCount = ref(0)
const aiPrompt = ref('')
const aiBusy = ref(false)
const spellBusy = ref(false)
const spellResult = ref('')
const docxBusy = ref(false)

const paperSize = computed(() => {
  const base = { A4: [210, 297], A5: [148, 210], Letter: [216, 279] }[paper.value]
  return orientation.value === 'portrait' ? base : [base[1], base[0]]
})
const pageW = computed(() => paperSize.value[0])
const margins = computed(() => ({
  admin: { top: 20, right: 18, bottom: 20, left: 32 },
  normal: { top: 20, right: 20, bottom: 20, left: 25 },
  narrow: { top: 12, right: 12, bottom: 12, left: 15 },
  wide: { top: 25, right: 25, bottom: 25, left: 35 },
}[marginPreset.value]))
const sheetStyle = computed(() => ({
  width: paperSize.value[0] + 'mm',
  minHeight: paperSize.value[1] + 'mm',
  padding: `${margins.value.top}mm ${margins.value.right}mm ${margins.value.bottom}mm ${margins.value.left}mm`,
  fontFamily: `'${fontName.value}', serif`,
  lineHeight: String(lineHeight.value),
}))
const rulerMarks = computed(() => Array.from({ length: Math.floor(pageW.value / 10) }, (_, i) => i + 1))

function flash(msg: string) {
  notice.value = msg
  window.setTimeout(() => { if (notice.value === msg) notice.value = '' }, 6000)
}
function editor(): HTMLElement | null { return editorRef.value }
function focusEditor() { editor()?.focus() }

// --- Định dạng (execCommand của trình duyệt, code tự viết quanh nó) ---
function exec(cmd: string, value?: string) {
  focusEditor()
  document.execCommand('styleWithCSS', false, 'true')
  document.execCommand(cmd, false, value)
  onInput()
}
function applyFontSize() {
  // execCommand fontSize chỉ có 1-7; dùng span tự tạo để đúng pt
  focusEditor()
  const sel = window.getSelection()
  if (!sel || sel.isCollapsed) { flash('Hãy bôi đen đoạn chữ cần đổi cỡ trước.'); return }
  const span = document.createElement('span')
  span.style.fontSize = fontPt.value + 'pt'
  try { sel.getRangeAt(0).surroundContents(span) } catch { document.execCommand('insertHTML', false, `<span style="font-size:${fontPt.value}pt">${sel.toString()}</span>`) }
  onInput()
}
function bumpSize(delta: number) {
  fontPt.value = Math.max(8, Math.min(48, fontPt.value + delta))
  applyFontSize()
}
function applyHeading() { exec('formatBlock', heading.value) }
function applyLineHeight() { onInput() }
function syncSelection() {
  try {
    if (document.queryCommandValue('fontName')) fontName.value = document.queryCommandValue('fontName').replace(/['"]/g, '')
  } catch { /* bỏ qua */ }
}

// --- Chèn ---
function insertHtml(html: string) {
  focusEditor()
  document.execCommand('insertHTML', false, html)
  onInput()
}
function insertTable() {
  const rows = Math.min(20, Math.max(1, Number(prompt('Số hàng của bảng', '3')) || 0))
  const cols = Math.min(10, Math.max(1, Number(prompt('Số cột của bảng', '3')) || 0))
  if (!rows || !cols) return
  let html = '<table class="doc-table"><tbody>'
  for (let r = 0; r < rows; r++) {
    html += '<tr>' + Array.from({ length: cols }, (_, c) =>
      `<td>${r === 0 ? `<b>Tiêu đề ${c + 1}</b>` : '&nbsp;'}</td>`).join('') + '</tr>'
  }
  insertHtml(html + '</tbody></table><p></p>')
}
function insertImageFile(ev: Event) {
  const file = (ev.target as HTMLInputElement).files?.[0]
  if (!file) return
  const reader = new FileReader()
  reader.onload = () => insertHtml(`<p style="text-align:center"><img src="${reader.result}" style="max-width:100%" alt="Ảnh chèn trong văn bản"/></p><p></p>`)
  reader.readAsDataURL(file)
  ;(ev.target as HTMLInputElement).value = ''
}
function insertImageUrl() {
  const url = prompt('Dán link ảnh (https://…)')
  if (url && /^https?:\/\//.test(url)) insertHtml(`<p style="text-align:center"><img src="${url}" style="max-width:100%" alt=""/></p><p></p>`)
  else if (url) flash('Link ảnh chưa đúng, cần bắt đầu bằng https://')
}
function insertLink() {
  const url = prompt('Dán địa chỉ liên kết (https://…)')
  if (!url) return
  const sel = window.getSelection()
  if (sel && !sel.isCollapsed) exec('createLink', url)
  else insertHtml(`<a href="${url}">${url}</a>&nbsp;`)
}
function insertPageBreak() { insertHtml('<div class="page-break"></div><p></p>') }
function insertDate() {
  const d = new Date()
  insertHtml(`ngày ${d.getDate()} tháng ${d.getMonth() + 1} năm ${d.getFullYear()}&nbsp;`)
}
function insertSignature() {
  insertHtml('<table class="sign-table"><tbody><tr><td style="width:55%"></td><td style="text-align:center"><i>…, ngày … tháng … năm …</i><br/><b>NGƯỜI KÝ</b><br/><i>(Ký, ghi rõ họ tên)</i><br/><br/><br/><b>……………………</b></td></tr></tbody></table><p></p>')
}

// --- Mẫu hành chính Việt Nam (Nghị định 30/2020/NĐ-CP) ---
const quocHieu = `<p style="text-align:center"><b>CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</b><br/><b>Độc lập - Tự do - Hạnh phúc</b><br/>───────────────</p>`
const diaDanh = `<p style="text-align:right"><i>…………, ngày … tháng … năm …</i></p>`
const kyTen = `<table class="sign-table"><tbody><tr><td style="width:55%"></td><td style="text-align:center"><b>NGƯỜI LÀM ĐƠN</b><br/><i>(Ký, ghi rõ họ tên)</i><br/><br/><br/><b>……………………</b></td></tr></tbody></table>`
const templates = [
  { name: 'Đơn xin việc', body: `${quocHieu}${diaDanh}<p style="text-align:center"><b>ĐƠN XIN VIỆC</b></p><p>Kính gửi: Ban Giám đốc Công ty ……………………</p><p>Tôi tên là: …………………… Sinh năm: …………</p><p>Địa chỉ: …………………… Điện thoại: ……………………</p><p>Qua thông tin tuyển dụng, tôi được biết Quý công ty đang tuyển vị trí …………………… Tôi nhận thấy trình độ và kinh nghiệm của mình phù hợp với yêu cầu công việc.</p><p>Tôi cam kết làm việc nghiêm túc, tuân thủ nội quy của công ty. Kính mong Quý công ty xem xét và tạo điều kiện cho tôi được làm việc.</p><p>Tôi xin chân thành cảm ơn!</p>${kyTen}` },
  { name: 'Đơn xin nghỉ phép', body: `${quocHieu}${diaDanh}<p style="text-align:center"><b>ĐƠN XIN NGHỈ PHÉP</b></p><p>Kính gửi: ……………………</p><p>Tôi tên là: …………………… Chức vụ: ……………………</p><p>Nay tôi làm đơn này kính xin được nghỉ phép từ ngày …… đến ngày …… với lý do: ……………………</p><p>Trong thời gian nghỉ, tôi đã bàn giao công việc cho …………………… và cam kết hoàn thành các công việc còn tồn đọng sau khi trở lại.</p><p>Kính mong được sự chấp thuận. Tôi xin chân thành cảm ơn!</p>${kyTen}` },
  { name: 'Biên bản cuộc họp', body: `${quocHieu}${diaDanh}<p style="text-align:center"><b>BIÊN BẢN CUỘC HỌP</b></p><p>Thời gian: …… giờ …… phút, ngày …… tháng …… năm ……</p><p>Địa điểm: ……………………</p><p>Thành phần tham dự: ……………………</p><p>Chủ trì: …………………… Thư ký: ……………………</p><p><b>Nội dung cuộc họp:</b></p><p>1. ……………………</p><p>2. ……………………</p><p><b>Kết luận:</b> ……………………</p><p>Cuộc họp kết thúc vào …… giờ …… phút cùng ngày.</p><table class="sign-table"><tbody><tr><td style="text-align:center"><b>THƯ KÝ</b><br/><i>(Ký, ghi rõ họ tên)</i><br/><br/><br/>……………………</td><td style="text-align:center"><b>CHỦ TRÌ</b><br/><i>(Ký, ghi rõ họ tên)</i><br/><br/><br/>……………………</td></tr></tbody></table>` },
  { name: 'Báo cáo công việc', body: `${quocHieu}${diaDanh}<p style="text-align:center"><b>BÁO CÁO CÔNG VIỆC</b></p><p>Kính gửi: ……………………</p><p><b>1. Kết quả đã thực hiện</b></p><p>……………………</p><p><b>2. Khó khăn, vướng mắc</b></p><p>……………………</p><p><b>3. Kế hoạch thời gian tới</b></p><p>……………………</p><p>Kính đề nghị …………………… xem xét, chỉ đạo.</p>${kyTen}` },
  { name: 'Hợp đồng lao động', body: `${quocHieu}${diaDanh}<p style="text-align:center"><b>HỢP ĐỒNG LAO ĐỘNG</b></p><p><b>Bên A (Người sử dụng lao động):</b> ……………………</p><p>Đại diện: …………………… Chức vụ: ……………………</p><p><b>Bên B (Người lao động):</b> …………………… Sinh năm: …………</p><p>Địa chỉ: ……………………</p><p>Hai bên thỏa thuận ký hợp đồng lao động với các điều khoản sau:</p><p><b>Điều 1.</b> Công việc: …………………… Địa điểm làm việc: ……………………</p><p><b>Điều 2.</b> Thời hạn hợp đồng: từ ngày …… đến ngày ……</p><p><b>Điều 3.</b> Mức lương: …………………… đồng/tháng.</p><p><b>Điều 4.</b> Quyền và nghĩa vụ của hai bên theo quy định của pháp luật lao động.</p><table class="sign-table"><tbody><tr><td style="text-align:center"><b>BÊN B</b><br/><i>(Ký, ghi rõ họ tên)</i><br/><br/><br/>……………………</td><td style="text-align:center"><b>BÊN A</b><br/><i>(Ký, đóng dấu)</i><br/><br/><br/>……………………</td></tr></tbody></table>` },
  { name: 'Công văn', body: `<table class="sign-table"><tbody><tr><td style="text-align:center;width:45%"><b>CƠ QUAN ………………</b><br/>Số: ……/CV-……</td><td style="text-align:center"><b>CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</b><br/><b>Độc lập - Tự do - Hạnh phúc</b><br/>───────────────</td></tr></tbody></table>${diaDanh}<p style="text-align:center"><b>CÔNG VĂN</b></p><p style="text-align:center"><i>V/v ……………………</i></p><p>Kính gửi: ……………………</p><p>……………………</p><p>Trân trọng./.</p><table class="sign-table"><tbody><tr><td style="width:55%"><i>Nơi nhận:</i><br/>- Như trên;<br/>- Lưu: VT.</td><td style="text-align:center"><b>THỦ TRƯỞNG ĐƠN VỊ</b><br/><i>(Ký, đóng dấu)</i><br/><br/><br/>……………………</td></tr></tbody></table>` },
]
function insertTemplate(t: { name: string; body: string }) {
  insertHtml(t.body + '<p></p>')
  flash('Đã chèn mẫu ' + t.name + '. Chủ sửa các chỗ … trực tiếp trên trang.')
}

// --- Tìm & thay ---
function findNext() {
  if (!findText.value) return
  focusEditor()
  const found = (window as any).find?.(findText.value, false, false, true)
  if (!found) flash('Không tìm thấy "' + findText.value + '".')
}
function replaceAll() {
  const el = editor()
  if (!el || !findText.value) return
  const before = el.innerHTML
  const count = el.innerText.split(findText.value).length - 1
  if (!count) { flash('Không tìm thấy "' + findText.value + '" để thay.'); return }
  // Thay trên text node để không phá định dạng
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
  const nodes: Text[] = []
  while (walker.nextNode()) nodes.push(walker.currentNode as Text)
  nodes.forEach(n => { if (n.data.includes(findText.value)) n.data = n.data.split(findText.value).join(replaceText.value) })
  if (el.innerHTML !== before) { onInput(); flash('Đã thay ' + count + ' chỗ.') }
}

// --- AI viết + chính tả (Pollinations miễn phí, không cần key) ---
async function askAi(prompt: string): Promise<string> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 90000)
  const res = await fetch('https://text.pollinations.ai/openai', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ messages: [{ role: 'user', content: prompt }], temperature: 0.7 }),
    signal: controller.signal,
  }).finally(() => clearTimeout(timer))
  if (!res.ok) throw new Error('HTTP ' + res.status)
  const data = await res.json()
  return String(data?.choices?.[0]?.message?.content || '').trim()
}
function textToHtml(text: string): string {
  const clean = text.replace(/\*\*(.*?)\*\*/g, '$1').replace(/^#{1,6}\s*/gm, '')
  return clean.split(/\n{2,}/).map(block => {
    const lines = block.split('\n').map(l => l.replace(/&/g, '&amp;').replace(/</g, '&lt;')).join('<br/>')
    return `<p>${lines}</p>`
  }).join('')
}
async function aiWrite() {
  if (aiBusy.value || !aiPrompt.value.trim()) return
  aiBusy.value = true
  try {
    const text = await askAi(`Soạn văn bản tiếng Việt theo yêu cầu sau. Nếu là văn bản hành chính thì đúng thể thức Nghị định 30/2020/NĐ-CP: quốc hiệu, tiêu ngữ "Độc lập - Tự do - Hạnh phúc", đường kẻ ngang, địa danh ngày tháng, tên loại văn bản, kính gửi, nội dung, ký tên. Không dùng markdown, không dấu sao. Yêu cầu: ${aiPrompt.value.trim()}`)
    if (!text) throw new Error('AI trả về trống')
    insertHtml(textToHtml(text))
    flash('AI đã viết và chèn vào văn bản.')
  } catch {
    flash('AI miễn phí đang bận, chưa viết được. Chủ thử lại sau ít phút, hoặc chèn mẫu hành chính ở cột phải rồi sửa.')
  } finally { aiBusy.value = false }
}
const commonTypos: [RegExp, string][] = [
  [/\bngỉ\b/gi, 'nghỉ'], [/\bngĩ\b/gi, 'nghĩ'], [/\bxin fép\b/gi, 'xin phép'],
  [/\bcám ơn\b/gi, 'cảm ơn'], [/\bthât\b/gi, 'thật'], [/\bđươc\b/gi, 'được'],
  [/\bkhong\b/gi, 'không'], [/\bduoc\b/gi, 'được'], [/\bviet\b/gi, 'viết'],
  [/\bchủ tịch\b/gi, 'chủ tịch (đúng)'], [/\bsáng tạo\b/gi, 'sáng tạo (đúng)'],
]
async function spellCheck() {
  const text = editor()?.innerText.trim() || ''
  if (!text) { spellResult.value = 'Văn bản đang trống, chưa có gì để kiểm tra.'; return }
  spellBusy.value = true
  spellResult.value = 'Đang kiểm tra…'
  try {
    const result = await askAi(`Kiểm tra lỗi chính tả tiếng Việt trong văn bản sau. Liệt kê từng lỗi theo dạng: "sai" → "đúng" kèm câu chứa lỗi. Nếu không có lỗi, trả lời đúng một câu: Không phát hiện lỗi chính tả. Văn bản:\n\n${text.slice(0, 6000)}`)
    spellResult.value = result || 'AI không trả kết quả, chủ thử lại.'
  } catch {
    const found = commonTypos.filter(([re]) => re.test(text)).map(([re, fix]) => `Có thể sai: "${text.match(re)?.[0]}" → "${fix}"`)
    spellResult.value = 'AI đang bận, em kiểm tra nhanh bằng từ điển tại máy:\n' + (found.length ? found.join('\n') : 'Chưa thấy lỗi phổ biến. Kết quả này chưa đầy đủ, chủ thử lại khi AI hết bận.')
  } finally { spellBusy.value = false }
}

// --- Lưu / mở / đếm từ / trang ---
let saveTimer = 0
function onInput() {
  const text = editor()?.innerText || ''
  wordCount.value = text.trim() ? text.trim().split(/\s+/).length : 0
  charCount.value = text.length
  measurePages()
  window.clearTimeout(saveTimer)
  saveTimer = window.setTimeout(() => save(), 700)
}
function save(manual = false) {
  try {
    localStorage.setItem('office-word-new-v1', JSON.stringify({
      title: docTitle.value, html: editor()?.innerHTML || '',
      paper: paper.value, orientation: orientation.value, marginPreset: marginPreset.value,
      fontName: fontName.value, lineHeight: lineHeight.value, headerText: headerText.value, footerText: footerText.value,
    }))
    savedAt.value = new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })
    if (manual) flash('Đã lưu văn bản trên trình duyệt này.')
  } catch { flash('Không lưu được: bộ nhớ trình duyệt đã đầy (ảnh quá lớn). Hãy tải DOCX để giữ bản sao.') }
}
watch([docTitle, paper, orientation, marginPreset, headerText, footerText], () => { save(); nextTick(measurePages) })
function measurePages() {
  const el = editor()
  if (!el) return
  const pagePx = paperSize.value[1] * 3.7795 // mm -> px
  pageCount.value = Math.max(1, Math.ceil(el.scrollHeight / pagePx))
}
function onScroll() {
  const sc = scrollRef.value, el = editor()
  if (!sc || !el) return
  const pagePx = paperSize.value[1] * 3.7795 * zoom.value
  activePage.value = Math.min(pageCount.value, Math.max(1, Math.floor(sc.scrollTop / pagePx) + 1))
}
function goPage(n: number) {
  activePage.value = n
  scrollRef.value?.scrollTo({ top: (n - 1) * paperSize.value[1] * 3.7795 * zoom.value, behavior: 'smooth' })
}
async function openTextFile(ev: Event) {
  const file = (ev.target as HTMLInputElement).files?.[0]
  ;(ev.target as HTMLInputElement).value = ''
  if (!file) return
  if (/\.docx$/i.test(file.name)) { await importDocx(file); return }
  file.text().then(text => {
    const el = editor()
    if (!el) return
    el.innerHTML = /\.html?$/i.test(file.name) ? text : textToHtml(text)
    docTitle.value = file.name.replace(/\.[^.]+$/, '')
    onInput()
    flash('Đã mở file ' + file.name + '.')
  }).catch(() => flash('Không đọc được file này.'))
}

// --- Mở DOCX thật: tự đọc OOXML bằng JSZip (không SuperDoc/mammoth) ---
const escHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
async function importDocx(file: File) {
  const el = editor(); if (!el) return
  docxBusy.value = true
  try {
    const { default: JSZip } = await import('jszip')
    const zip = await JSZip.loadAsync(await file.arrayBuffer())
    const docFile = zip.file('word/document.xml')
    if (!docFile) throw new Error('không thấy word/document.xml — file không phải DOCX chuẩn')
    const xml = new DOMParser().parseFromString(await docFile.async('string'), 'application/xml')
    if (xml.querySelector('parsererror')) throw new Error('XML trong DOCX bị lỗi')
    // Quan hệ: ảnh + hyperlink
    const rels = new Map<string, string>()
    const relFile = zip.file('word/_rels/document.xml.rels')
    if (relFile) {
      const relXml = new DOMParser().parseFromString(await relFile.async('string'), 'application/xml')
      relXml.getElementsByTagName('Relationship').length
      Array.from(relXml.getElementsByTagName('*')).filter(n => n.localName === 'Relationship').forEach(n => {
        const id = n.getAttribute('Id'), target = n.getAttribute('Target')
        if (id && target) rels.set(id, target)
      })
    }
    const mediaCache = new Map<string, string>()
    async function imageDataUrl(embed: string): Promise<string> {
      if (mediaCache.has(embed)) return mediaCache.get(embed)!
      let target = rels.get(embed) || ''
      if (!target) return ''
      target = target.replace(/^\//, '')
      const path = target.startsWith('word/') ? target : 'word/' + target.replace(/^\.\//, '')
      const mf = zip.file(path) || zip.file(decodeURIComponent(path))
      if (!mf) return ''
      const ext = (path.split('.').pop() || 'png').toLowerCase()
      const mime = ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : ext === 'gif' ? 'image/gif' : ext === 'bmp' ? 'image/bmp' : ext === 'webp' ? 'image/webp' : 'image/png'
      const buf = await mf.async('arraybuffer')
      let bin = ''; const bytes = new Uint8Array(buf)
      for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
      const url = `data:${mime};base64,${btoa(bin)}`
      mediaCache.set(embed, url); return url
    }
    const attr = (n: Element, name: string) => n.getAttribute('w:' + name) || n.getAttribute(name) || ''
    const child = (n: Element, name: string) => Array.from(n.children).find(c => c.localName === name)
    const descendants = (n: Element, name: string) => Array.from(n.getElementsByTagName('*')).filter(c => c.localName === name)
    async function runHtml(r: Element): Promise<string> {
      const rPr = child(r, 'rPr')
      const has = (name: string) => !!rPr && !!child(rPr, name) && attr(child(rPr, name)!, 'val') !== 'false' && attr(child(rPr, name)!, 'val') !== '0'
      let inner = ''
      for (const node of Array.from(r.children)) {
        if (node.localName === 't' || node.localName === 'instrText') inner += escHtml(node.textContent || '')
        else if (node.localName === 'tab') inner += '&emsp;'
        else if (node.localName === 'br') inner += attr(node, 'type') === 'page' ? '<span class="page-break"></span>' : '<br/>'
        else if (node.localName === 'drawing' || node.localName === 'pict') {
          const blip = descendants(node, 'blip')[0]
          const embed = blip?.getAttribute('r:embed') || blip?.getAttribute('embed') || ''
          const extent = descendants(node, 'extent')[0]
          const cx = Number(extent?.getAttribute('cx') || 0), cy = Number(extent?.getAttribute('cy') || 0)
          const src = embed ? await imageDataUrl(embed) : ''
          if (src) inner += `<img src="${src}" alt="Ảnh trong DOCX" style="max-width:100%${cx ? `;width:${Math.round(cx / 9525)}px` : ''}${cy ? `;height:${Math.round(cy / 9525)}px` : ''}"/>`
        }
      }
      if (!inner) return ''
      const styles: string[] = []
      const color = rPr && child(rPr, 'color') ? attr(child(rPr, 'color')!, 'val') : ''
      if (color && color !== 'auto') styles.push('color:#' + color)
      const sz = rPr && child(rPr, 'sz') ? Number(attr(child(rPr, 'sz')!, 'val')) : 0
      if (sz) styles.push('font-size:' + sz / 2 + 'pt')
      const fonts = rPr ? child(rPr, 'rFonts') : undefined
      const fname = fonts ? (attr(fonts, 'ascii') || attr(fonts, 'hAnsi')) : ''
      if (fname) styles.push(`font-family:'${fname}'`)
      const hl = rPr && child(rPr, 'highlight') ? attr(child(rPr, 'highlight')!, 'val') : ''
      if (hl && hl !== 'none') styles.push('background:' + hl)
      if (styles.length) inner = `<span style="${styles.join(';')}">${inner}</span>`
      if (has('b')) inner = `<b>${inner}</b>`
      if (has('i')) inner = `<i>${inner}</i>`
      if (has('u')) inner = `<u>${inner}</u>`
      if (has('strike')) inner = `<s>${inner}</s>`
      const va = rPr && child(rPr, 'vertAlign') ? attr(child(rPr, 'vertAlign')!, 'val') : ''
      if (va === 'subscript') inner = `<sub>${inner}</sub>`
      if (va === 'superscript') inner = `<sup>${inner}</sup>`
      return inner
    }
    async function paraHtml(p: Element): Promise<string> {
      const pPr = child(p, 'pPr')
      const styleId = pPr && child(pPr, 'pStyle') ? attr(child(pPr, 'pStyle')!, 'val') : ''
      const jc = pPr && child(pPr, 'jc') ? attr(child(pPr, 'jc')!, 'val') : ''
      const align = jc === 'center' ? 'center' : jc === 'right' || jc === 'end' ? 'right' : jc === 'both' || jc === 'justify' ? 'justify' : ''
      const isList = !!(pPr && child(pPr, 'numPr'))
      let inner = ''
      for (const node of Array.from(p.children)) {
        if (node.localName === 'r') inner += await runHtml(node)
        else if (node.localName === 'hyperlink') {
          const rid = node.getAttribute('r:id') || node.getAttribute('id') || ''
          const href = rels.get(rid) || ''
          let txt = ''
          for (const r of Array.from(node.children).filter(c => c.localName === 'r')) txt += await runHtml(r)
          inner += href ? `<a href="${escHtml(href)}" target="_blank" rel="noopener">${txt || escHtml(href)}</a>` : txt
        } else if (node.localName === 'bookmarkStart' || node.localName === 'bookmarkEnd' || node.localName === 'pPr') { /* bỏ qua */ }
      }
      const tag = /heading1|title/i.test(styleId) ? 'h1' : /heading2/i.test(styleId) ? 'h2' : /heading3/i.test(styleId) ? 'h3' : 'p'
      const prefix = isList ? '• ' : ''
      return `<${tag}${align ? ` style="text-align:${align}"` : ''}>${prefix}${inner || '&nbsp;'}</${tag}>`
    }
    async function tableHtml(tbl: Element): Promise<string> {
      let rows = ''
      for (const tr of Array.from(tbl.children).filter(c => c.localName === 'tr')) {
        let cells = ''
        for (const tc of Array.from(tr.children).filter(c => c.localName === 'tc')) {
          let cell = ''
          for (const node of Array.from(tc.children)) {
            if (node.localName === 'p') cell += await paraHtml(node)
            else if (node.localName === 'tbl') cell += await tableHtml(node)
          }
          cells += `<td>${cell || '&nbsp;'}</td>`
        }
        rows += `<tr>${cells}</tr>`
      }
      return `<table class="doc-table"><tbody>${rows}</tbody></table><p></p>`
    }
    const body = descendants(xml.documentElement, 'body')[0]
    if (!body) throw new Error('DOCX thiếu phần body')
    let html = '', imgCount = 0, tblCount = 0
    for (const node of Array.from(body.children)) {
      if (node.localName === 'p') { const h = await paraHtml(node); imgCount += (h.match(/<img/g) || []).length; html += h }
      else if (node.localName === 'tbl') { tblCount++; const h = await tableHtml(node); imgCount += (h.match(/<img/g) || []).length; html += h }
      else if (node.localName === 'sectPr') {
        const pgSz = child(node, 'pgSz')
        if (pgSz) {
          const w = Number(attr(pgSz, 'w')), h = Number(attr(pgSz, 'h'))
          orientation.value = attr(pgSz, 'orient') === 'landscape' || w > h ? 'landscape' : 'portrait'
          paper.value = Math.abs(Math.min(w, h) - 8391) < 400 ? 'A5' : Math.abs(Math.min(w, h) - 12240) < 400 ? 'Letter' : 'A4'
        }
      }
    }
    el.innerHTML = html || '<p></p>'
    docTitle.value = file.name.replace(/\.docx$/i, '')
    onInput(); save()
    flash(`Đã mở DOCX thật "${file.name}": chữ, định dạng cơ bản${tblCount ? `, ${tblCount} bảng` : ''}${imgCount ? `, ${imgCount} ảnh nhúng` : ''}. Layout phức tạp (cột, textbox, header/footer) có thể chưa giữ nguyên.`)
  } catch (err) {
    flash('Không mở được DOCX: ' + (err instanceof Error ? err.message : 'lỗi không rõ') + '. File .doc cũ hoặc DOCX có mật khẩu chưa hỗ trợ.')
  } finally { docxBusy.value = false }
}

function printPdf() {
  save()
  flash('Trong hộp in, chọn "Lưu dưới dạng PDF", khổ ' + paper.value + '.')
  window.setTimeout(() => window.print(), 150)
}

// --- Xuất DOCX đơn giản (tự dựng OOXML, không dùng SuperDoc) ---
const escXml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
let exportImages = new Map<HTMLImageElement, { rid: string; w: number; h: number }>()
let exportLinks = new Map<string, string>()
interface RunStyle { bold?: boolean; italic?: boolean; underline?: boolean; strike?: boolean; sub?: boolean; sup?: boolean; color?: string; sizePt?: number; highlight?: string }
function runsXml(node: Node, style: RunStyle): string {
  if (node.nodeType === Node.TEXT_NODE) {
    const text = node.textContent || ''
    if (!text) return ''
    const props = [
      style.bold ? '<w:b/>' : '', style.italic ? '<w:i/>' : '',
      style.underline ? '<w:u w:val="single"/>' : '', style.strike ? '<w:strike/>' : '', style.sub ? '<w:vertAlign w:val="subscript"/>' : '', style.sup ? '<w:vertAlign w:val="superscript"/>' : '', style.highlight ? `<w:shd w:val="clear" w:fill="${style.highlight}"/>` : '',
      style.color ? `<w:color w:val="${style.color}"/>` : '',
      style.sizePt ? `<w:sz w:val="${Math.round(style.sizePt * 2)}"/>` : '',
      `<w:rFonts w:ascii="${escXml(fontName.value)}" w:hAnsi="${escXml(fontName.value)}"/>`,
    ].join('')
    return `<w:r><w:rPr>${props}</w:rPr><w:t xml:space="preserve">${escXml(text)}</w:t></w:r>`
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return ''
  const el = node as HTMLElement
  const tag = el.tagName.toLowerCase()
  if (tag === 'br') return '<w:r><w:br/></w:r>'
  const next: RunStyle = { ...style }
  if (tag === 'img') {
    const info = exportImages.get(el as HTMLImageElement)
    if (!info) return ''
    const cx = Math.round(info.w * 9525), cy = Math.round(info.h * 9525)
    return `<w:r><w:drawing><wp:inline xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${info.rid.replace(/\D/g, '')}" name="Ảnh"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="0" name="image"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${info.rid}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`
  }
  if (tag === 'a') {
    const href = el.getAttribute('href') || ''
    const inner = Array.from(el.childNodes).map(c => runsXml(c, { ...style, underline: true, color: '0563C1' })).join('')
    const rid = exportLinks.get(href)
    return rid ? `<w:hyperlink r:id="${rid}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">${inner}</w:hyperlink>` : inner
  }
  if (tag === 's' || tag === 'strike') next.strike = true
  if (tag === 'sub') next.sub = true
  if (tag === 'sup') next.sup = true
  if (tag === 'b' || tag === 'strong') next.bold = true
  if (tag === 'i' || tag === 'em') next.italic = true
  if (tag === 'u') next.underline = true
  const colorMatch = (el.getAttribute('style') || '').match(/color:\s*#([0-9a-fA-F]{6})/)
  if (colorMatch) next.color = colorMatch[1].toUpperCase()
  const bgMatch = (el.getAttribute('style') || '').match(/background(?:-color)?:\s*#([0-9a-fA-F]{6})/)
  if (bgMatch) next.highlight = bgMatch[1].toUpperCase()
  const sizeMatch = (el.getAttribute('style') || '').match(/font-size:\s*([\d.]+)pt/)
  if (sizeMatch) next.sizePt = Number(sizeMatch[1])
  return Array.from(el.childNodes).map(c => runsXml(c, next)).join('')
}
function paragraphXml(el: HTMLElement): string {
  const tag = el.tagName.toLowerCase()
  const align = (el.getAttribute('style') || '').match(/text-align:\s*(center|right|justify)/)?.[1]
  const jc = align ? `<w:jc w:val="${align === 'justify' ? 'both' : align}"/>` : ''
  const styleId = tag === 'h1' ? 'Heading1' : tag === 'h2' ? 'Heading2' : tag === 'h3' ? 'Heading3' : ''
  const pStyle = styleId ? `<w:pStyle w:val="${styleId}"/>` : ''
  const spacing = `<w:spacing w:line="${Math.round(lineHeight.value * 240)}" w:lineRule="auto" w:after="120"/>`
  return `<w:p><w:pPr>${pStyle}${jc}${spacing}</w:pPr>${runsXml(el, {})}</w:p>`
}
function tableXml(table: HTMLElement): string {
  const rows = Array.from(table.querySelectorAll('tr')).map(tr => {
    const cells = Array.from(tr.querySelectorAll('td,th')).map(td =>
      `<w:tc><w:tcPr><w:tcBorders>${['top', 'left', 'bottom', 'right'].map(b => `<w:${b} w:val="single" w:sz="4" w:color="B0B0B0"/>`).join('')}</w:tcBorders></w:tcPr>${paragraphXml(td as HTMLElement)}</w:tc>`).join('')
    return `<w:tr>${cells}</w:tr>`
  }).join('')
  return `<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/></w:tblPr>${rows}</w:tbl><w:p/>`
}
async function exportDocx() {
  const el = editor()
  if (!el || docxBusy.value) return
  docxBusy.value = true
  try {
    const { default: JSZip } = await import('jszip')

    // Chuẩn bị ảnh nhúng + hyperlink cho DOCX
    exportImages = new Map(); exportLinks = new Map()
    const mediaFiles: { name: string; data: ArrayBuffer }[] = []
    const extraRels: string[] = []
    let ridSeq = 10, skippedImgs = 0
    for (const img of Array.from(el.querySelectorAll('img'))) {
      try {
        let blob: Blob
        const src = img.getAttribute('src') || ''
        if (src.startsWith('data:')) blob = await (await fetch(src)).blob()
        else blob = await (await fetch(src, { mode: 'cors' })).blob()
        // WebP/SVG -> PNG qua canvas cho Word đọc được
        if (!/image\/(png|jpeg|gif|bmp)/.test(blob.type)) {
          const bmp = await createImageBitmap(blob)
          const canvas = document.createElement('canvas'); canvas.width = bmp.width; canvas.height = bmp.height
          canvas.getContext('2d')!.drawImage(bmp, 0, 0)
          blob = await new Promise<Blob>((res, rej) => canvas.toBlob(b => b ? res(b) : rej(new Error('canvas')), 'image/png'))
        }
        const ext = blob.type === 'image/jpeg' ? 'jpg' : blob.type === 'image/gif' ? 'gif' : blob.type === 'image/bmp' ? 'bmp' : 'png'
        const name = `media/image${mediaFiles.length + 1}.${ext}`
        mediaFiles.push({ name, data: await blob.arrayBuffer() })
        const rid = 'rId' + (++ridSeq)
        extraRels.push(`<Relationship Id="${rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="${name}"/>`)
        const w = Math.min(img.clientWidth || img.naturalWidth || 480, 620)
        const h = img.clientHeight || (img.naturalWidth ? Math.round(w * img.naturalHeight / img.naturalWidth) : 320)
        exportImages.set(img, { rid, w, h })
      } catch { skippedImgs++ }
    }
    for (const a of Array.from(el.querySelectorAll('a[href]'))) {
      const href = a.getAttribute('href') || ''
      if (/^https?:\/\//.test(href) && !exportLinks.has(href)) {
        const rid = 'rId' + (++ridSeq)
        exportLinks.set(href, rid)
        extraRels.push(`<Relationship Id="${rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="${escXml(href)}" TargetMode="External"/>`)
      }
    }
    const blocks: string[] = []
    const walk = (node: Node) => {
      if (node.nodeType === Node.TEXT_NODE) {
        if ((node.textContent || '').trim()) blocks.push(`<w:p>${runsXml(node, {})}</w:p>`)
        return
      }
      if (node.nodeType !== Node.ELEMENT_NODE) return
      const child = node as HTMLElement
      const tag = child.tagName.toLowerCase()
      if (tag === 'table') blocks.push(tableXml(child))
      else if (['p', 'h1', 'h2', 'h3', 'h4', 'blockquote', 'li', 'div'].includes(tag)) {
        if (child.classList.contains('page-break')) blocks.push('<w:p><w:r><w:br w:type="page"/></w:r></w:p>')
        else if (child.querySelector('table')) Array.from(child.childNodes).forEach(walk)
        else blocks.push(paragraphXml(child))
      } else if (tag === 'ul' || tag === 'ol') Array.from(child.children).forEach(walk)
      else if (tag === 'hr') blocks.push('<w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="6" w:color="808080"/></w:pBdr></w:pPr></w:p>')
      else Array.from(child.childNodes).forEach(walk)
    }
    Array.from(el.childNodes).forEach(walk)
    const mmToTwip = (mm: number) => Math.round(mm * 56.7)
    const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${blocks.join('') || '<w:p/>'}<w:sectPr><w:pgSz w:w="${mmToTwip(paperSize.value[0])}" w:h="${mmToTwip(paperSize.value[1])}"${orientation.value === 'landscape' ? ' w:orient="landscape"' : ''}/><w:pgMar w:top="${mmToTwip(margins.value.top)}" w:right="${mmToTwip(margins.value.right)}" w:bottom="${mmToTwip(margins.value.bottom)}" w:left="${mmToTwip(margins.value.left)}"/></w:sectPr></w:body></w:document>`
    const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="${escXml(fontName.value)}" w:hAnsi="${escXml(fontName.value)}"/><w:sz w:val="26"/></w:rPr></w:rPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>
<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:rPr><w:b/><w:sz w:val="36"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:rPr><w:b/><w:sz w:val="30"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading3"><w:name w:val="heading 3"/><w:rPr><w:b/><w:sz w:val="28"/></w:rPr></w:style>
</w:styles>`
    const zip = new JSZip()
    zip.file('[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpg" ContentType="image/jpeg"/><Default Extension="jpeg" ContentType="image/jpeg"/><Default Extension="gif" ContentType="image/gif"/><Default Extension="bmp" ContentType="image/bmp"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>`)
    zip.file('_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`)
    zip.file('word/_rels/document.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>${extraRels.join('')}</Relationships>`)
    mediaFiles.forEach(m => zip.file('word/' + m.name, m.data))
    zip.file('word/document.xml', documentXml)
    zip.file('word/styles.xml', stylesXml)
    const blob = await zip.generateAsync({ type: 'blob', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = (docTitle.value || 'van-ban').replace(/[^\p{L}\p{N} -]/gu, '').trim().replace(/\s+/g, '-') + '.docx'
    a.click()
    URL.revokeObjectURL(a.href)
    flash(`Đã tải DOCX: chữ, định dạng cơ bản, bảng, ${mediaFiles.length} ảnh nhúng${skippedImgs ? ` (${skippedImgs} ảnh từ link ngoài bị chặn nên bỏ qua)` : ''}.`)
  } catch (err) {
    flash('Xuất DOCX thất bại: ' + (err instanceof Error ? err.message : 'lỗi không rõ'))
  } finally { docxBusy.value = false }
}

onMounted(() => {
  const el = editor()
  if (!el) return
  try {
    const saved = JSON.parse(localStorage.getItem('office-word-new-v1') || 'null')
    if (saved?.html) {
      el.innerHTML = saved.html
      docTitle.value = saved.title || docTitle.value
      paper.value = saved.paper || 'A4'
      orientation.value = saved.orientation || 'portrait'
      marginPreset.value = saved.marginPreset || 'admin'
      fontName.value = saved.fontName || 'Times New Roman'
      lineHeight.value = saved.lineHeight || 1.5
      headerText.value = saved.headerText || ''
      footerText.value = saved.footerText || ''
    } else {
      el.innerHTML = `${quocHieu}${diaDanh}<p style="text-align:center"><b>VĂN BẢN MỚI</b></p><p>Bấm vào đây và bắt đầu soạn thảo. Chèn mẫu hành chính, AI viết văn bản và kiểm tra chính tả ở cột bên phải.</p>`
    }
  } catch {
    el.innerHTML = '<p>Bắt đầu soạn thảo…</p>'
  }
  onInput()
})
</script>

<style scoped>
.word-app{position:fixed;inset:0;z-index:9000;background:#e8ebf1;font-family:'Segoe UI',Arial,sans-serif;color:#1a1b23;display:flex;flex-direction:column}
.word-bar{min-height:50px;background:#fff;display:flex;gap:8px;align-items:center;padding:6px 12px;flex-wrap:wrap;box-shadow:0 1px 6px #0001}
.icon-btn{width:38px;height:38px;border-radius:9px;border:1px solid #d7dde8;background:#fff;cursor:pointer;font-size:18px}
.word-title{font-size:16px;font-weight:700;border:1px solid transparent;border-radius:8px;padding:7px 10px;min-width:200px}
.word-title:hover,.word-title:focus{border-color:#cbd5e1;outline:none}
.saved{font-size:12px;color:#64748b}.spacer{flex:1}
.btn{padding:8px 12px;border-radius:9px;border:1px solid #d7dde8;background:#fff;cursor:pointer;font-size:14px;display:inline-flex;align-items:center}
.btn:hover:not(:disabled){border-color:#0037b0;color:#0037b0}.btn:disabled{opacity:.5}
.btn.primary{background:#0037b0;color:#fff;border-color:#0037b0}.btn.primary:hover:not(:disabled){color:#fff;background:#1d4ed8}
.ribbon-tabs{display:flex;gap:2px;background:#f1f5f9;padding:4px 12px 0}
.ribbon-tabs span{padding:7px 18px;border-radius:9px 9px 0 0;cursor:pointer;font-size:14px;color:#475569}
.ribbon-tabs span.active{background:#fff;color:#0037b0;font-weight:700;box-shadow:0 -1px 5px #0001}
.ribbon{display:flex;gap:0;background:#fff;padding:8px 12px 4px;flex-wrap:wrap;border-bottom:1px solid #e2e8f0}
.ribbon-group{padding:0 16px;border-right:1px solid #e2e8f0}
.ribbon-group:last-child{border-right:none}
.ribbon-row{display:flex;gap:5px;align-items:center;margin-bottom:6px;flex-wrap:wrap}
.ribbon-row button,.big-btn{padding:6px 10px;border:1px solid transparent;background:none;border-radius:7px;cursor:pointer;font-size:14px}
.ribbon-row button:hover,.big-btn:hover{background:#eef2ff;border-color:#c7d2fe}
.ribbon-row select{padding:6px;border:1px solid #d7dde8;border-radius:7px}
.ribbon-row.big button,.ribbon-row.big .big-btn{display:flex;flex-direction:column;align-items:center;gap:3px;padding:8px 12px;font-size:13px}
.ribbon-row.big b{font-size:20px}
.ribbon-label{text-align:center;font-size:11px;color:#94a3b8;padding:2px 0 4px;text-transform:uppercase;letter-spacing:.05em}
.b{font-weight:800}.i{font-style:italic}.u{text-decoration:underline}.s{text-decoration:line-through}
.color-btn{position:relative;padding:6px 10px;border-radius:7px;cursor:pointer;font-weight:800;border-bottom:4px solid #dc2626}
.color-btn.hl{border-bottom-color:#facc15}
.color-btn input{position:absolute;inset:0;opacity:0;cursor:pointer;width:100%}
.inline{display:inline-flex;gap:6px;align-items:center;font-size:13px;color:#475569}
.find{padding:7px 9px;border:1px solid #d7dde8;border-radius:7px;width:110px}
.find.wide{width:190px}
.notice{margin:0;padding:8px 14px;background:#fef9c3;color:#713f12;font-size:14px}
.word-main{flex:1;display:flex;min-height:0}
.word-pages{width:118px;background:#f8fafc;border-right:1px solid #e2e8f0;padding:12px 10px;overflow:auto}
.pages-head{font-size:12px;font-weight:700;color:#64748b;text-transform:uppercase;margin-bottom:10px}
.page-thumb{border:2px solid #e5e7eb;border-radius:10px;padding:7px;margin-bottom:10px;cursor:pointer;background:#fff}
.page-thumb.active{border-color:#0037b0}
.page-num{font-size:12px;font-weight:700;color:#0037b0}
.page-sheet{aspect-ratio:210/297;border:1px solid #e5e7eb;border-radius:4px;padding:12% 14%;display:flex;flex-direction:column;gap:7%;margin-top:5px}
.page-sheet i{display:block;height:4px;background:#cbd5e1;border-radius:2px}
.page-sheet i.short{width:55%}
.word-scroll{flex:1;overflow:auto;padding:22px 16px 60px;display:flex;flex-direction:column;align-items:center}
.ruler{position:relative;height:18px;background:#fff;border:1px solid #d7dde8;border-bottom:none;font-size:9px;color:#94a3b8;flex:none}
.ruler span{position:absolute;top:2px;transform:translateX(-50%)}
.sheet-wrap{transform-origin:top center}
.sheet{background:#fff;box-shadow:0 10px 36px #0f172a2b;font-size:13pt;color:#111;outline:none;box-sizing:border-box}
.sheet :deep(p){margin:0 0 6pt}
.sheet :deep(h1){font-size:20pt}.sheet :deep(h2){font-size:16pt}.sheet :deep(h3){font-size:14pt}
.sheet :deep(.doc-table){width:100%;border-collapse:collapse;margin:8pt 0}
.sheet :deep(.doc-table td){border:1px solid #94a3b8;padding:5pt 7pt;vertical-align:top}
.sheet :deep(.sign-table){width:100%;border-collapse:collapse;margin:10pt 0}
.sheet :deep(.sign-table td){vertical-align:top}
.sheet :deep(.page-break){border-top:2px dashed #38bdf8;margin:14pt 0;page-break-after:always}
.sheet :deep(img){max-width:100%}
.word-panel{width:264px;background:#fff;border-left:1px solid #e2e8f0;padding:14px;overflow:auto}
.word-panel h4{margin:18px 0 9px;font-size:13px;color:#0037b0;letter-spacing:.03em}
.word-panel h4:first-child{margin-top:0}
.word-panel textarea{width:100%;box-sizing:border-box;padding:9px;border:1px solid #d7dde8;border-radius:9px;font:inherit;resize:vertical}
.panel-btn{width:100%;margin-top:8px;padding:10px;border:none;border-radius:9px;background:#091540;color:#7dd3fc;font-weight:700;cursor:pointer}
.panel-btn:disabled{opacity:.5}
.spell-result{margin-top:9px;padding:10px;background:#f0fdf4;border:1px solid #bbf7d0;border-radius:9px;font-size:13px;white-space:pre-wrap;line-height:1.5}
.tpl{display:block;width:100%;text-align:left;margin-bottom:7px;padding:10px 12px;border:1px solid #d7dde8;border-radius:9px;background:#f8fafc;cursor:pointer;font-size:14px}
.tpl:hover{border-color:#0037b0;color:#0037b0}
.panel-note{font-size:12px;color:#64748b;line-height:1.55}
.word-status{min-height:32px;background:#fff;border-top:1px solid #e2e8f0;display:flex;gap:22px;align-items:center;padding:4px 14px;font-size:13px;color:#475569;flex-wrap:wrap}
.print-head,.print-foot{display:none}
@media(max-width:900px){
  .word-pages,.word-panel{display:none}.saved{display:none}.word-title{min-width:130px}
  .ribbon-group{padding:0 8px}
}
@media print{
  .word-app{position:static;background:#fff}
  .word-bar,.ribbon-tabs,.ribbon,.notice,.word-pages,.word-panel,.word-status,.ruler{display:none!important}
  .word-main,.word-scroll{display:block;overflow:visible;padding:0}
  .sheet-wrap{transform:none!important}
  .sheet{box-shadow:none;width:auto!important;min-height:auto!important;padding:0!important}
  .print-head{display:block;text-align:center;font-size:11pt;color:#555}
  .print-foot{display:block;text-align:center;font-size:11pt;color:#555}
  @page{size:A4;margin:18mm 16mm 18mm 28mm}
}
</style>
