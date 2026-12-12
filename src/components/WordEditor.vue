<template>
  <div class="word-app">
    <header class="word-bar">
      <button class="icon-btn" title="Trang chủ Office Tiếng Việt" @click="$emit('home')">⌂</button>
      <div class="word-title">Văn bản chưa đặt tên</div>
      <div class="spacer"></div>
      <label class="btn">Mở file DOCX<input type="file" accept=".docx" hidden @change="openFile" /></label>
      <button class="btn primary" @click="saveFile">Tải DOCX</button>
    </header>
    <div class="word-tabs"><span class="tab active">Văn bản chưa đặt tên ×</span><span class="tab-plus">+</span></div>
    <div ref="toolbarRef" class="word-toolbar"></div>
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
        <h4>AI MIỄN PHÍ</h4>
        <p>AI viết và sửa văn bản không cần key sẽ được thêm tại đây.</p>
        <h4>MẪU VĂN BẢN</h4>
        <p>Đơn từ, báo cáo, hợp đồng, biên bản.</p>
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
    ui: { toolbar: { container: toolbarRef.value } },
    onReady: () => { status.value = ''; message.success('Văn bản sẵn sàng'); setTimeout(refreshPages, 600); setInterval(refreshPages, 3000) },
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
.word-app{position:fixed;inset:0;z-index:100;display:flex;flex-direction:column;background:#f3f5f9;font-family:inherit}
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
