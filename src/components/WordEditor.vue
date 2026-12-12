<template>
  <div class="word-app">
    <header class="word-bar">
      <button class="icon-btn" title="Trang chủ Office Tiếng Việt" @click="$emit('home')">⌂</button>
      <div class="word-title">Văn bản chưa đặt tên</div>
      <div class="spacer"></div>
      <label class="btn">Mở file DOCX<input type="file" accept=".docx" hidden @change="openFile" /></label>
      <button class="btn primary" @click="saveFile">Tải DOCX</button><button class="btn" @click="windowPrint">Xuất PDF</button>
    </header>
    <div class="word-tabs"><span class="tab active">Văn bản chưa đặt tên ×</span><span class="tab-plus">+</span></div>
    <div class="ribbon-tabs">
      <span :class="{active: ribbonTab==='home'}" @click="ribbonTab='home'">Trang chủ</span>
      <span :class="{active: ribbonTab==='insert'}" @click="ribbonTab='insert'">Chèn</span>
      <span :class="{active: ribbonTab==='layout'}" @click="ribbonTab='layout'">Bố cục</span>
    </div>
    <div class="ribbon" v-if="ribbonTab==='insert'">
      <div class="ribbon-group"><div class="ribbon-row big">
        <button @click="cmd('table', { rows: 3, cols: 3 })"><b>▦</b><span>Bảng</span></button>
        <label class="big-btn"><b>🖼</b><span>Hình ảnh</span><input type="file" accept="image/*" hidden @change="insertImage" /></label>
        <button @click="cmd('insert-shape')"><b>⬟</b><span>Hình khối</span></button>
        <button @click="cmd('insert-icon')"><b>✦</b><span>Biểu tượng</span></button>
      </div><div class="ribbon-label">Chèn</div></div>
    </div>
    <div class="ribbon" v-if="ribbonTab==='layout'">
      <div class="ribbon-group"><div class="ribbon-row big">
        <button @click="cmd('page-margins')"><b>▭</b><span>Lề trang</span></button>
        <button @click="cmd('page-orientation')"><b>▯</b><span>Hướng giấy</span></button>
        <button @click="cmd('page-size')"><b>▱</b><span>Khổ giấy</span></button>
        <button @click="cmd('columns')"><b>☰</b><span>Cột</span></button>
        <button @click="cmd('insert-page-break', true)"><b>↵</b><span>Ngắt trang</span></button>
        <button @click="cmd('line-numbers')"><b>№</b><span>Số dòng</span></button>
      </div><div class="ribbon-label">Thiết lập trang</div></div>
      <div class="ribbon-group"><div class="ribbon-row">
        <label>Thụt trái <input type="number" v-model="indentLeft" @change="cmd('indent-left', indentLeft)" /> cm</label>
        <label>Trước <input type="number" v-model="spaceBefore" @change="cmd('space-before', spaceBefore)" /> pt</label>
      </div><div class="ribbon-row">
        <label>Thụt phải <input type="number" v-model="indentRight" @change="cmd('indent-right', indentRight)" /> cm</label>
        <label>Sau <input type="number" v-model="spaceAfter" @change="cmd('space-after', spaceAfter)" /> pt</label>
      </div><div class="ribbon-label">Đoạn văn</div></div>
      <div class="ribbon-group"><div class="ribbon-row big">
        <button @click="cmd('position')"><b>⌖</b><span>Vị trí</span></button>
        <button @click="cmd('wrap-text')"><b>◐</b><span>Quấn chữ</span></button>
        <button @click="cmd('bring-forward')"><b>⬒</b><span>Đưa lên</span></button>
        <button @click="cmd('send-backward')"><b>⬓</b><span>Đưa xuống</span></button>
      </div><div class="ribbon-label">Sắp xếp</div></div>
    </div>
    <div class="ribbon" v-if="ribbonTab==='home'">
      <div class="ribbon-group">
        <div class="ribbon-row">
          <select v-model="fontName" @change="cmd('font-family', fontName)"><option>Arial</option><option>Calibri</option><option>Times New Roman</option><option>Courier New</option></select>
          <select v-model="fontSize" @change="cmd('font-size', fontSize)"><option v-for="n in [8,9,10,11,12,14,16,18,20,24,28,32,36,48]" :key="n">{{ n }}</option></select>
          <button title="Tăng cỡ chữ" @click="bumpSize(2)">A⁺</button>
          <button title="Giảm cỡ chữ" @click="bumpSize(-2)">A⁻</button>
          <button title="Đổi hoa/thường" @click="cmd('change-case')">Aa</button>
          <button title="Xóa định dạng" @click="cmd('clear-formatting')">A⌫</button>
        </div>
        <div class="ribbon-row">
          <button class="b" title="Đậm" @click="cmd('bold')">B</button>
          <button class="i" title="Nghiêng" @click="cmd('italic')">I</button>
          <button class="u" title="Gạch chân" @click="cmd('underline')">U</button>
          <button class="s" title="Gạch ngang" @click="cmd('strikethrough')">ab</button>
          <button title="Chỉ số dưới" @click="cmd('subscript')">x₂</button>
          <button title="Chỉ số trên" @click="cmd('superscript')">x²</button>
          <label class="color-btn" title="Màu chữ">A<input type="color" v-model="textColor" @input="cmd('text-color', textColor)" /></label>
          <label class="color-btn hl" title="Tô sáng">A<input type="color" v-model="highlight" @input="cmd('highlight-color', highlight)" /></label>
        </div>
        <div class="ribbon-label">Font chữ</div>
      </div>
      <div class="ribbon-group">
        <div class="ribbon-row">
          <button title="Danh sách dấu chấm" @click="cmd('bullet-list')">☰•</button>
          <button title="Danh sách đánh số" @click="cmd('numbered-list')">☰1</button>
          <button title="Danh sách nhiều cấp" @click="cmd('multilevel-list')">☰↳</button>
          <button title="Giảm thụt lề" @click="cmd('indent-decrease')">⇤</button>
          <button title="Tăng thụt lề" @click="cmd('indent-increase')">⇥</button>
          <button title="Sắp xếp" @click="cmd('sort')">A↓Z</button>
          <button title="Hiện ký tự ẩn" @click="cmd('show-hide')">¶</button>
        </div>
        <div class="ribbon-row">
          <button title="Căn trái" @click="cmd('text-align','left')">☰</button>
          <button title="Căn giữa" @click="cmd('text-align','center')">≡</button>
          <button title="Căn phải" @click="cmd('text-align','right')">☰</button>
          <button title="Căn đều" @click="cmd('text-align','justify')">☰</button>
          <button title="Giãn dòng" @click="cmd('line-spacing')">↕</button>
          <label class="color-btn" title="Màu nền đoạn">▦<input type="color" v-model="shading" @input="cmd('paragraph-shading', shading)" /></label>
          <button title="Đường viền" @click="cmd('borders')">▢</button>
        </div>
        <div class="ribbon-label">Đoạn văn</div>
      </div>
    </div>
    
    <div class="word-main">
      <aside class="word-pages">
        <div class="pages-head">Trang</div>
        <div v-for="n in pageCount" :key="n" class="page-thumb" :class="{ active: n === activePage }" @click="goPage(n)">
          <span class="page-num">{{ String(n).padStart(2, '0') }}</span>
          <div class="page-sheet"><i></i><i></i><i></i><i class="short"></i></div>
        </div>
      </aside>
      <div ref="editorRef" class="word-editor" @scroll="onScroll"></div>
      <aside class="word-panel">
        <div class="panel-tabs"><span class="active">Thiết kế</span><span>Kiểu</span><span>Trang</span></div>
        <h4>VĂN BẢN</h4>
        <p>Soạn thảo chuẩn Word, mở file DOCX không vỡ layout.</p>
        <h4>AI VIẾT VĂN BẢN MIỄN PHÍ</h4>
        <textarea v-model="aiPrompt" rows="3" placeholder="Ví dụ: viết đơn xin nghỉ phép 2 ngày vì việc gia đình"></textarea>
        <button class="panel-btn" :disabled="aiBusy" @click="aiWrite">{{ aiBusy ? 'AI đang viết…' : '✦ AI viết và chèn vào văn bản' }}</button>
        <h4>KIỂM TRA CHÍNH TẢ</h4>
        <button class="panel-btn" :disabled="spellBusy" @click="spellCheck">{{ spellBusy ? 'Đang kiểm tra…' : '✓ Kiểm tra lỗi chính tả tiếng Việt' }}</button>
        <div class="spell-result" v-if="spellResult">{{ spellResult }}</div>
        <h4>MẪU VĂN BẢN HÀNH CHÍNH</h4>
        <button class="tpl" v-for="t in templates" :key="t.name" @click="insertText(t.body)">{{ t.name }}</button>
      </aside>
    </div>
    <div class="word-status" v-if="status">{{ status }}</div>
    <p class="credit">Trình soạn thảo SuperDoc · Giấy phép AGPL-3.0</p>
  </div>
