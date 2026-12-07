<template>
  <div class="base-element-video"
    :style="{
      top: elementInfo.top + 'px',
      left: elementInfo.left + 'px',
      width: elementInfo.width + 'px',
      height: elementInfo.height + 'px',
    }"
  >
    <div
      class="rotate-wrapper"
      :style="{ transform: `rotate(${elementInfo.rotate}deg)` }"
    >
      <div class="element-content" :style="{ backgroundImage: elementInfo.poster ? `url(${elementInfo.poster})` : '' }">
        <video
          v-if="elementInfo.src"
          class="video"
          muted
          playsinline
          preload="metadata"
          :src="elementInfo.src"
          :poster="elementInfo.poster"
        ></video>
        <i-icon-park-outline:play-one class="icon" />
      </div>
    </div>
  </div>
</template>

<script lang="ts" setup>
import type { PPTVideoElement } from '@/types/slides'

defineProps<{
  elementInfo: PPTVideoElement
}>()
</script>

<style lang="scss" scoped>
.base-element-video {
  position: absolute;
}
.rotate-wrapper {
  width: 100%;
  height: 100%;
}
.element-content {
  width: 100%;
  height: 100%;
  position: relative;
  background-color: #000;
  background-position: center;
  background-size: contain;
  background-repeat: no-repeat;
  display: flex;
  justify-content: center;
  align-items: center;
}
.video {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: contain;
  background-color: #000;
  pointer-events: none;
}
.icon {
  position: relative;
  z-index: 1;
  font-size: 140px;
  color: #aaa;
}
</style>
