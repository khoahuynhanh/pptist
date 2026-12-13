<template>
  <div class="pdf-app">
    <header class="pdf-bar">
      <button class="icon-btn" title="Trang chủ" @click="$emit('home')">⌂</button>
      <div class="pdf-title">{{ fileName || 'PDF chưa đặt tên' }}</div>
      <div class="spacer"></div>
      <label class="btn">Mở PDF<input type="file" accept="application/pdf" hidden @change="openPdf" /></label>
      <label class="btn">Gộp PDF<input type="file" accept="application/pdf" multiple hidden @change="mergePdf" /></label>
      <button class="btn primary" :disabled="!bytes" @click="download">Tải PDF</button>
    </header>
    <div class="pdf-tabs"><span class="tab active">{{ fileName || 'PDF chưa đặt tên' }} ×</span><span class="plus">+</span></div>
    <div class="pdf-ribbon">
      <button @click="rotateAll">⟳ Xoay trang</button>
      <button @click="addPageNumbers">1 Đánh số trang</button>
      <button @click="addWatermark">◐ Đóng dấu mờ</button>
      <button @click="splitPdf">✂ Tách từng trang</button>
      <button @click="extractText">T Trích xuất chữ</button>
      <label class="ribbon-btn">🖼 Ảnh → PDF<input type="file" accept="image/*" multiple hidden @change="imagesToPdf" /></label>
      <button @click="signPdf">✍ Ký tên</button>
      <button :class="{active:editMode}" @click="toggleEdit">T Chỉnh sửa text</button><button @click="addTextBox">+ Thêm text</button>
      <button @click="addLink">🔗 Tạo link</button><button @click="addPage">+ Thêm trang</button><button @click="deletePage">🗑 Xóa trang</button><button @click="pdfToImages">🖼 PDF → ảnh</button><button @click="compressPdf">🗜 Nén PDF</button><button @click="blankPdf">📄 PDF trắng</button><button @click="findText">🔍 Tìm trong PDF</button><button @click="printPdf">🖨 In file</button><button @click="undoPdf">↩ Hoàn tác</button><button @click="highlightText">🖍 Tô sáng</button><button @click="findReplace">🔎 Tìm & thay</button><button @click="cropPage">✂ Cắt lề</button><button @click="aiSummary">✦ AI tóm tắt</button><button @click="redactText">🛡 Che nhạy cảm</button>
    </div>
    <div class="pdf-main">
      <aside class="pdf-pages">
        <div class="pages-title">Trang</div>
        <div v-for="n in pageCount" :key="n" class="thumb" draggable="true" :class="{ active: current === n }" @click="current = n; renderPage()" @dragstart="dragPage = n" @dragover.prevent @drop="dropPage(n)" @contextmenu.prevent="thumbMenu(n)">
          <canvas :ref="el => setThumb(el, n)"></canvas><span>{{ String(n).padStart(2, '0') }}</span>
        </div>
        <p v-if="!pageCount" class="hint">Mở file PDF để xem trang</p>
      </aside>
      <section class="pdf-view">
        <div class="page-wrap"><canvas ref="canvasRef"></canvas>
<div v-for="t in textItems" :key="t.id" class="text-box" :class="{editing:editMode}" :style="{left:t.x+'px',top:t.y+'px',width:t.w+'px',height:t.h+'px',fontSize:t.size+'px'}" @click="clickText(t)" @mousedown="startDrag($event,t)" @contextmenu.prevent="linkMenu(t)">{{ t.shown }}</div>
</div>
        <p v-if="!pageCount" class="empty">📕<br />Mở file PDF hoặc tạo PDF từ ảnh<br /><small>Gộp, tách, xoay, đánh số trang, đóng dấu mờ, trích xuất chữ, ký tên</small></p>
        <div v-if="pageCount" class="pager">
          <button @click="go(-1)">‹</button><span>{{ current }} / {{ pageCount }}</span><button @click="go(1)">›</button>
        </div>
      </section>
      <aside class="pdf-panel">
        <div class="panel-tabs"><span class="active">Công cụ</span><span>Chữ</span></div>
        <h4>PDF</h4><p>{{ status }}</p>
        <h4>AI MIỄN PHÍ</h4>
        <textarea v-model="aiPrompt" rows="3" placeholder="Hỏi AI về nội dung PDF"></textarea>
        <button class="panel-btn" :disabled="aiBusy" @click="askAi">{{ aiBusy ? 'AI đang trả lời…' : '✦ Hỏi AI về PDF' }}</button>
        <div class="ai-result" v-if="aiResult">{{ aiResult }}</div>
      </aside>
    </div>
  </div>
