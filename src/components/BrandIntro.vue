<template>
  <div class="home">
    <iframe
      class="home-frame"
      :src="homeSrc"
      title="Office Tiếng Việt"
    />
    <button class="bantin-entry" @click="emit('choose', 'bantin')">Bản tin AI</button>
</div>
</template>

<script lang="ts" setup>
import { onBeforeUnmount, onMounted } from 'vue'

type AppKey = 'slide' | 'word' | 'sheet' | 'pdf' | 'tools' | 'bantin'
const emit = defineEmits<{ (e: 'choose', app: AppKey): void }>()
const homeSrc = `${import.meta.env.BASE_URL}home-stitch.html?v=20261213-stitch-home`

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
.home-frame {
  display: block;
  width: 100%;
  height: 100%;
  border: 0;
  background: #091540;
}
.bantin-entry{position:fixed;right:20px;bottom:20px;z-index:10000;background:#005baa;color:#fff;border:0;padding:14px 20px;border-radius:999px;font-weight:700;cursor:pointer;box-shadow:0 8px 24px rgba(0,0,0,.25)}
</style>
