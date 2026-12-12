<template>
  <div class="sheet-app">
    <header class="sheet-bar">
      <button class="icon-btn" title="Trang chủ" @click="$emit('home')">⌂</button>
      <div class="sheet-title">Bảng tính chưa đặt tên</div>
      <div class="spacer"></div>
      <button class="btn" @click="addRow">+ Hàng</button>
      <button class="btn" @click="addCol">+ Cột</button>
      <button class="btn" @click="windowPrint">Xuất PDF</button><button class="btn primary" @click="exportCsv">Tải CSV</button>
    </header>
    <div class="sheet-tabs"><span class="tab active">Bảng tính chưa đặt tên ×</span><span class="plus">+</span></div>
    <div class="formula-bar"><span>fx</span><input v-model="formula" @keydown.enter="commitFormula" placeholder="Nhập giá trị hoặc công thức, ví dụ =SUM(A1:A5)" /></div>
    <div class="sheet-main">
      <table>
        <thead><tr><th></th><th v-for="c in cols" :key="c">{{ colName(c) }}</th></tr></thead>
        <tbody>
          <tr v-for="r in rows" :key="r">
            <th>{{ r }}</th>
            <td v-for="c in cols" :key="c" :class="{ active: sel.r === r && sel.c === c }" @click="select(r, c)">
              <input v-if="sel.r === r && sel.c === c" v-model="cells[key(r,c)]" @keydown.enter="moveDown" />
              <span v-else>{{ display(r, c) }}</span>
            </td>
          </tr>
        </tbody>
      </table>
      <aside class="sheet-panel">
        <div class="panel-tabs"><span class="active">Thiết kế</span><span>Dữ liệu</span></div>
        <h4>BẢNG TÍNH</h4><p>Gõ số, dùng công thức =SUM, =AVERAGE, =A1+B1. Tải CSV mở bằng Excel.</p>
        <h4>AI PHÂN TÍCH BẢNG TÍNH</h4>
        <button class="ai-btn" :disabled="aiBusy" @click="aiAnalyze">{{ aiBusy ? 'AI đang phân tích…' : '✦ AI phân tích số liệu' }}</button>
        <div class="ai-result" v-if="aiResult">{{ aiResult }}</div>
      </aside>
    </div>
  </div>
</template>

<script lang="ts" setup>
import { reactive, ref, watch } from 'vue'
defineEmits<{ (e: 'home'): void }>()
const rows = ref(20); const cols = ref(8)
const cells = reactive<Record<string, string>>({ A1: 'Hạng mục', B1: 'Số tiền', A2: 'Doanh thu', B2: '1500000', A3: 'Chi phí', B3: '900000', A4: 'Lợi nhuận', B4: '=B2-B3' })
const sel = reactive({ r: 1, c: 1 }); const formula = ref('')
try { const saved = localStorage.getItem('office-sheet'); if (saved) Object.assign(cells, JSON.parse(saved)) } catch {}
watch(cells, () => localStorage.setItem('office-sheet', JSON.stringify(cells)), { deep: true })
const key = (r: number, c: number) => `${colName(c)}${r}`
const colName = (c: number) => String.fromCharCode(64 + c)
const select = (r: number, c: number) => { sel.r = r; sel.c = c; formula.value = cells[key(r, c)] || '' }
const commitFormula = () => { cells[key(sel.r, sel.c)] = formula.value }
const moveDown = () => select(Math.min(rows.value, sel.r + 1), sel.c)
const addRow = () => rows.value++
const addCol = () => cols.value = Math.min(20, cols.value + 1)
const num = (refName: string): number => {
  const v = cells[refName] || ''
  if (v.startsWith('=')) return calc(v.slice(1))
  return parseFloat(v.replace(/[^\d.-]/g, '')) || 0
}
const calc = (expr: string): number => {
  const sum = /^SUM\(([A-Z])(\d+):([A-Z])(\d+)\)$/i.exec(expr.trim())
  if (sum) { let t = 0; for (let r = +sum[2]; r <= +sum[4]; r++) t += num(`${sum[1].toUpperCase()}${r}`); return t }
  const avg = /^AVERAGE\(([A-Z])(\d+):([A-Z])(\d+)\)$/i.exec(expr.trim())
  if (avg) { let t = 0, n = 0; for (let r = +avg[2]; r <= +avg[4]; r++) { t += num(`${avg[1].toUpperCase()}${r}`); n++ } return n ? t / n : 0 }
  const safe = expr.replace(/([A-Z]+\d+)/gi, m => String(num(m.toUpperCase())))
  if (/^[0-9+\-*/(). ]+$/.test(safe)) { try { return Function(`return (${safe})`)() } catch { return 0 } }
  return 0
}
const display = (r: number, c: number) => {
  const v = cells[key(r, c)] || ''
  const out = v.startsWith('=') ? String(calc(v.slice(1))) : v
  return /^-?\d+(\.\d+)?$/.test(out) ? Number(out).toLocaleString('vi-VN') : out
}
const windowPrint = () => window.print()
const aiBusy = ref(false); const aiResult = ref('')
const aiAnalyze = async () => {
  aiBusy.value = true
  const data: string[] = []
  for (let r = 1; r <= rows.value; r++) { const row: string[] = []; for (let c = 1; c <= cols.value; c++) row.push(display(r, c)); if (row.some(Boolean)) data.push(row.join(' | ')) }
  try {
    const res = await fetch('https://text.pollinations.ai/openai', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: 'openai', messages: [{ role: 'user', content: 'Phân tích bảng số liệu sau bằng tiếng Việt, nêu nhận xét và đề xuất, không markdown:\n' + data.join('\n') }] }) })
    const d = await res.json(); aiResult.value = d?.choices?.[0]?.message?.content || 'AI chưa trả lời được ạ.'
  } catch { aiResult.value = 'AI miễn phí đang bận, thử lại sau ạ.' }
  aiBusy.value = false
}
const exportCsv = () => {
  const lines: string[] = []
  for (let r = 1; r <= rows.value; r++) {
    const row: string[] = []
    for (let c = 1; c <= cols.value; c++) row.push(`"${display(r, c).replace(/"/g, '""')}"`)
    lines.push(row.join(','))
  }
  const url = URL.createObjectURL(new Blob(['\ufeff' + lines.join('\n')], { type: 'text/csv' }))
  const a = document.createElement('a'); a.href = url; a.download = 'bang-tinh.csv'; a.click(); URL.revokeObjectURL(url)
}
</script>