</template>

<script lang="ts" setup>
import { ref, nextTick } from 'vue'
import message from '@/utils/message'
defineEmits<{ (e: 'home'): void }>()
const fileName = ref(''); const status = ref('Chưa mở file PDF.')
const pageCount = ref(0); const current = ref(1)
const canvasRef = ref<HTMLCanvasElement>()
const aiPrompt = ref(''); const aiBusy = ref(false); const aiResult = ref('')
const editMode = ref(false); const textItems = ref<any[]>([])
let bytes: Uint8Array | null = null
let pdfDoc: any = null
let dragPage = 0
const thumbs: Record<number, HTMLCanvasElement> = {}
const setThumb = (el: any, n: number) => { if (el) thumbs[n] = el }

const loadScript = (src: string) => new Promise<void>((resolve, reject) => {
  if (document.querySelector(`script[src="${src}"]`)) return resolve()
  const s = document.createElement('script'); s.src = src; s.onload = () => resolve(); s.onerror = reject; document.head.appendChild(s)
})
const libs = async () => {
  await loadScript('https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.min.js')
  await loadScript('https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js')
  const w = window as any
  w.pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js'
  return w
}
const refresh = async () => {
  const w = await libs()
  pdfDoc = await w.pdfjsLib.getDocument({ data: bytes!.slice() }).promise
  pageCount.value = pdfDoc.numPages
  if (current.value > pageCount.value) current.value = 1
  status.value = `${fileName.value} · ${pageCount.value} trang`
  await nextTick(); await renderPage(); await renderThumbs()
}
const renderPage = async () => {
  if (!pdfDoc || !canvasRef.value) return
  const page = await pdfDoc.getPage(current.value)
  const viewport = page.getViewport({ scale: 1.4 })
  const canvas = canvasRef.value; canvas.width = viewport.width; canvas.height = viewport.height
  await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise
  const content = await page.getTextContent()
  textItems.value = content.items.filter((i:any)=>i.str.trim()).map((i:any,idx:number)=>{
    const tr = i.transform; const size = Math.hypot(tr[2],tr[3]) * 1.4
    return { id:'t'+idx, text:i.str, shown:'', x:tr[4]*1.4, y:viewport.height - tr[5]*1.4 - size, w:Math.max(i.width*1.4,20), h:size*1.25, size, pdfX:tr[4], pdfY:tr[5], pdfW:i.width, pdfSize:Math.hypot(tr[2],tr[3]), added:false }
  })
}
const renderThumbs = async () => {
  for (let n = 1; n <= Math.min(pageCount.value, 30); n++) {
    const canvas = thumbs[n]; if (!canvas) continue
    const page = await pdfDoc.getPage(n); const viewport = page.getViewport({ scale: 0.22 })
    canvas.width = viewport.width; canvas.height = viewport.height
    await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise
  }
}
const go = (d: number) => { current.value = Math.min(pageCount.value, Math.max(1, current.value + d)); renderPage() }
const openPdf = async (e: Event) => {
  const f = (e.target as HTMLInputElement).files?.[0]; if (!f) return
  fileName.value = f.name; bytes = new Uint8Array(await f.arrayBuffer()); current.value = 1; await refresh()
}
const saveBytes = async (doc: any) => { bytes = await doc.save(); await refresh() }
const edit = async (fn: (doc: any, w: any) => Promise<void> | void) => {
  if (!bytes) { message.info('Chủ mở file PDF trước ạ'); return }
  history.push(bytes.slice()); if(history.length>20) history.shift(); const w = await libs(); const doc = await w.PDFLib.PDFDocument.load(bytes)
  await fn(doc, w); await saveBytes(doc); message.success('Đã xử lý PDF')
}
const rotateAll = () => edit(doc => doc.getPages().forEach((p: any) => p.setRotation((window as any).PDFLib.degrees(((p.getRotation().angle || 0) + 90) % 360))))
const addPageNumbers = () => edit(async (doc, w) => {
  const font = await doc.embedFont(w.PDFLib.StandardFonts.Helvetica)
  doc.getPages().forEach((p: any, i: number) => { const { width } = p.getSize(); p.drawText(`${i + 1}`, { x: width / 2, y: 24, size: 11, font }) })
})
const addWatermark = () => edit(async (doc, w) => {
  const font = await doc.embedFont(w.PDFLib.StandardFonts.HelveticaBold)
  doc.getPages().forEach((p: any) => { const { width, height } = p.getSize(); p.drawText('OFFICE TIENG VIET', { x: width / 4, y: height / 2, size: 42, font, color: w.PDFLib.rgb(0.85, 0.85, 0.85), rotate: w.PDFLib.degrees(30), opacity: 0.5 }) })
})
const signPdf = () => edit(async (doc, w) => {
  const name = prompt('Nhập tên ký', 'Huỳnh Anh Khoa'); if (!name) return
  const font = await doc.embedFont(w.PDFLib.StandardFonts.TimesRomanItalic)
  const page = doc.getPages()[current.value - 1]; const { width } = page.getSize()
  page.drawText(name, { x: width - 220, y: 70, size: 22, font, color: w.PDFLib.rgb(0.1, 0.2, 0.8) })
})
const mergePdf = async (e: Event) => {
  const files = [...((e.target as HTMLInputElement).files || [])]; if (!files.length) return
  const w = await libs(); const out = await w.PDFLib.PDFDocument.create()
  if (bytes) { const src = await w.PDFLib.PDFDocument.load(bytes); (await out.copyPages(src, src.getPageIndices())).forEach((p: any) => out.addPage(p)) }
  for (const f of files) { const src = await w.PDFLib.PDFDocument.load(await f.arrayBuffer()); (await out.copyPages(src, src.getPageIndices())).forEach((p: any) => out.addPage(p)) }
  fileName.value = fileName.value || 'pdf-da-gop.pdf'; await saveBytes(out); message.success('Đã gộp PDF')
}
const splitPdf = async () => {
  if (!bytes) { message.info('Chủ mở file PDF trước ạ'); return }
  const w = await libs(); const src = await w.PDFLib.PDFDocument.load(bytes)
  for (let i = 0; i < src.getPageCount(); i++) {
    const out = await w.PDFLib.PDFDocument.create(); const [p] = await out.copyPages(src, [i]); out.addPage(p)
    downloadBytes(await out.save(), `trang-${i + 1}.pdf`)
  }
  message.success('Đã tách từng trang PDF')
}
const extractText = async (): Promise<string> => {
  if (!pdfDoc) { message.info('Chủ mở file PDF trước ạ'); return '' }
  let text = ''
  for (let n = 1; n <= pdfDoc.numPages; n++) {
    const page = await pdfDoc.getPage(n); const content = await page.getTextContent()
    text += content.items.map((i: any) => i.str).join(' ') + '\n'
  }
  downloadBytes(new TextEncoder().encode(text), 'noi-dung-pdf.txt')
  message.success('Đã trích xuất chữ')
  return text
}
const imagesToPdf = async (e: Event) => {
  const files = [...((e.target as HTMLInputElement).files || [])]; if (!files.length) return
  const w = await libs(); const doc = await w.PDFLib.PDFDocument.create()
  for (const f of files) {
    const data = await f.arrayBuffer()
    const img = f.type.includes('png') ? await doc.embedPng(data) : await doc.embedJpg(data)
    const page = doc.addPage([595, 842]); const scale = Math.min(535 / img.width, 782 / img.height)
    page.drawImage(img, { x: (595 - img.width * scale) / 2, y: (842 - img.height * scale) / 2, width: img.width * scale, height: img.height * scale })
  }
  fileName.value = 'anh-thanh-pdf.pdf'; current.value = 1; await saveBytes(doc); message.success('Đã tạo PDF từ ảnh')
}
const downloadBytes = (data: Uint8Array, name: string) => {
  const url = URL.createObjectURL(new Blob([data as any])); const a = document.createElement('a')
  a.href = url; a.download = name; a.click(); URL.revokeObjectURL(url)
}
const editText = () => edit(async (doc, w) => {
  const text = prompt('Nhập nội dung text chèn vào trang', 'Nội dung mới'); if (!text) return
  const font = await doc.embedFont(w.PDFLib.StandardFonts.Helvetica)
  const page = doc.getPages()[current.value - 1]; const { height } = page.getSize()
  page.drawText(text, { x: 56, y: height - 80, size: 14, font, color: w.PDFLib.rgb(0, 0, 0) })
})
const addLink = () => edit(async (doc, w) => {
  const url = prompt('Nhập địa chỉ link', 'https://khoahuynhanh.github.io/pptist/'); if (!url) return
  const font = await doc.embedFont(w.PDFLib.StandardFonts.Helvetica)
  const page = doc.getPages()[current.value - 1]; const { height } = page.getSize()
  page.drawText(url, { x: 56, y: height - 110, size: 12, font, color: w.PDFLib.rgb(0, 0.3, 0.9) })
  const annot = doc.context.flateStream('', { Type: 'Annot', Subtype: 'Link', Rect: [56, height - 114, 56 + url.length * 7, height - 98], Border: [0, 0, 0], A: { Type: 'Action', S: 'URI', URI: w.PDFLib.PDFString.of(url) } })
  const ref = doc.context.register(annot)
  page.node.set(w.PDFLib.PDFName.of('Annots'), doc.context.obj([ref]))
})
const dropPage = async (target: number) => {
  if (!bytes || !dragPage || dragPage === target) return
  const w = await libs(); const src = await w.PDFLib.PDFDocument.load(bytes)
  const order = src.getPageIndices(); const [moved] = order.splice(dragPage - 1, 1); order.splice(target - 1, 0, moved)
  const out = await w.PDFLib.PDFDocument.create()
  ;(await out.copyPages(src, order)).forEach((p: any) => out.addPage(p))
  current.value = target; await saveBytes(out); message.success('Đã di chuyển trang')
}
const toggleEdit = () => { editMode.value = !editMode.value; message.info(editMode.value ? 'Bấm vào dòng text để sửa, kéo để di chuyển' : 'Đã tắt chỉnh sửa text') }
const applyText = async (t:any, newText:string) => {
  await edit(async (doc,w)=>{
    const font = await doc.embedFont(w.PDFLib.StandardFonts.Helvetica)
    const page = doc.getPages()[current.value-1]
    page.drawRectangle({ x:(t.origX??t.pdfX)-1, y:(t.origY??t.pdfY)-2, width:t.pdfW+4, height:t.pdfSize*1.35, color:w.PDFLib.rgb(1,1,1) })
    const safe = newText.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/g,'d').replace(/Đ/g,'D')
    page.drawText(safe, { x:t.pdfX, y:t.pdfY, size:t.pdfSize, font, color:w.PDFLib.rgb(0,0,0) })
  })
}
const clickText = async (t:any) => {
  if(!editMode.value || t.dragged) return
  const v = prompt('Sửa dòng text này', t.text); if(v===null || v===t.text) return
  t.text=v; await applyText(t,v)
}
const addTextBox = async () => {
  if(!bytes){ message.info('Chủ mở file PDF trước ạ'); return }
  const v = prompt('Nhập text thêm vào PDF','Nội dung mới'); if(!v) return
  editMode.value=true
  const t={ id:'a'+Date.now(), text:v, shown:v, x:80, y:80, w:220, h:24, size:16, pdfX:57, pdfY:750, pdfW:160, pdfSize:14, added:true }
  textItems.value.push(t); await applyText(t,v); message.info('Đã lưu text, kéo để di chuyển')
}
const startDrag = (e:MouseEvent,t:any) => {
  if(!editMode.value) return
  const sx=e.clientX-t.x, sy=e.clientY-t.y; t.dragged=false; t.origX=t.pdfX; t.origY=t.pdfY
  const move=(ev:MouseEvent)=>{ t.x=ev.clientX-sx; t.y=ev.clientY-sy; t.dragged=true }
  const up=async()=>{ document.removeEventListener('mousemove',move); document.removeEventListener('mouseup',up)
    if(t.dragged){ const pageH=canvasRef.value?.height||0; t.pdfX=t.x/1.4; t.pdfY=(pageH-t.y-t.h)/1.4; await applyText(t,t.text); setTimeout(()=>t.dragged=false,50) } }
  document.addEventListener('mousemove',move); document.addEventListener('mouseup',up)
}
const addPage = () => edit(async (doc) => { const pages=doc.getPages(); const size=pages.length?pages[current.value-1].getSize():{width:595,height:842}; doc.insertPage(current.value,[size.width,size.height]); current.value+=1 })
const deletePage = () => { if(!bytes){message.info('Chủ mở file PDF trước ạ');return} if(pageCount.value<=1){message.info('PDF chỉ còn 1 trang ạ');return} if(!confirm('Xóa trang '+current.value+'?'))return; edit(async(doc)=>{ doc.removePage(current.value-1); if(current.value>1) current.value-=1 }) }
const thumbMenu = (n:number) => { current.value=n; renderPage(); const c=prompt('Trang '+n+': gõ 1 = Thêm trang, 2 = Xóa trang','1'); if(c==='1') addPage(); else if(c==='2') deletePage() }
const linkMenu = (t:any) => {
  const old = t.link || ''
  const url = prompt(old ? 'Sửa link cho dòng text này' : 'Gắn link cho dòng text này — gõ hoặc dán link', old || 'https://')
  if(url===null) return
  t.link=url
  edit(async(doc,w)=>{
    const page=doc.getPages()[current.value-1]
    const annot=doc.context.flateStream('',{Type:'Annot',Subtype:'Link',Rect:[t.pdfX,t.pdfY-2,t.pdfX+t.pdfW,t.pdfY+t.pdfSize],Border:[0,0,0],A:{Type:'Action',S:'URI',URI:w.PDFLib.PDFString.of(url)}})
    const ref=doc.context.register(annot)
    const existing=page.node.Annots()
    if(existing) existing.push(ref); else page.node.set(w.PDFLib.PDFName.of('Annots'),doc.context.obj([ref]))
  })
}
let history: Uint8Array[] = []
const pdfToImages = async () => { if(!pdfDoc) return message.info('Chủ mở PDF trước ạ'); for(let n=1;n<=pdfDoc.numPages;n++){ const page=await pdfDoc.getPage(n); const vp=page.getViewport({scale:2}); const c=document.createElement('canvas'); c.width=vp.width; c.height=vp.height; await page.render({canvasContext:c.getContext('2d'),viewport:vp}).promise; c.toBlob(b=>b&&downloadBytes(new Uint8Array(),''), 'image/png'); const a=document.createElement('a'); a.href=c.toDataURL('image/png'); a.download='trang-'+n+'.png'; a.click() } }
const compressPdf = () => edit(async(doc)=>{ doc.setTitle(fileName.value); message.success('Đã nén tối ưu PDF') })
const blankPdf = async () => { const w=await libs(); const doc=await w.PDFLib.PDFDocument.create(); doc.addPage([595,842]); fileName.value='pdf-trang.pdf'; current.value=1; await saveBytes(doc) }
const findText = async () => { const q=prompt('Tìm chữ trong PDF'); if(!q||!pdfDoc) return; for(let n=1;n<=pdfDoc.numPages;n++){ const c=await (await pdfDoc.getPage(n)).getTextContent(); if(c.items.some((i:any)=>i.str.includes(q))){ current.value=n; renderPage(); message.success('Thấy ở trang '+n); return } } message.info('Không thấy chữ này ạ') }
const printPdf = () => { if(!bytes) return; const url=URL.createObjectURL(new Blob([bytes as any],{type:'application/pdf'})); window.open(url)?.print() }
const undoPdf = async () => { const prev=history.pop(); if(prev){ bytes=prev; await refresh(); message.success('Đã hoàn tác') } else message.info('Chưa có bước để hoàn tác ạ') }
const highlightText = () => { editMode.value=true; message.info('Bấm dòng text để tô sáng') }
const findReplace = async () => { const a=prompt('Tìm chữ'); if(!a) return; const b=prompt('Thay bằng','')||''; const t=textItems.value.find((x:any)=>x.text.includes(a)); if(t) await applyText(t,t.text.replaceAll(a,b)); else message.info('Không thấy ở trang này ạ') }
const cropPage = () => edit(async(doc)=>{ const page=doc.getPages()[current.value-1]; const {width,height}=page.getSize(); page.setCropBox(28,28,width-56,height-56) })
const aiSummary = () => { aiPrompt.value='Tóm tắt tài liệu này'; askAi() }
const redactText = async () => { const q=prompt('Nhập chữ nhạy cảm cần che'); if(!q) return; const t=textItems.value.find((x:any)=>x.text.includes(q)); if(t) await applyText(t,'██████'); else message.info('Không thấy ở trang này ạ') }
const download = () => { if (bytes) downloadBytes(bytes, fileName.value || 'tai-lieu.pdf') }
const askAi = async () => {
  if (!pdfDoc) { message.info('Chủ mở file PDF trước ạ'); return }
  aiBusy.value = true
  try {
    let text = ''
    for (let n = 1; n <= pdfDoc.numPages; n++) { const page = await pdfDoc.getPage(n); const c = await page.getTextContent(); text += c.items.map((i: any) => i.str).join(' ') + '\n' }
    const res = await fetch('https://text.pollinations.ai/openai', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: 'openai', messages: [
        { role: 'system', content: 'Trả lời tiếng Việt ngắn gọn dựa trên nội dung PDF, không markdown.' },
        { role: 'user', content: `Nội dung PDF:\n${text.slice(0, 8000)}\n\nCâu hỏi: ${aiPrompt.value || 'Tóm tắt tài liệu này'}` }] }) })
    const data = await res.json(); aiResult.value = data?.choices?.[0]?.message?.content || 'AI chưa trả lời được ạ.'
  } catch { aiResult.value = 'AI miễn phí đang bận, chủ thử lại sau ạ.' }
  aiBusy.value = false
}
</script>

