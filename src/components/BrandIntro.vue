<template>
<div class="home">
<section class="hero-wrap">
<nav class="topnav"><div class="brand"><span>P</span>Office Tiếng Việt</div><div class="links"><a href="#bo-cong-cu">Bộ công cụ</a><a href="#kho-mau">Tiện ích</a><a href="#ai-mien-phi">AI miễn phí</a></div><button class="open" @click="choose('slide')">Mở ứng dụng</button></nav>
<div class="hero">
<div>
<div class="badge">⚡ BỘ OFFICE TRỰC TUYẾN · AI MIỄN PHÍ</div>
<h1>Bộ Office Tiếng Việt<br/>tất cả trong một<br/><span>ngay trên trình duyệt</span></h1>
<p>Tạo bài thuyết trình Slide, soạn thảo văn bản Word, xử lý bảng tính Excel và chỉnh sửa PDF chuyên nghiệp. Mở lên là dùng ngay, không cần cài đặt hay API key.</p>
<div class="prompt"><input v-model="prompt" placeholder="Báo cáo tăng trưởng doanh thu quý IV" @keydown.enter="create"/><button @click="create">✦ Tạo Slide (PPTist) ngay</button></div>
<div class="quick"><span>Thử nhanh:</span><button @click="tpl('report')">Báo cáo quý IV</button><button @click="tpl('sales')">Kế hoạch bán hàng</button><button @click="tpl('education')">Bài giảng</button><button @click="tpl('startup')">Pitch Deck</button></div>
</div>
<div class="preview">
<div class="phead"><span>● Không gian làm việc hợp nhất</span><b>✓ Miễn phí · Không cần key</b></div>
<div class="slide"><small>BÁO CÁO KINH DOANH</small><h2>Doanh thu tăng +128%</h2><p>Tổng hợp kết quả quý IV và mục tiêu mở rộng.</p><div class="chart"><i style="height:30%"></i><i style="height:48%"></i><i style="height:78%"></i><i style="height:96%"></i></div><div class="q"><span>Q1</span><span>Q2</span><span>Q3</span><span>Q4</span></div></div>
<div class="tones"><span>5 tông màu đẹp · {{ toneName }}</span><button v-for="t in tones" :key="t.name" :class="{act:toneName===t.name}" @click="toneName=t.name">{{ t.name }}</button></div>
</div>
</div>
</section>
<section class="apps" id="bo-cong-cu">
<div class="head"><div><small>✦ 4 ỨNG DỤNG CỐT LÕI</small><h2>Chọn công cụ bạn cần, mở lên là làm ngay</h2></div><p>Đủ bộ công cụ văn phòng Tiếng Việt, không cần cài phần mềm hay đăng ký tài khoản phức tạp.</p></div>
<div class="bento">
<button class="card main" @click="choose('slide')"><span class="icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M12 16v3M8 21l4-2 4 2M7 12l3-3 2 2 4-4"/></svg></span><b>CHỦ LỰC · AI</b><h3>Tạo Slide (PPTist)</h3><p>Trình soạn thảo PPTist Tiếng Việt chuẩn 16:9. Nhập câu lệnh để AI tạo dàn ý, đổi bố cục và đồng bộ màu sắc toàn bài.</p><strong>Bắt đầu tạo slide →</strong></button>
<div class="grid">
<button class="card" @click="choose('word')"><span class="icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 2h8l4 4v16H6z"/><path d="M14 2v4h4M9 12h6M9 16h6"/></svg></span><h3>Soạn Văn Bản (Word)</h3><p>Soạn thảo tài liệu SuperDoc mượt mà, viết lại câu văn bằng AI.</p></button>
<button class="card" @click="choose('sheet')"><span class="icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M3 15h18M9 4v16M15 4v16"/></svg></span><h3>Bảng Tính (Excel)</h3><p>Xử lý số liệu, hàm tính toán và biểu đồ trực quan ngay trên web.</p></button>
<button class="card" @click="choose('pdf')"><span class="icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 2h8l4 4v16H6z"/><path d="M14 2v4h4"/><path d="M9 17v-6h2a2 2 0 0 1 0 4H9"/></svg></span><h3>Xử Lý PDF</h3><p>Gộp, tách trang, nén dung lượng và ký tài liệu nhanh chóng.</p></button>
<button class="card" @click="choose('tools')"><span class="icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M19.1 4.9L17 7M7 17l-2.1 2.1"/></svg></span><h3>Công cụ</h3><p>Bộ tiện ích chuyển đổi định dạng và tối ưu tệp văn phòng.</p></button>
</div></div>
</section>
<section class="lower" id="kho-mau">
<div><small class="eye">KHO MẪU SLIDE</small><h2>Mẫu bố cục sẵn, bấm là dùng</h2><div class="tpls">
<button @click="tpl('report')"><i class="t1"></i><span>Mẫu báo cáo ↗</span></button>
<button @click="tpl('sales')"><i class="t2"></i><span>Mẫu bán hàng ↗</span></button>
<button @click="tpl('education')"><i class="t3"></i><span>Mẫu giáo dục ↗</span></button>
<button @click="tpl('startup')"><i class="t4"></i><span>Mẫu khởi nghiệp ↗</span></button>
</div></div>
<div id="ai-mien-phi"><small class="eye">TÍNH NĂNG CỐT LÕI</small><h2>3 tính năng AI miễn phí</h2><div class="feats">
<div><span>✦</span><div><h3>AI tạo slide từ câu lệnh</h3><p>Nhập chủ đề bất kỳ, AI tự động lập dàn ý và dàn trang 16:9.</p></div><b>KHÔNG CẦN KEY</b></div>
<div><span>◆</span><div><h3>Sửa thiết kế một chạm</h3><p>5 tông màu đẹp mắt, bấm là đổi đồng bộ toàn bài.</p></div><b>5 TÔNG MÀU</b></div>
<div><span>●</span><div><h3>Lưu tự động mọi lúc</h3><p>Giữ bài trình bày trong trình duyệt và đồng bộ Google Drive.</p></div><b>DRIVE &amp; WEB</b></div>
</div></div>
</section>
<footer><span>Huỳnh Anh Khoa</span><span>Office Tiếng Việt</span></footer>
</div>
</template>
<script lang="ts" setup>
import { ref } from 'vue'
const emit = defineEmits<{ (e:'choose', app:'slide'|'word'|'sheet'|'pdf'|'tools'): void }>()
const prompt = ref('')
const toneName = ref('Cobalt')
const tones = [{name:'Cobalt'},{name:'Da trời'},{name:'Dương nhạt'},{name:'Indigo'},{name:'Băng'}]
const choose = (a:'slide'|'word'|'sheet'|'pdf'|'tools') => emit('choose', a)
const tpl = (k:string) => { localStorage.setItem('office-template', k); emit('choose','slide') }
const create = () => { if(prompt.value.trim()) localStorage.setItem('office-ai-prompt', prompt.value.trim()); emit('choose','slide') }
</script>
<style lang="scss" scoped>
.home{position:fixed;inset:0;z-index:9999;overflow:auto;background:#faf8ff;color:#1a1b23;font-family:'Segoe UI',Arial,sans-serif}
.hero-wrap{background:#091540;color:#fff;padding:0 32px 64px;background-image:linear-gradient(rgba(56,189,248,.08) 1px,transparent 1px),linear-gradient(90deg,rgba(56,189,248,.08) 1px,transparent 1px);background-size:48px 48px}
.topnav{max-width:1152px;margin:0 auto;display:flex;align-items:center;justify-content:space-between;padding:20px 0}
.brand{display:flex;align-items:center;gap:10px;font-weight:800}.brand span{width:36px;height:36px;border-radius:10px;background:#0037b0;display:flex;align-items:center;justify-content:center}
.links{display:flex;gap:30px;font-size:14px}.links a{color:#cbd5e1;text-decoration:none;cursor:pointer}.links a:hover{color:#38bdf8}
.open{border:0;background:#38bdf8;color:#091540;font-weight:800;padding:11px 22px;border-radius:999px;cursor:pointer}
.hero{max-width:1152px;margin:40px auto 0;display:grid;grid-template-columns:1fr 1fr;gap:48px;align-items:center}
.badge{display:inline-block;border:1px solid #253d8f;color:#38bdf8;padding:8px 14px;border-radius:999px;font-size:12px;font-weight:800;letter-spacing:.1em}
.hero h1{font-size:54px;line-height:1.12;font-weight:700;letter-spacing:-.01em;margin:22px 0 16px}.hero h1 span{color:#38bdf8}
.hero p{color:#cbd5e1;line-height:1.6;font-size:17px}
.prompt{display:flex;background:#11225e;border:1px solid #253d8f;border-radius:999px;padding:6px;margin-top:26px}
.prompt input{flex:1;min-width:0;background:transparent;border:0;outline:0;color:#fff;padding:0 16px}
.prompt button{border:0;background:#38bdf8;color:#091540;font-weight:800;padding:13px 20px;border-radius:999px;cursor:pointer;white-space:nowrap}
.quick{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:14px;color:#cbd5e1;font-size:13px}
.quick button{border:1px solid #253d8f;background:transparent;color:#e2e8f0;padding:7px 12px;border-radius:999px;cursor:pointer}
.heroimg{width:100%;border-radius:14px;display:block}.preview{background:#11225e;border:1px solid #253d8f;border-radius:22px;padding:18px}
.phead{display:flex;justify-content:space-between;color:#cbd5e1;font-size:13px;margin-bottom:14px}.phead b{color:#38bdf8;border:1px solid #253d8f;padding:6px 10px;border-radius:999px}
.slide{background:#fff;color:#1a1b23;border-radius:14px;padding:26px}.slide small{color:#0037b0;font-weight:800;letter-spacing:.1em}
.slide h2{font-size:34px;margin:10px 0 6px}.slide p{color:#434655;margin:0}
.chart{display:flex;align-items:flex-end;gap:16px;height:140px;margin-top:20px}.chart i{flex:1;background:#e8e7f3;border-radius:5px 5px 0 0}.chart i:nth-child(2){background:#dce5ff}.chart i:nth-child(3){background:#1d4ed8}.chart i:nth-child(4){background:#0037b0}
.q{display:flex;gap:16px;color:#64748b;font-size:12px}.q span{flex:1;text-align:center}
.tones{display:flex;gap:6px;flex-wrap:nowrap;align-items:center;margin-top:16px;color:#cbd5e1;font-size:13px}
.tones button{border:1px solid #253d8f;background:transparent;color:#e2e8f0;padding:6px 10px;font-size:12px;white-space:nowrap;border-radius:999px;cursor:pointer}.tones button.act{background:#38bdf8;color:#091540;font-weight:800}
.apps,.lower{max-width:1152px;margin:0 auto;padding:60px 32px}
.head{display:flex;justify-content:space-between;gap:40px;align-items:end;margin-bottom:28px}
.head small,.eye{color:#0037b0;font-weight:800;letter-spacing:.1em;font-size:12px}
.head h2,.lower h2{font-size:32px;font-weight:500;margin:8px 0 0}
.head p{color:#434655;max-width:380px;text-align:right;line-height:1.6}
.bento{display:grid;grid-template-columns:1fr 2fr;gap:16px}.grid{display:grid;grid-template-columns:1fr 1fr;gap:16px}
.card{text-align:left;border:1px solid #c4c5d7;background:#fff;border-radius:16px;padding:24px;cursor:pointer;color:#1a1b23}
.card.main{background:#0037b0;color:#fff;display:flex;flex-direction:column}.card.main b{color:#38bdf8;font-size:11px;letter-spacing:.1em;margin-top:16px}
.icon svg{width:24px;height:24px}.icon{display:inline-flex;width:42px;height:42px;align-items:center;justify-content:center;background:#e6f3ff;color:#0037b0;border-radius:11px;font-size:20px}
.card.main .icon{background:rgba(255,255,255,.16);color:#fff}
.card h3{font-size:20px;margin:14px 0 8px}.card p{color:#434655;line-height:1.6}.card.main p{color:#dbeafe}.card strong{margin-top:auto;padding-top:24px}
.lower{display:grid;grid-template-columns:1fr 1fr;gap:52px;padding-top:0}
.tpls{display:grid;grid-template-columns:1fr 1fr;gap:14px;margin-top:22px}
.tpls button{text-align:left;border:1px solid #c4c5d7;background:#fff;border-radius:16px;padding:14px;cursor:pointer;font-weight:700;color:#1a1b23}
.tpls i{display:block;height:88px;border-radius:10px;margin-bottom:10px;background:linear-gradient(135deg,#091540 55%,#38bdf8)}
.tpls .t2{background:linear-gradient(135deg,#0037b0 45%,#dce5ff)}.tpls .t3{background:linear-gradient(135deg,#38bdf8 35%,#e6f3ff)}.tpls .t4{background:linear-gradient(135deg,#1d4ed8 60%,#091540)}
.feats{display:flex;flex-direction:column;gap:14px;margin-top:22px}
.feats>div{display:flex;gap:14px;align-items:flex-start;border:1px solid #c4c5d7;background:#fff;border-radius:16px;padding:18px}
.feats span{width:40px;height:40px;flex:0 0 40px;display:flex;align-items:center;justify-content:center;background:#e6f3ff;color:#0037b0;border-radius:11px;font-weight:900}
.feats h3{margin:0 0 4px;font-size:16px}.feats p{margin:0;color:#434655;line-height:1.5}.feats b{margin-left:auto;color:#0037b0;font-size:11px;white-space:nowrap}
footer{background:#091540;color:#cbd5e1;display:flex;justify-content:space-between;padding:18px 32px;font-size:12px}
@media(max-width:900px){.hero-wrap{padding:0 20px 44px}.links{display:none}.hero{grid-template-columns:1fr}.hero h1{font-size:40px}.prompt{flex-direction:column;border-radius:20px;gap:8px;padding:10px}.prompt input{padding:12px}.apps,.lower{padding:44px 20px}.head{display:block}.head p{text-align:left}.bento,.lower,.grid,.tpls{grid-template-columns:1fr}footer{flex-direction:column;gap:6px}}
</style>
