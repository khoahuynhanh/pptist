<template>
  <!-- Cắt stroke để viền nằm hẳn trong hoặc hẳn ngoài mép shape.
    - inside: giữ lại phần stroke nằm trong shape (cắt phần tràn ra ngoài).
    - outside: giữ lại phần stroke nằm ngoài shape — clip-path là hình chữ
      nhật lớn TRỪ shape (clip-rule evenodd: vùng phủ 2 lần thì bỏ), nên
      phần stroke nằm trong shape bị cắt đi.
    - center: không dùng clip này.
    Hình học của shape được truyền qua slot (path/rect/ellipse...), cùng hệ
    tọa độ với element dùng stroke nên mép cắt khớp đúng mép shape. -->
  <clipPath
    :id="id"
    :clip-rule="position === 'outside' ? 'evenodd' : undefined"
  >
    <rect
      v-if="position === 'outside'"
      x="-10000"
      y="-10000"
      width="20000"
      height="20000"
    />
    <slot />
  </clipPath>
</template>

<script lang="ts" setup>
import type { OutlinePosition } from '@/types/slides'

defineProps<{
  id: string
  position: OutlinePosition
}>()
</script>
