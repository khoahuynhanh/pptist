<template>
  <BrandIntro v-if="appMode === 'home'" @choose="appMode = $event" />
  <SlideLanding v-else-if="appMode === 'slide'" @home="appMode = 'home'" @open="appMode = 'slideapp'" />
  <SlideEditorNew v-else-if="appMode === 'slideapp'" @home="appMode = 'slide'" />
  <WordLanding v-else-if="appMode === 'word'" @home="appMode = 'home'" @open="appMode = 'wordapp'" />
  <WordEditorNew v-else-if="appMode === 'wordapp'" @home="appMode = 'word'" />
  <SheetLanding v-else-if="appMode === 'sheet'" @home="appMode = 'home'" @open="appMode = 'sheetapp'" />
  <SheetEditor v-else-if="appMode === 'sheetapp'" @home="appMode = 'sheet'" />
  <PdfLanding v-else-if="appMode === 'pdf'" @home="appMode = 'home'" @open="appMode = 'pdfapp' | 'bantin'" />
  <PdfEditor v-else-if="appMode === 'pdfapp'" @home="appMode = 'pdf'" />
  <ToolsEditor v-else-if="appMode === 'tools'" @home="appMode = 'home'" />
  <BanTinAI v-else-if="appMode === 'bantin'" @home="appMode = 'home'" />
  <button v-if="appMode !== 'bantin'" class="bantin-fab" @click="appMode = 'bantin'">✦ Bản tin AI</button>
</template>

<script lang="ts" setup>
import { ref } from 'vue'
import BrandIntro from '@/components/BrandIntro.vue'
import SlideLanding from '@/components/SlideLanding.vue'
import SlideEditorNew from '@/components/SlideEditorNew.vue'
import WordLanding from '@/components/WordLanding.vue'
import WordEditorNew from '@/components/WordEditorNew.vue'
import SheetLanding from '@/components/SheetLanding.vue'
import SheetEditor from '@/components/SheetEditor.vue'
import PdfLanding from '@/components/PdfLanding.vue'
import PdfEditor from '@/components/PdfEditor.vue'
import ToolsEditor from '@/components/ToolsEditor.vue'
import BanTinAI from '@/components/BanTinAI.vue'

type AppMode = 'home' | 'slide' | 'word' | 'sheet' | 'pdf' | 'tools' | 'slideapp' | 'wordapp' | 'sheetapp' | 'pdfapp'
const appMode = ref<AppMode>('home')
window.addEventListener('office-go-home', () => { appMode.value = 'home' })
</script>

<style>
* { box-sizing: border-box; }
html, body, #app { margin: 0; min-height: 100%; font-family: 'Segoe UI', Arial, sans-serif; }
.bantin-fab{position:fixed;right:18px;bottom:18px;z-index:10001;border:0;background:#38bdf8;color:#091540;font-weight:800;padding:13px 20px;border-radius:999px;cursor:pointer;box-shadow:0 8px 24px #0004}
</style>