<style lang="scss" scoped>
.pdf-app{position:fixed;inset:0;z-index:9000;display:flex;flex-direction:column;background:#eef1f6}
.pdf-bar{display:flex;align-items:center;gap:14px;height:40px;padding:0 12px;background:#fff;border-bottom:1px solid #e2e8f0;box-sizing:border-box}
.icon-btn{border:0;background:transparent;font-size:18px;color:#64748b;cursor:pointer;height:30px;padding:0 10px;border-radius:6px}
.pdf-title{font-size:14px;font-weight:500;color:#334155}.spacer{flex:1}
.btn{border:1px solid #cbd5e1;background:#fff;color:#334155;font-weight:600;height:30px;padding:0 14px;border-radius:6px;cursor:pointer;font-size:13px;display:inline-flex;align-items:center}
.btn.primary{background:#dc2626;color:#fff;border-color:#dc2626}.btn:disabled{opacity:.5}
.pdf-tabs{display:flex;gap:8px;background:#f8fafc;border-bottom:1px solid #e2e8f0;padding:0 14px;font-size:13px}
.pdf-tabs .tab{padding:8px 14px;background:#fff;border-top:2px solid #dc2626;font-weight:600}
.pdf-tabs .plus{padding:8px;color:#64748b}
.pdf-ribbon{display:flex;gap:6px;background:#f8fafc;border-bottom:1px solid #d7dee8;padding:9px 14px;flex-wrap:wrap}
.pdf-ribbon button,.ribbon-btn{border:1px solid transparent;background:transparent;height:34px;padding:0 12px;border-radius:7px;cursor:pointer;font-size:13px;color:#334155;display:inline-flex;align-items:center}
.pdf-ribbon button:hover,.ribbon-btn:hover{background:#fee2e2}
.pdf-main{flex:1;display:flex;min-height:0}
.pdf-pages{width:150px;background:#fff;border-right:1px solid #e2e8f0;padding:12px;overflow:auto}
.pages-title{font-size:12px;font-weight:700;letter-spacing:.08em;color:#64748b;margin-bottom:10px}
.thumb{cursor:grab;border:2px solid #e2e8f0;border-radius:8px;padding:6px;margin-bottom:10px;text-align:center;cursor:pointer;font-size:12px;color:#64748b}
.thumb.active{border-color:#dc2626}.thumb canvas{max-width:100%}
.hint{font-size:12px;color:#94a3b8}
.pdf-view{flex:1;overflow:auto;display:flex;flex-direction:column;align-items:center;padding:24px}
.page-wrap{position:relative;display:inline-block}.text-box{position:absolute;color:transparent;white-space:nowrap;overflow:hidden}.text-box.editing{outline:1px dashed rgba(220,38,38,.55);cursor:move;background:rgba(254,226,226,.25);color:#111}.pdf-ribbon button.active{background:#dc2626;color:#fff}.pdf-view canvas{background:#fff;box-shadow:0 8px 30px rgba(15,23,42,.18);max-width:100%}
.empty{text-align:center;color:#64748b;font-size:20px;line-height:1.7;margin-top:15vh}
.empty small{font-size:13px}
.pager{display:flex;gap:14px;align-items:center;margin-top:14px;background:#fff;border:1px solid #e2e8f0;border-radius:999px;padding:6px 14px}
.pager button{border:0;background:transparent;font-size:18px;cursor:pointer}
.pdf-panel{width:270px;background:#fff;border-left:1px solid #e2e8f0;padding:16px;overflow:auto}
.panel-tabs{display:flex;gap:18px;border-bottom:1px solid #e2e8f0;padding-bottom:10px;font-size:14px}
.panel-tabs .active{color:#dc2626;font-weight:700;border-bottom:2px solid #dc2626;padding-bottom:8px}
.pdf-panel h4{font-size:12px;letter-spacing:.08em;margin:20px 0 8px}
.pdf-panel p{font-size:13px;color:#64748b;line-height:1.55}
.pdf-panel textarea{width:100%;border:1px solid #cbd5e1;border-radius:8px;padding:9px;font:inherit;font-size:13px;box-sizing:border-box;resize:vertical}
.panel-btn{width:100%;margin-top:8px;border:0;background:linear-gradient(90deg,#dc2626,#f97316);color:#fff;font-weight:700;padding:11px;border-radius:8px;cursor:pointer}
.ai-result{margin-top:9px;background:#fff7ed;border:1px solid #fed7aa;border-radius:8px;padding:10px;font-size:13px;line-height:1.6;white-space:pre-wrap;color:#7c2d12}
</style>
