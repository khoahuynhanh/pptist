<template>
  <div class="brand-intro">
    <div class="glow glow-a"></div><div class="glow glow-b"></div><div class="glow glow-c"></div>
    <nav class="topnav"><div class="brand"><span class="brand-mark">P</span>Office <em>Tiếng Việt</em></div><div class="nav-links"><span>Tính năng</span><span>Mẫu slide</span><span>AI miễn phí</span></div><button class="nav-cta" @click="choose('slide')">Dùng ngay</button></nav>
    <div class="hero">
      <div class="badge">AI MIỄN PHÍ · KHÔNG CẦN KEY</div>
      <h1>Slide và văn bản <span>đẹp như phim</span><br />chỉ bằng một câu lệnh</h1>
      <p class="tagline">Office Tiếng Việt gồm Slide, Văn bản, Bảng tính, PDF và Công cụ, có AI miễn phí không cần key — mở lên là làm, không cần cài đặt.</p>
      <div class="actions">
        <button class="start" @click="choose('slide')">🎞 Tạo slide</button>
        <button class="start word" @click="choose('word')">📄 Soạn văn bản</button>
        <button class="start sheet" @click="choose('sheet')">📊 Bảng tính</button>
        <button class="start pdf" @click="choose('pdf')">📕 PDF</button>
        <button class="start tools" @click="choose('tools')">🧰 Công cụ</button>
        <div class="proof"><strong>3 tính năng AI</strong><span>tạo slide · sửa thiết kế · viết lại nội dung</span></div>
      </div>
      <div class="templates">
        <button @click="chooseTemplate('report')">📊 Mẫu báo cáo</button>
        <button @click="chooseTemplate('sales')">🛍 Mẫu bán hàng</button>
        <button @click="chooseTemplate('education')">🎓 Mẫu giáo dục</button>
        <button @click="chooseTemplate('startup')">🚀 Mẫu khởi nghiệp</button>
      </div>
      <div class="features">
        <div><b>✦</b><strong>AI tạo slide</strong><span>Nhập chủ đề, có dàn ý và slide ngay</span></div>
        <div><b>◆</b><strong>Sửa thiết kế một chạm</strong><span>5 tông màu đẹp, bấm là đổi</span></div>
        <div><b>●</b><strong>Lưu tự động</strong><span>Giữ bài trong trình duyệt và Drive</span></div>
      </div>
      <p class="credit">Phát triển dựa trên PPTist và SuperDoc · Giấy phép AGPL-3.0</p>
    </div>
    <div class="mock" aria-hidden="true">
      <div class="mock-bar"><i></i><i></i><i></i><span>PPTist Tiếng Việt</span></div>
      <div class="mock-slide">
        <div class="mock-kicker">BÁO CÁO KINH DOANH</div>
        <div class="mock-title">Doanh thu<br />tăng <em>128%</em></div>
        <div class="mock-chart"><i style="height:32%"></i><i style="height:48%"></i><i style="height:66%"></i><i style="height:92%"></i></div>
        <div class="mock-pill">AI đã sửa thiết kế ✓</div>
      </div>
      <div class="mock-card card-a">✦ AI đang tạo slide…</div>
      <div class="mock-card card-b">Tông màu: Xanh lá tươi</div>
    </div>
  </div>
</template>

<script lang="ts" setup>
const emit = defineEmits<{ (e: 'choose', app: 'slide' | 'word' | 'sheet' | 'pdf' | 'tools'): void }>()
const choose = (app: 'slide' | 'word' | 'sheet' | 'pdf' | 'tools') => emit('choose', app)
const chooseTemplate = (key: string) => { localStorage.setItem('office-template', key); emit('choose', 'slide') }
</script>

