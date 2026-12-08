<template>
  <Modal :visible="visible" :width="440" @update:visible="cancel">
    <div class="confirm-title">{{ title }}</div>
    <div class="confirm-message">{{ message }}</div>
    <div class="confirm-btns">
      <Button @click="cancel">{{ cancelText }}</Button>
      <Button type="primary" @click="confirm">{{ confirmText }}</Button>
    </div>
  </Modal>
</template>

<script lang="ts" setup>
import { ref } from 'vue'
import Modal from '@/components/Modal.vue'
import Button from '@/components/Button.vue'

const props = withDefaults(defineProps<{
  title?: string
  message: string
  confirmText?: string
  cancelText?: string
}>(), {
  title: 'Xác nhận',
  confirmText: 'Đồng ý',
  cancelText: 'Hủy',
})

const emit = defineEmits<{
  (event: 'confirm'): void
  (event: 'cancel'): void
}>()

const visible = ref(true)
let settled = false

const confirm = () => {
  if (settled) return
  settled = true
  visible.value = false
  emit('confirm')
}

const cancel = () => {
  if (settled) return
  settled = true
  visible.value = false
  emit('cancel')
}
</script>

<style lang="scss" scoped>
.confirm-title {
  font-size: 16px;
  font-weight: 700;
  margin-bottom: 10px;
}
.confirm-message {
  font-size: 14px;
  line-height: 1.6;
  color: #475569;
  white-space: pre-line;
}
.confirm-btns {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 20px;
}
</style>
