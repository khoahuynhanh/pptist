<template>
  <div class="word-app">
    <header class="word-bar">
      <button class="home-btn" @click="$emit('home')">⌂ Trang chủ</button>
      <div class="word-title"><span class="mark">W</span> Văn bản <em>Tiếng Việt</em></div>
      <div class="spacer"></div>
      <label class="btn">Mở file DOCX<input type="file" accept=".docx" hidden @change="openFile" /></label>
      <button class="btn primary" @click="saveFile">Tải DOCX</button>
    </header>
    <div ref="toolbarRef" class="word-toolbar"></div>
    <div ref="editorRef" class="word-editor"></div>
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
    onReady: () => { status.value = ''; message.success('Văn bản sẵn sàng') },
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
.word-app{position:fixed;inset:0;z-index:9000;display:flex;flex-direction:column;background:#e8edf3}
.word-bar{display:flex;align-items:center;gap:18px;padding:12px 20px;background:linear-gradient(90deg,#052e16,#14532d);color:#fff}
.home-btn{border:1px solid rgba(255,255,255,.4);background:rgba(255,255,255,.1);color:#fff;font-weight:700;padding:9px 18px;border-radius:999px;cursor:pointer}
.home-btn:hover{background:#facc15;color:#431407}
.word-title{font-size:19px;font-weight:800;display:flex;align-items:center;gap:10px}
.word-title em{font-style:normal;color:#a3e635}
.mark{width:34px;height:34px;border-radius:10px;background:#2563eb;color:#fff;display:flex;align-items:center;justify-content:center;font-weight:900}
.spacer{flex:1}
.btn{border:1px solid rgba(255,255,255,.4);background:transparent;color:#fff;font-weight:700;padding:9px 18px;border-radius:999px;cursor:pointer;font-size:14px}
.btn.primary{background:#facc15;color:#431407;border-color:#facc15}
.word-toolbar{background:#fff;border-bottom:1px solid #d7dee8}
.word-editor{flex:1;overflow:auto}
.word-status{position:absolute;inset:120px 0 0;display:flex;align-items:center;justify-content:center;color:#475569;font-weight:600;pointer-events:none}
.credit{margin:0;padding:6px 20px;font-size:11px;color:#64748b;background:#fff}
</style>
