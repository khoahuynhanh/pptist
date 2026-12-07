import { ref, computed, onMounted, onUnmounted, watch, type ShallowRef } from 'vue'
import { storeToRefs } from 'pinia'
import { useMainStore, useSlidesStore } from '@/store'

export default (canvasRef: ShallowRef<HTMLElement | null>) => {
  const viewportLeft = ref(0)
  const viewportTop = ref(0)

  // Kích thước thật của khung canvas, cập nhật qua ResizeObserver để
  // watcher bên dưới tính lại tỉ lệ/vị trí mỗi khi khung đổi cỡ (kể cả
  // lúc layout vừa ổn định sau khi mở app/khôi phục bài).
  const canvasSize = ref({ width: 0, height: 0 })

  const mainStore = useMainStore()
  const { canvasPercentage, canvasDragged, canvasFitSignal } = storeToRefs(mainStore)
  const { viewportRatio, viewportSize } = storeToRefs(useSlidesStore())

  // 初始化画布可视区域的位置
  const initViewportPosition = () => {
    if (!canvasRef.value) return
    const canvasWidth = canvasRef.value.clientWidth
    const canvasHeight = canvasRef.value.clientHeight
    // Chưa có layout (0x0) thì bỏ qua, tránh ghi tỉ lệ 0/NaN làm kẹt zoom.
    if (!canvasWidth || !canvasHeight) return

    if (canvasHeight / canvasWidth > viewportRatio.value) {
      const viewportActualWidth = canvasWidth * (canvasPercentage.value / 100)
      mainStore.setCanvasScale(viewportActualWidth / viewportSize.value)
      viewportLeft.value = (canvasWidth - viewportActualWidth) / 2
      viewportTop.value = (canvasHeight - viewportActualWidth * viewportRatio.value) / 2
    }
    else {
      const viewportActualHeight = canvasHeight * (canvasPercentage.value / 100)
      mainStore.setCanvasScale(viewportActualHeight / (viewportSize.value * viewportRatio.value))
      viewportLeft.value = (canvasWidth - viewportActualHeight / viewportRatio.value) / 2
      viewportTop.value = (canvasHeight - viewportActualHeight) / 2
    }
  }

  // 更新画布可视区域的位置
  const setViewportPosition = (newValue: number, oldValue: number) => {
    if (!canvasRef.value) return
    const canvasWidth = canvasRef.value.clientWidth
    const canvasHeight = canvasRef.value.clientHeight

    if (canvasHeight / canvasWidth > viewportRatio.value) {      
      const newViewportActualWidth = canvasWidth * (newValue / 100)
      const oldViewportActualWidth = canvasWidth * (oldValue / 100)
      const newViewportActualHeight = newViewportActualWidth * viewportRatio.value
      const oldViewportActualHeight = oldViewportActualWidth * viewportRatio.value

      mainStore.setCanvasScale(newViewportActualWidth / viewportSize.value)

      viewportLeft.value = viewportLeft.value - (newViewportActualWidth - oldViewportActualWidth) / 2
      viewportTop.value = viewportTop.value - (newViewportActualHeight - oldViewportActualHeight) / 2
    }
    else {
      const newViewportActualHeight = canvasHeight * (newValue / 100)
      const oldViewportActualHeight = canvasHeight * (oldValue / 100)
      const newViewportActualWidth = newViewportActualHeight / viewportRatio.value
      const oldViewportActualWidth = oldViewportActualHeight / viewportRatio.value

      mainStore.setCanvasScale(newViewportActualHeight / (viewportSize.value * viewportRatio.value))

      viewportLeft.value = viewportLeft.value - (newViewportActualWidth - oldViewportActualWidth) / 2
      viewportTop.value = viewportTop.value - (newViewportActualHeight - oldViewportActualHeight) / 2
    }
  }

  // 可视区域缩放或比例变化时，重置/更新可视区域的位置
  watch(canvasPercentage, setViewportPosition)
  // Tính lại mỗi khi khung đổi cỡ, cỡ slide đổi, hoặc tỉ lệ đổi — kể cả
  // ngay lúc khởi tạo (immediate): mở app/khôi phục bài xong, cỡ khung và
  // cỡ slide lúc đo đầu có thể chưa phải số cuối (layout chưa ổn định,
  // bài chưa nạp xong), chỉ đo lại khi số đã đổi mới ra tỉ lệ đúng và
  // khung nằm giữa. Trước đây chỉ có ResizeObserver đo lại khi khung đổi
  // cỡ nên tỉ lệ tính sai lúc đầu (zoom kẹt 134%, khung lệch, cắt mất)
  // không bao giờ được tính lại.
  watch([canvasSize, viewportSize, viewportRatio], () => initViewportPosition(), { immediate: true })

  // Lệnh "Vừa màn hình" (Ctrl+0 / nút fit): tính lại tỉ lệ + vị trí từ
  // đầu, kể cả khi canvasPercentage đã là 90 (watcher của nó không chạy
  // khi giá trị không đổi nên zoom kẹt ở tỉ lệ cũ, khung lệch, cắt mất).
  watch(canvasFitSignal, () => initViewportPosition())

  // Mở app / khôi phục bài: lần đo đầu có thể chạy khi layout chưa ổn
  // định (cột trái/phải chưa kịp dựng, font chưa tải xong) nên tỉ lệ và
  // vị trí tính ra sai rồi không tự sửa. Đo lại khi layout đã ổn định;
  // chỉ đo lại khi user chưa kéo khung (không giành lại khung user vừa kéo).
  const refitAfterMount = () => {
    if (!canvasDragged.value) initViewportPosition()
  }
  let refitTimer: ReturnType<typeof setTimeout> | null = null

  // 画布拖拽状态改变（复原）时，重置可视区域的位置
  watch(canvasDragged, () => {
    if (!canvasDragged.value) initViewportPosition()
  })

  // 画布可视区域位置和大小的样式
  const viewportStyles = computed(() => ({
    width: viewportSize.value,
    height: viewportSize.value * viewportRatio.value,
    left: viewportLeft.value,
    top: viewportTop.value,
  }))

  // 监听画布尺寸发生变化时，重置可视区域的位置
  // Ghi lại kích thước khung để watcher trên kia tính lại tỉ lệ/vị trí;
  // đồng thời gọi thẳng init để chắc chắn tính lại ngay cả khi watcher
  // chưa kịp chạy (2 đường đều vô hại vì tính lại là idempotent).
  const resizeObserver = new ResizeObserver((entries) => {
    const rect = entries[0]?.contentRect
    if (rect) canvasSize.value = { width: rect.width, height: rect.height }
    initViewportPosition()
  })

  onMounted(() => {
    if (canvasRef.value) resizeObserver.observe(canvasRef.value)
    // Đo lại sau khi layout ổn định (xem refitAfterMount ở trên).
    requestAnimationFrame(refitAfterMount)
    refitTimer = setTimeout(refitAfterMount, 300)
  })
  onUnmounted(() => {
    if (canvasRef.value) resizeObserver.unobserve(canvasRef.value)
    if (refitTimer) clearTimeout(refitTimer)
  })

  // 拖拽画布
  const dragViewport = (e: MouseEvent) => {
    let isMouseDown = true

    const startPageX = e.pageX
    const startPageY = e.pageY

    const originLeft = viewportLeft.value
    const originTop = viewportTop.value

    document.onmousemove = e => {
      if (!isMouseDown) return

      const currentPageX = e.pageX
      const currentPageY = e.pageY

      viewportLeft.value = originLeft + (currentPageX - startPageX)
      viewportTop.value = originTop + (currentPageY - startPageY)
    }

    document.onmouseup = () => {
      isMouseDown = false
      document.onmousemove = null
      document.onmouseup = null

      mainStore.setCanvasDragged(true)
    }
  }

  return {
    viewportStyles,
    dragViewport,
  }
}