</template>

<script lang="ts" setup>
import { onBeforeUnmount, onMounted, ref } from 'vue'
import message from '@/utils/message'

defineEmits<{ (e: 'home'): void }>()
const toolbarRef = ref<HTMLElement>()
const editorRef = ref<HTMLElement>()
let superdoc: any = null
const status = ref('Đang tải trình soạn thảo văn bản…')
const pageCount = ref(1)
const activePage = ref(1)
const fontName = ref('Calibri')
const fontSize = ref(12)
const textColor = ref('#ff0000')
const highlight = ref('#ffff00')
const shading = ref('#dbeafe')
const ribbonTab = ref('home')
const indentLeft = ref(0); const indentRight = ref(0)
const spaceBefore = ref(0); const spaceAfter = ref(8)
const aiPrompt = ref('')
const aiBusy = ref(false)
const templates = [
  { name: 'Đơn xin nghỉ phép', body: '              CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM\n                 Độc lập - Tự do - Hạnh phúc\n                       ---------------\n\nĐƠN XIN NGHỈ PHÉP\n\nKính gửi: Ban Giám đốc\nTôi tên là: ............  Chức vụ: ............\nNay tôi làm đơn này xin phép nghỉ từ ngày .... đến ngày .... vì lý do ............\nTôi cam kết bàn giao công việc đầy đủ trước khi nghỉ.\nKính mong Ban Giám đốc xem xét và chấp thuận.\n\nNgười làm đơn' },
  { name: 'Đơn xin việc', body: '              CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM\n                 Độc lập - Tự do - Hạnh phúc\n                       ---------------\n\nĐƠN XIN VIỆC\n\nKính gửi: Ban Giám đốc Công ty ............\nPhòng Nhân sự Công ty ............\n\nTôi tên là: ............  Sinh ngày: ..../..../........\nĐịa chỉ: ............\nSố điện thoại: ............  Email: ............\n\nQua thông tin tuyển dụng, tôi được biết Quý Công ty đang tuyển vị trí ............ Tôi nhận thấy công việc này phù hợp với chuyên môn và kinh nghiệm của mình nên viết đơn này kính mong Quý Công ty xem xét cho tôi cơ hội ứng tuyển.\n\nTôi đã tốt nghiệp ............ tại ............, chuyên ngành ............ Trong quá trình học tập và làm việc, tôi đã tích lũy được kiến thức, kỹ năng và kinh nghiệm liên quan đến vị trí ứng tuyển.\n\nTôi xin cam đoan những thông tin trên là đúng sự thật. Xin chân thành cảm ơn Quý Công ty đã dành thời gian xem xét đơn xin việc của tôi.\n\n............, ngày .... tháng .... năm ........\nNgười làm đơn\n(Ký và ghi rõ họ tên)' },
  { name: 'Biên bản cuộc họp', body: '              CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM\n                 Độc lập - Tự do - Hạnh phúc\n                       ---------------\n\nBIÊN BẢN CUỘC HỌP\n\nThời gian: ............  Địa điểm: ............\nThành phần tham dự: ............\nNội dung: ............\nKết luận: ............\n\nChủ tọa                    Thư ký' },
  { name: 'Báo cáo công việc', body: '              CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM\n                 Độc lập - Tự do - Hạnh phúc\n                       ---------------\n\nBÁO CÁO\nKết quả công việc\n\nKính gửi:\n\nKính gửi: ............\n1. Kết quả đạt được: ............\n2. Khó khăn, vướng mắc: ............\n3. Kế hoạch tiếp theo: ............\n\nNgười báo cáo' },
  { name: 'Hợp đồng lao động', body: '              CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM\n                 Độc lập - Tự do - Hạnh phúc\n                       ---------------\n\nHỢP ĐỒNG LAO ĐỘNG\n\nBên A (Người sử dụng lao động): ............\nBên B (Người lao động): ............\nĐiều 1. Công việc và địa điểm làm việc: ............\nĐiều 2. Thời hạn hợp đồng: ............\nĐiều 3. Mức lương: ............\n\nBên A                    Bên B' },
]
const insertText = async (text: string) => {
  const doc = superdoc?.activeEditor?.doc
  try {
    if (doc?.create?.paragraph) { for (const line of text.split('\n')) await doc.create.paragraph({ text: line }); return }
    if (doc?.insert) { await doc.insert({ text }); return }
  } catch (e) { console.error(e) }
  await cmd('insert-text', text)
}
const aiWrite = async () => {
  if (!aiPrompt.value.trim()) { message.info('Chủ nhập yêu cầu cho AI trước ạ'); return }
  aiBusy.value = true
  try {
    const res = await fetch('https://text.pollinations.ai/openai', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: 'openai', messages: [
        { role: 'system', content: 'Bạn là trợ lý soạn văn bản hành chính Việt Nam theo Nghị định 30/2020/NĐ-CP. Thể thức bắt buộc: dòng 1 CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM, dòng 2 Độc lập - Tự do - Hạnh phúc, dòng 3 đường kẻ ---------------, tên loại văn bản viết in hoa, Kính gửi, nội dung, địa danh ngày tháng, người ký. Font Times New Roman. Tuyệt đối không dùng markdown, không dấu sao, không giải thích thêm. Chỉ trả về văn bản hoàn chỉnh.' },
        { role: 'user', content: aiPrompt.value },
      ] }),
    })
    const data = await res.json()
    const text = data?.choices?.[0]?.message?.content
    if (!text) throw new Error('empty')
    await insertText(text.replace(/\*\*/g, '').replace(/^#+\s*/gm, ''))
    message.success('AI đã viết và chèn vào văn bản')
  } catch { message.error('AI miễn phí đang bận, chủ thử lại sau ít phút ạ') }
  aiBusy.value = false
}
const spellBusy = ref(false)
const spellResult = ref('')
const spellCheck = async () => {
  spellBusy.value = true; spellResult.value = ''
  let text = ''
  try {
    const doc = superdoc?.activeEditor?.doc
    if (doc?.extract) { const ex = await doc.extract(); text = typeof ex === 'string' ? ex : JSON.stringify(ex) }
    if (!text || text.length < 5) { spellResult.value = 'Chưa có nội dung để kiểm tra ạ.'; spellBusy.value = false; return }
    const res = await fetch('https://text.pollinations.ai/openai', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: 'openai', messages: [
        { role: 'system', content: 'Bạn là biên tập viên tiếng Việt. Kiểm tra lỗi chính tả, dấu câu, viết hoa trong văn bản. Liệt kê từng lỗi dạng: sai -> đúng. Nếu không có lỗi, trả lời: Không phát hiện lỗi chính tả. Ngắn gọn, không markdown.' },
        { role: 'user', content: text.slice(0, 6000) },
      ] }),
    })
    const data = await res.json()
    spellResult.value = data?.choices?.[0]?.message?.content || localSpell(text)
  } catch { spellResult.value = localSpell(text) }
  spellBusy.value = false
}
const localSpell = (text: string) => {
  const fixes: Record<string, string> = { xjn: 'xin', viec: 'việc', cham: 'chăm', chj: 'chỉ', nghiem: 'nghiêm', tuc: 'túc', hoc: 'học', tap: 'tập', lam: 'làm', them: 'thêm' }
  const found = Object.entries(fixes).filter(([wrong]) => new RegExp(`\\b${wrong}\\b`, 'i').test(text)).map(([w, r]) => `${w} -> ${r}`)
  return found.length ? 'Lỗi chính tả phát hiện:\n' + found.join('\n') : 'Không phát hiện lỗi chính tả rõ ràng.'
}
const windowPrint = () => window.print()
const insertImage = async (e: Event) => {
  const file = (e.target as HTMLInputElement).files?.[0]
  if (file) await cmd('image', file)
}
const cmd = async (id: string, value?: any) => {
  try {
    const handle = superdoc?.ui?.commands?.get(id)
    if (!handle) { message.info('Chức năng này đang được bổ sung'); return }
    await handle.executeAsync(value)
  } catch { message.info('Chức năng này đang được bổ sung') }
}
const bumpSize = (d: number) => { fontSize.value = Math.max(8, Number(fontSize.value) + d); cmd('font-size', fontSize.value) }
const pageHeight = () => Math.max(600, (editorRef.value?.clientWidth || 900) * 0.72)
const refreshPages = () => {
  const el = editorRef.value; if (!el) return
  pageCount.value = Math.max(1, Math.round(el.scrollHeight / pageHeight()))
}
const goPage = (n: number) => { activePage.value = n; editorRef.value?.scrollTo({ top: (n - 1) * pageHeight(), behavior: 'smooth' }) }
const onScroll = () => { const el = editorRef.value; if (el) activePage.value = Math.min(pageCount.value, Math.floor(el.scrollTop / pageHeight()) + 1) }
// Tải SuperDoc từ CDN khi người dùng mở Văn bản: giữ trang Slide nhẹ và
// tránh đóng gói thư viện DOCX rất lớn vào bản build chính.
const loadSuperDoc = (): Promise<any> => new Promise((resolve, reject) => {
  const w = window as any
  if (w.SuperDoc) return resolve(w.SuperDoc.SuperDoc || w.SuperDoc)
  const css = document.createElement('link')
  css.rel = 'stylesheet'
  css.href = 'https://cdn.jsdelivr.net/npm/superdoc@2.39.0/dist-cdn/superdoc.min.css'
  document.head.appendChild(css)
  const script = document.createElement('script')
  script.src = 'https://cdn.jsdelivr.net/npm/superdoc@2.39.0/dist-cdn/superdoc.min.js'
  script.onload = () => resolve(w.SuperDoc.SuperDoc || w.SuperDoc)
  script.onerror = reject
  document.head.appendChild(script)
})