<style lang="scss" scoped>
.brand-intro{position:fixed;inset:0;z-index:9999;overflow:auto;display:grid;grid-template-columns:1.05fr .95fr;align-items:center;gap:48px;padding:56px 7vw;color:#fff;background:radial-gradient(1100px 650px at 85% 8%,rgba(212,175,55,.28) 0,transparent 58%),radial-gradient(850px 520px at 0 100%,rgba(20,184,166,.22) 0,transparent 55%),linear-gradient(135deg,#030712,#0b1220 52%,#111827)}
.glow{position:absolute;border-radius:50%;filter:blur(70px);opacity:.55;pointer-events:none}
.glow-a{width:420px;height:420px;background:#22c55e;top:-120px;right:8%}
.glow-b{width:300px;height:300px;background:#facc15;bottom:-100px;left:30%;opacity:.35}
.glow-c{width:220px;height:220px;background:#06b6d4;top:45%;left:-80px;opacity:.3}
.topnav{position:absolute;top:0;left:0;right:0;z-index:5;display:flex;align-items:center;justify-content:space-between;padding:22px 7vw}
.brand{display:flex;align-items:center;gap:11px;font-size:20px;font-weight:800}.brand em{font-style:normal;color:#d4af37}
.brand-mark{width:38px;height:38px;border-radius:11px;background:linear-gradient(135deg,#f6d365,#d4af37);color:#111827;display:flex;align-items:center;justify-content:center;font-weight:900}
.nav-links{display:flex;gap:34px;opacity:.82;font-weight:600}.nav-links span{cursor:pointer}.nav-links span:hover{opacity:1;color:#fde047}
.nav-cta{border:1px solid rgba(255,255,255,.35);background:rgba(255,255,255,.08);color:#fff;font-weight:700;padding:11px 24px;border-radius:999px;cursor:pointer;backdrop-filter:blur(6px)}
.nav-cta:hover{background:#facc15;color:#431407;border-color:#facc15}
.hero{position:relative;z-index:2;animation:rise .7s ease both}
.mock{animation:floaty 5s ease-in-out infinite}
@keyframes rise{from{opacity:0;transform:translateY(26px)}to{opacity:1;transform:none}}
@keyframes floaty{0%,100%{transform:perspective(1200px) rotateY(-7deg) rotateX(2deg) translateY(0)}50%{transform:perspective(1200px) rotateY(-7deg) rotateX(2deg) translateY(-14px)}}
@media(max-width:900px){.nav-links{display:none}}
.badge{display:inline-block;padding:8px 16px;border:1px solid rgba(250,204,21,.6);border-radius:999px;color:#fde047;font-weight:800;letter-spacing:.14em;font-size:12px;background:rgba(250,204,21,.1)}
h1{font-size:clamp(42px,5.2vw,76px);line-height:1.04;margin:24px 0 18px;letter-spacing:-.02em}
h1 span{background:linear-gradient(90deg,#a3e635,#facc15,#fb923c);-webkit-background-clip:text;background-clip:text;color:transparent}
.tagline{font-size:19px;line-height:1.6;opacity:.88;max-width:560px;margin:0 0 32px}
.actions{display:flex;align-items:center;gap:24px;flex-wrap:wrap;margin-bottom:40px}
.start{border:0;cursor:pointer;background:linear-gradient(90deg,#facc15,#fb923c);color:#431407;font-size:18px;font-weight:800;padding:17px 36px;border-radius:999px;box-shadow:0 16px 40px rgba(249,115,22,.4);transition:transform .15s}
.start:hover{transform:translateY(-2px) scale(1.02)}.start.word{background:linear-gradient(90deg,#60a5fa,#2563eb);color:#fff;box-shadow:0 16px 40px rgba(37,99,235,.4)}.start.sheet{background:linear-gradient(90deg,#4ade80,#16a34a);color:#fff;box-shadow:0 16px 40px rgba(22,163,74,.4)}.start.pdf{background:linear-gradient(90deg,#f87171,#dc2626);color:#fff;box-shadow:0 16px 40px rgba(220,38,38,.4)}.start.tools{background:linear-gradient(90deg,#a78bfa,#7c3aed);color:#fff;box-shadow:0 16px 40px rgba(124,58,237,.4)}
.proof{display:flex;flex-direction:column}.proof span{opacity:.75;font-size:13px}
.templates{display:flex;gap:9px;flex-wrap:wrap;margin-bottom:16px}.templates button{border:1px solid rgba(255,255,255,.25);background:rgba(255,255,255,.09);color:#fff;padding:9px 14px;border-radius:999px;cursor:pointer;font-weight:600}.templates button:hover{background:rgba(255,255,255,.2)}
.features{display:grid;grid-template-columns:repeat(3,1fr);gap:14px}
.features div{background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.14);border-radius:18px;padding:18px;display:flex;flex-direction:column;gap:5px;backdrop-filter:blur(6px)}
.features b{color:#facc15;font-size:20px}.features span{opacity:.78;font-size:13px;line-height:1.45}
.credit{margin:26px 0 0;font-size:12px;opacity:.55}
.mock{position:relative;z-index:2;transform:perspective(1200px) rotateY(-7deg) rotateX(2deg)}
.mock-bar{display:flex;align-items:center;gap:7px;background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.16);border-bottom:0;border-radius:20px 20px 0 0;padding:13px 18px;font-size:13px;font-weight:700}
.mock-bar i{width:11px;height:11px;border-radius:50%;background:#f87171}.mock-bar i:nth-child(2){background:#facc15}.mock-bar i:nth-child(3){background:#4ade80}
.mock-bar span{margin-left:10px;opacity:.85}
.mock-slide{position:relative;background:linear-gradient(140deg,#f0fdf4,#dcfce7 55%,#fef9c3);color:#14532d;border-radius:0 0 20px 20px;padding:44px;min-height:430px;box-shadow:0 40px 90px rgba(0,0,0,.5);overflow:hidden}
.mock-kicker{font-weight:800;letter-spacing:.22em;font-size:12px;color:#16a34a}
.mock-title{font-size:58px;font-weight:900;line-height:1.05;margin:16px 0 30px;letter-spacing:-.02em}
.mock-title em{font-style:normal;color:#ea580c}
.mock-chart{display:flex;align-items:flex-end;gap:14px;height:130px}
.mock-chart i{flex:1;border-radius:12px 12px 4px 4px;background:linear-gradient(180deg,#4ade80,#16a34a)}
.mock-chart i:last-child{background:linear-gradient(180deg,#facc15,#f97316)}
.mock-pill{position:absolute;right:28px;top:34px;background:#14532d;color:#fff;padding:9px 16px;border-radius:999px;font-size:13px;font-weight:700}
.mock-card{position:absolute;background:#fff;color:#14532d;font-weight:700;font-size:14px;padding:13px 18px;border-radius:14px;box-shadow:0 18px 44px rgba(0,0,0,.35)}
.card-a{left:-34px;bottom:74px}.card-b{right:-18px;bottom:-20px}
@media(max-width:900px){
  .brand-intro{grid-template-columns:1fr;padding:104px 22px 44px;align-items:start}
  .mock{display:none}.features{grid-template-columns:1fr}
  .topnav{padding:16px 20px;background:rgba(3,7,18,.72);backdrop-filter:blur(14px);border-bottom:1px solid rgba(255,255,255,.08)}
  .brand{font-size:17px}.brand-mark{width:34px;height:34px}
  .nav-cta{padding:9px 16px}
  .badge{margin-top:8px}
  .hero h1{font-size:42px;line-height:1.12}
  .actions{display:grid;grid-template-columns:1fr 1fr;gap:12px}
  .start{justify-content:center;padding:15px 10px;font-size:15px}
  .proof{grid-column:1/-1}
}
</style>
