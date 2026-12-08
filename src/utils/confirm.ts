import { createVNode, render } from 'vue'
import ConfirmDialog from '@/components/ConfirmDialog.vue'

export interface ConfirmOptions {
  title?: string
  message: string
  confirmText?: string
  cancelText?: string
}

/**
 * Hiện hộp xác nhận dạng Modal của app, trả về Promise<boolean>:
 * true khi bấm nút xác nhận, false khi bấm Hủy / nút X / bấm ra ngoài.
 * Dùng cho các thao tác cần hỏi trước khi làm (không có sẵn hộp confirm
 * dùng chung trong app nên viết dạng programmatic như utils/message.ts).
 */
export const confirmDialog = (options: ConfirmOptions): Promise<boolean> => {
  return new Promise(resolve => {
    const container = document.createElement('div')
    document.body.appendChild(container)

    const cleanup = () => {
      render(null, container)
      container.remove()
    }

    const vnode = createVNode(ConfirmDialog, {
      title: options.title,
      message: options.message,
      confirmText: options.confirmText,
      cancelText: options.cancelText,
      onConfirm: () => {
        cleanup()
        resolve(true)
      },
      onCancel: () => {
        cleanup()
        resolve(false)
      },
    })
    render(vnode, container)
  })
}
