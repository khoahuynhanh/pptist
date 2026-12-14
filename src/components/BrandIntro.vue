<template>
  <div class="home">
    <iframe
      class="home-frame"
      :src="homeSrc"
      title="Office Tiếng Việt"
    />
    <button class="bantin-btn" @click="emit('choose', 'bantin')">✦ Bản tin AI</button>
  </div>
</template>

<script lang="ts" setup>
import { onBeforeUnmount, onMounted } from 'vue'

type AppKey = 'slide' | 'word' | 'sheet' | 'pdf' | 'tools' | 'bantin'
const emit = defineEmits<{ (e: 'choose', app: AppKey): void }>()
const homeSrc = `${import.meta.env.BASE_URL}home-stitch.html?v=20261214-bantin`

const onMessage = (event: MessageEvent) => {
  const data = event.data as { type?: string; app?: AppKey } | null
  if (!data || data.type !== 'office-choose') return
  if (data.app && ['slide', 'word', 'sheet', 'pdf', 'tools', 'bantin'].includes(data.app)) {
    emit('choose', data.app)
  }
}

onMounted(() => window.addEventListener('message', onMessage))
onBeforeUnmount(() => window.removeEventListener('message', onMessage))
</script>

<style scoped>
.home {
  position: fixed;
  inset: 0;
  z-index: 9999;
  background: #091540;
}
.bantin-btn{position:fixed;right:18px;bottom:18px;z-index:10002;border:0;background:#38bdf8;color:#091540;font-weight:800;padding:13px 20px;border-radius:999px;cursor:pointer}
.home-frame {
  display: block;
  width: 100%;
  height: 100%;
  border: 0;
  background: #091540;
}
</style>