<style lang="scss" scoped>
.sheet-app{position:fixed;inset:0;z-index:9000;display:flex;flex-direction:column;background:#f3f5f9}
.sheet-bar{display:flex;align-items:center;gap:14px;height:40px;padding:0 12px;background:#fff;border-bottom:1px solid #e2e8f0;box-sizing:border-box}
.icon-btn{border:0;background:transparent;font-size:18px;color:#64748b;cursor:pointer;height:30px;padding:0 10px;border-radius:6px}
.sheet-title{font-size:14px;font-weight:500;color:#334155}.spacer{flex:1}
.btn{border:1px solid #cbd5e1;background:#fff;color:#334155;font-weight:600;height:30px;padding:0 14px;border-radius:6px;cursor:pointer;font-size:13px}
.btn.primary{background:#16a34a;color:#fff;border-color:#16a34a}
.sheet-tabs{display:flex;gap:8px;background:#f8fafc;border-bottom:1px solid #e2e8f0;padding:0 14px;font-size:13px}
.sheet-tabs .tab{padding:8px 14px;background:#fff;border-top:2px solid #16a34a;font-weight:600}
.sheet-tabs .plus{padding:8px;color:#64748b}
.formula-bar{display:flex;gap:10px;align-items:center;background:#fff;border-bottom:1px solid #e2e8f0;padding:6px 14px}
.formula-bar span{font-style:italic;color:#64748b}
.formula-bar input{flex:1;height:30px;border:1px solid #cbd5e1;border-radius:6px;padding:0 10px}
.sheet-main{flex:1;display:flex;min-height:0;overflow:auto}
table{border-collapse:collapse;background:#fff;height:fit-content}
th,td{border:1px solid #e2e8f0;min-width:110px;height:30px;padding:0 8px;font-size:13px;text-align:left}
thead th,tbody th{background:#f8fafc;color:#64748b;text-align:center;min-width:44px}
td.active{outline:2px solid #16a34a;outline-offset:-2px}
td input{width:100%;border:0;outline:0;font:inherit}
.sheet-panel{width:270px;background:#fff;border-left:1px solid #e2e8f0;padding:16px;margin-left:auto}
.panel-tabs{display:flex;gap:18px;border-bottom:1px solid #e2e8f0;padding-bottom:10px;font-size:14px}
.panel-tabs .active{color:#16a34a;font-weight:700;border-bottom:2px solid #16a34a;padding-bottom:8px}
.sheet-panel h4{font-size:12px;letter-spacing:.08em;margin:20px 0 8px}
.sheet-panel p{font-size:13px;color:#64748b;line-height:1.55}
.ai-btn{width:100%;border:0;background:linear-gradient(90deg,#16a34a,#06b6d4);color:#fff;font-weight:700;padding:11px;border-radius:8px;cursor:pointer}
.ai-result{margin-top:9px;background:#f0fdf4;border:1px solid #bbf7d0;border-radius:8px;padding:10px;font-size:13px;line-height:1.6;white-space:pre-wrap;color:#14532d}
</style>