const mount = async (doc?: File) => { try {
  const SuperDoc = await loadSuperDoc()
  if (superdoc?.destroy) superdoc.destroy()
  if (editorRef.value) editorRef.value.innerHTML = ''
  if (toolbarRef.value) toolbarRef.value.innerHTML = ''
  superdoc = new SuperDoc({
    selector: editorRef.value as HTMLElement,
    document: doc,
    documentMode: 'editing',
    user: { name: 'Người dùng', email: 'user@office-viet.local' },
    ui: { toolbar: false },
    onReady: () => { status.value = ''; message.success('Văn bản sẵn sàng'); setTimeout(refreshPages, 600); setInterval(refreshPages, 3000); console.log('SuperDoc commands', superdoc?.ui?.commands?.ids) },
  })
  } catch (e) { status.value = 'Không tải được trình soạn thảo. Chủ kiểm tra mạng rồi tải lại trang giúp em.'; console.error(e) }
}

const openFile = async (e: Event) => {
  const file = (e.target as HTMLInputElement).files?.[0]
  if (file) await mount(file)
}

const saveFile = async () => {
  try {
    const blob = await superdoc.export()
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url; a.download = 'van-ban.docx'; a.click()
    URL.revokeObjectURL(url)
  } catch { message.error('Chưa xuất được file, chủ thử lại giúp em') }
}

