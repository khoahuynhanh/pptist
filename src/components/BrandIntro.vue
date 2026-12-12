<template>
  <div class="brand-intro" v-if="visible">
    <div class="card">
      <div class="logo">P</div>
      <h1>PPTist Tiếng Việt</h1>
      <p class="tagline">Tạo slide tiếng Việt bằng AI miễn phí, không cần key</p>
      <div class="features">
        <div><strong>AI tạo slide</strong><span>Nhập chủ đề, có dàn ý và slide ngay</span></div>
        <div><strong>Sửa thiết kế một chạm</strong><span>Phối màu, căn lề, làm đẹp tức thì</span></div>
        <div><strong>Lưu tự động</strong><span>Bài được giữ trong trình duyệt và Drive</span></div>
      </div>
      <button class="start" @click="close">Bắt đầu tạo slide</button>
      <p class="credit">Phát triển dựa trên PPTist của pipipi-pikachu · Giấy phép AGPL-3.0</p>
    </div>
  </div>
</template>

<script lang="ts" setup>
import { ref } from 'vue'

const KEY = 'pptist-vi-brand-intro-seen'
const visible = ref(!localStorage.getItem(KEY))
const close = () => {
  localStorage.setItem(KEY, '1')
  visible.value = false
}
</script>

<style lang="scss" scoped>
.brand-intro {
  position: fixed; inset: 0; z-index: 9999;
  display: flex; align-items: center; justify-content: center;
  background: linear-gradient(135deg, #052e16, #14532d 55%, #16a34a);
  padding: 20px;
}
.card {
  max-width: 560px; width: 100%; text-align: center; color: #fff;
  background: rgba(255,255,255,.08); border: 1px solid rgba(255,255,255,.25);
  border-radius: 24px; padding: 40px 32px; backdrop-filter: blur(8px);
}
.logo {
  width: 72px; height: 72px; margin: 0 auto 16px; border-radius: 20px;
  background: #facc15; color: #14532d; font-size: 42px; font-weight: 800;
  display: flex; align-items: center; justify-content: center;
}
h1 { font-size: 36px; margin: 0 0 8px; }
.tagline { font-size: 18px; opacity: .92; margin: 0 0 28px; }
.features { display: grid; gap: 12px; text-align: left; margin-bottom: 28px; }
.features div {
  background: rgba(255,255,255,.12); border-radius: 14px; padding: 14px 16px;
  display: flex; flex-direction: column; gap: 2px;
}
.features span { opacity: .85; font-size: 14px; }
.start {
  border: 0; cursor: pointer; background: #facc15; color: #14532d;
  font-size: 17px; font-weight: 700; padding: 14px 34px; border-radius: 999px;
}
.start:hover { background: #fde047; }
.credit { margin: 22px 0 0; font-size: 12px; opacity: .7; }
</style>
