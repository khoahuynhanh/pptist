<template>
<div class="landing">
<section class="hero-wrap">
<nav class="topnav"><button class="brand" @click="$emit('home')"><span>P</span>Office Tiếng Việt</button><div class="links"><a href="#pdf-tools">Bộ công cụ</a><a href="#pdf-tools">Kho mẫu</a><a href="#pdf-tools">AI miễn phí</a></div><button class="open" @click="$emit('open')">Mở ứng dụng</button></nav>
<div class="hero">
<div><div class="badge">🎞 POWERPOINT TRỰC TUYẾN · PPTIST</div><h1>Thiết kế bài thuyết trình PowerPoint <span>chuẩn 16:9</span></h1><p>Khởi tạo bản trình bày trống, dùng AI tạo dàn ý từ câu lệnh hoặc mở trực tiếp tệp .pptx có sẵn — đầy đủ hiệu ứng chuyển slide và ghi chú thuyết trình.</p></div>
<div class="drop"><b>Mở file có sẵn</b><div class="box"><div class="up">⬆</div><h3>Mở file PPTX</h3><p>{{msg||'Chọn file .pptx trên máy để mở và sửa'}}</p><label class="open-file">📂 Mở file PPTX<input type="file" accept=".pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation" hidden @change="openPptx" /></label><button @click="$emit('open')">Bản trình bày trống</button></div><small>✓ Xử lý cục bộ trên trình duyệt · Không lưu trữ máy chủ</small></div>
</div>
</section>
<section class="tools" id="pdf-tools">
<small class="eye">CHỦ ĐỀ & MẪU POWERPOINT</small><h2>Chọn mẫu thiết kế để bắt đầu</h2>
<div class="grid">
<button v-for="t in tools" :key="t[0]" @click="$emit('open')"><span>{{t[1]}}</span><h3>{{t[0]}}</h3><p>{{t[2]}}</p></button>
</div>
</section>
<footer><span>Huỳnh Anh Khoa</span><span>Office Tiếng Việt</span></footer>
</div>
</template>
<script lang="ts" setup>
import { ref } from 'vue'
import { openPptxFile } from '@/utils/importPptxDeck'
const emit=defineEmits<{ (e:'home'):void; (e:'open'):void }>()
const msg=ref('')
async function openPptx(ev:Event){const f=(ev.target as HTMLInputElement).files?.[0];if(!f)return;msg.value='Đang mở '+f.name+'…';try{await openPptxFile(f);emit('open')}catch(e){msg.value='Không mở được file này, hãy chọn file .pptx hợp lệ.'}}
const tools=[['Bản trình bày trống','＋','Màn rộng 16:9 · Tự do'],['Báo cáo kinh doanh','📊','12 slide · Biểu đồ số liệu'],['Bài giảng giáo dục','🎓','16 slide · Bố cục 3 cột'],['Pitch Deck khởi nghiệp','🚀','10 slide · So sánh giải pháp'],['AI tạo slide','✦','Nhập câu lệnh, AI tạo dàn ý và slide'],['Sửa thiết kế một chạm','◆','5 tông màu, bấm là đổi toàn bài'],['Hiệu ứng chuyển slide','▶','Chuyển tiếp và hoạt hình mượt'],['Xuất PPTX / PDF','⬇','Xuất file chuẩn, không watermark']]
</script>
<style lang="scss" scoped>
.landing{position:fixed;inset:0;z-index:9500;overflow:auto;background:#faf8ff;color:#1a1b23;font-family:'Segoe UI',Arial,sans-serif}
.hero-wrap{background:#091540;color:#fff;padding:0 32px 64px;background-image:linear-gradient(rgba(56,189,248,.08) 1px,transparent 1px),linear-gradient(90deg,rgba(56,189,248,.08) 1px,transparent 1px);background-size:48px 48px}
.topnav{max-width:1152px;margin:0 auto;display:flex;align-items:center;justify-content:space-between;padding:20px 0}
.brand{display:flex;align-items:center;gap:10px;font-weight:800;background:none;border:0;color:#fff;cursor:pointer;font-size:16px}.brand span{width:36px;height:36px;border-radius:10px;background:#0037b0;display:flex;align-items:center;justify-content:center}
.links{display:flex;gap:30px}.links a{color:#b8c7f0;text-decoration:none}
.open{border:0;background:#38bdf8;color:#091540;font-weight:800;padding:11px 22px;border-radius:999px;cursor:pointer}
.hero{max-width:1152px;margin:40px auto 0;display:grid;grid-template-columns:1fr 1fr;gap:48px;align-items:center}
.badge{display:inline-block;border:1px solid #253d8f;background:#11225e;color:#38bdf8;padding:8px 14px;border-radius:999px;font-size:12px;font-weight:800}
.hero h1{font-size:52px;line-height:1.12;font-weight:700;margin:22px 0 16px}.hero h1 span{color:#38bdf8}
.hero p{color:#b8c7f0;line-height:1.6;font-size:17px}
.drop{background:#11225e;border:1px solid #253d8f;border-radius:22px;padding:20px;cursor:pointer}
.box{border:2px dashed #253d8f;background:#091540;border-radius:16px;padding:36px;text-align:center;margin:16px 0}
.up{width:56px;height:56px;margin:0 auto;border-radius:50%;background:#11225e;color:#38bdf8;display:flex;align-items:center;justify-content:center;font-size:24px}
.open-file{display:inline-block;background:#38bdf8;color:#091540;font-weight:800;padding:13px 24px;border-radius:999px;cursor:pointer;margin-right:8px}.box button{border:0;background:#38bdf8;color:#091540;font-weight:800;padding:13px 24px;border-radius:999px;cursor:pointer}
.tools{max-width:1152px;margin:0 auto;padding:60px 32px}.eye{color:#0037b0;font-weight:800;font-size:12px;letter-spacing:.1em}
.tools h2{font-size:32px;margin:8px 0 26px}
.grid{display:grid;grid-template-columns:repeat(4,1fr);gap:16px}
.grid button{text-align:left;border:1px solid #c4c5d7;background:#fff;border-radius:24px;padding:24px;min-height:180px;cursor:pointer;color:#1a1b23}
.grid button:hover{border-color:#0037b0}.grid span{display:inline-flex;width:40px;height:40px;align-items:center;justify-content:center;background:#dce1ff;color:#0037b0;border-radius:12px;font-size:20px}.grid h3{margin:14px 0 8px}.grid p{color:#434655;line-height:1.55}
footer{background:#091540;color:#b8c7f0;display:flex;justify-content:space-between;padding:18px 32px;font-size:12px}
@media(max-width:900px){.hero-wrap{padding:0 20px 44px}.links{display:none}.hero{grid-template-columns:1fr}.hero h1{font-size:38px}.grid{grid-template-columns:1fr}.tools{padding:44px 20px}footer{flex-direction:column;gap:6px}}
</style>