onMounted(() => mount())
onBeforeUnmount(() => { if (superdoc?.destroy) superdoc.destroy() })
</script>

<style lang="scss" scoped>
.word-app{position:fixed;inset:0;z-index:9000;display:flex;flex-direction:column;background:#f3f5f9;font-family:inherit}
.word-bar{display:flex;align-items:center;gap:14px;height:40px;padding:0 12px;background:#fff;box-sizing:border-box;border-bottom:1px solid #e2e8f0;color:#1e293b}
.icon-btn{border:0;background:transparent;font-size:18px;color:#64748b;cursor:pointer;height:30px;padding:0 10px;border-radius:6px}.icon-btn:hover{background:#f1f5f9}
.word-tabs{display:flex;align-items:center;gap:8px;background:#f8fafc;border-bottom:1px solid #e2e8f0;padding:0 14px;font-size:13px}
.word-tabs .tab{height:40px;padding:0 12px;background:#fff;box-sizing:border-box;border-top:2px solid #2563eb;font-weight:600}
.word-tabs .tab-plus{padding:8px;cursor:pointer;color:#64748b}
.word-main{flex:1;display:flex;min-height:0}
.word-pages{width:150px;background:#fff;border-right:1px solid #e2e8f0;padding:12px 10px;overflow:auto}
.pages-head{font-size:12px;font-weight:700;letter-spacing:.08em;color:#64748b;margin-bottom:12px}
.page-thumb{display:flex;gap:8px;align-items:flex-start;margin-bottom:14px;cursor:pointer}
.page-num{font-size:11px;color:#94a3b8;padding-top:4px}
.page-sheet{flex:1;aspect-ratio:1/1.35;background:#fff;border:2px solid #e2e8f0;border-radius:6px;padding:12px 10px;display:flex;flex-direction:column;gap:6px}
.page-thumb.active .page-sheet{border-color:#2563eb}
.page-sheet i{display:block;height:5px;background:#e2e8f0;border-radius:3px}
.page-sheet i.short{width:55%}
@media(max-width:900px){.word-pages{display:none}}
.word-panel{width:270px;background:#fff;border-left:1px solid #e2e8f0;padding:16px;overflow:auto}
.word-panel h4{font-size:12px;letter-spacing:.08em;margin:20px 0 8px;color:#0f172a}
.word-panel p{font-size:13px;color:#64748b;line-height:1.55;margin:0}
.word-panel textarea{width:100%;border:1px solid #cbd5e1;border-radius:8px;padding:9px;font:inherit;font-size:13px;box-sizing:border-box;resize:vertical}
.panel-btn{width:100%;margin-top:8px;border:0;background:linear-gradient(90deg,#2563eb,#06b6d4);color:#fff;font-weight:700;padding:11px;border-radius:8px;cursor:pointer}
.tpl{display:block;width:100%;text-align:left;margin-top:7px;border:1px solid #e2e8f0;background:#f8fafc;padding:10px 12px;border-radius:8px;cursor:pointer;font-size:13px}
.tpl:hover{background:#eff6ff;border-color:#bfdbfe}
.spell-result{margin-top:9px;background:#f0fdf4;border:1px solid #bbf7d0;border-radius:8px;padding:10px;font-size:13px;line-height:1.6;white-space:pre-wrap;color:#14532d}
.panel-tabs{display:flex;gap:18px;border-bottom:1px solid #e2e8f0;padding-bottom:10px;font-size:14px}
.panel-tabs .active{color:#2563eb;font-weight:700;border-bottom:2px solid #2563eb;padding-bottom:8px}
@media(max-width:900px){.word-panel{display:none}}
.home-btn{border:1px solid rgba(255,255,255,.4);background:rgba(255,255,255,.1);color:#fff;font-weight:700;padding:9px 18px;border-radius:999px;cursor:pointer}
.home-btn:hover{background:#facc15;color:#431407}
.word-title{font-size:14px;font-weight:500;color:#334155}
.word-title em{font-style:normal;color:#a3e635}
.mark{width:34px;height:34px;border-radius:10px;background:#2563eb;color:#fff;display:flex;align-items:center;justify-content:center;font-weight:900}
.spacer{flex:1}
.btn{border:1px solid #cbd5e1;background:#fff;color:#334155;font-weight:600;height:30px;padding:0 14px;border-radius:6px;cursor:pointer;font-size:13px;display:inline-flex;align-items:center}
.btn.primary{background:#2563eb;color:#fff;border-color:#2563eb}
.word-toolbar{background:#fff;border-bottom:1px solid #d7dee8}
.ribbon-tabs{display:flex;gap:22px;background:#fff;padding:8px 14px 0;font-size:14px}
.ribbon-tabs span{cursor:pointer;padding-bottom:7px;color:#475569}
.ribbon-tabs span.active{color:#2563eb;font-weight:700;border-bottom:2px solid #2563eb}
.ribbon-row.big button,.big-btn{display:flex;flex-direction:column;align-items:center;gap:3px;height:auto;padding:7px 12px;cursor:pointer;border-radius:6px;font-size:12px;color:#334155}
.ribbon-row.big b{font-size:24px;font-weight:400}
.ribbon-row label{font-size:12px;color:#475569;display:flex;align-items:center;gap:5px}
.ribbon-row input[type=number]{width:52px;height:26px;border:1px solid #cbd5e1;border-radius:5px;padding:0 6px}
.ribbon{display:flex;gap:0;background:#f8fafc;border-bottom:1px solid #d7dee8;padding:8px 14px 2px;width:100%;box-sizing:border-box}
.ribbon-group{flex:0 0 auto;padding:0 20px;border-right:1px solid #e2e8f0;display:flex;flex-direction:column}
.ribbon-group:first-child{padding-left:0}
.ribbon-row{display:flex;align-items:center;gap:3px;margin-bottom:5px}
.ribbon-row button,.ribbon-row select{height:30px;border:1px solid transparent;background:transparent;border-radius:5px;cursor:pointer;font-size:14px;padding:0 8px;color:#334155}
.ribbon-row select{border-color:#cbd5e1;background:#fff}
.ribbon-row button:hover{background:#eff6ff;border-color:#bfdbfe}
.ribbon-row .b{font-weight:800}.ribbon-row .i{font-style:italic}.ribbon-row .u{text-decoration:underline}.ribbon-row .s{text-decoration:line-through}
.color-btn{position:relative;height:28px;padding:0 7px;display:inline-flex;align-items:center;cursor:pointer;border-radius:5px;font-weight:700;color:#2563eb}
.color-btn.hl{background:#fef08a}
.color-btn input{position:absolute;inset:0;opacity:0;cursor:pointer}
.ribbon-label{text-align:center;font-size:11px;color:#64748b;padding:2px 0 4px}
.word-editor{flex:1;overflow:auto;min-width:0}
.word-status{position:absolute;inset:120px 0 0;display:flex;align-items:center;justify-content:center;color:#475569;font-weight:600;pointer-events:none}
.credit{margin:0;padding:6px 20px;font-size:11px;color:#64748b;background:#fff}
</style>
<style>
/* Menu xổ xuống của SuperDoc (bảng màu, font, cỡ chữ, căn lề) phải nổi
   trên khung Office, không bị che bởi lớp giao diện chính. */
.sd-menu, .sd-menu-surface, .sd-color-picker, .sd-internal-dropdown,
.sd-link-popover, .comments-dropdown__menu, [class*="sd-popover"],
[class*="sd-dropdown"] { z-index: 20000 !important; }
.word-toolbar { overflow: visible !important; position: relative; z-index: 100; }
</style>
