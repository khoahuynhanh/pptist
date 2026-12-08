import { computed } from 'vue'
import { nanoid } from 'nanoid'
import { storeToRefs } from 'pinia'
import { useMainStore, useSlidesStore } from '@/store'
import type { PPTElement, PPTImageElement, PPTShapeElement } from '@/types/slides'
import message from '@/utils/message'
import { confirmDialog } from '@/utils/confirm'
import {
  countSampledColors,
  traceImageDataToLayers,
  TRACE_WARN_COLOR_COUNT,
  TRACE_MAX_TOTAL_D_LENGTH,
  TRACE_MAX_TOTAL_SEGMENTS,
  TRACE_SLOW_NODE_THRESHOLD,
  type TracedLayer,
} from '@/utils/imageTrace'
import useHistorySnapshot from '@/hooks/useHistorySnapshot'
import { CLIPPATHS, ClipPathTypes } from '@/configs/imageClip'

// Đổi ảnh thành shape bằng trace vector ngay trong trình duyệt (imagetracerjs,
// không server, không key). Ảnh nhiều màu ra một shape cho mỗi lớp màu (vì
// một shape chỉ có một fill), các shape chung một groupId để chọn/di chuyển
// cùng nhau. 1 Ctrl+Z khôi phục ảnh gốc.

// Cạnh dài tối đa của ảnh đưa vào trace (giữ tốc độ + giới hạn số điểm neo).
const MAX_WORK_EDGE = 1000

export default () => {
  const mainStore = useMainStore()
  const slidesStore = useSlidesStore()
  const { currentSlide, masterElements } = storeToRefs(slidesStore)
  const { isEditingMaster } = storeToRefs(mainStore)
  const { addHistorySnapshot } = useHistorySnapshot()

  // Nguồn phần tử đang sửa (theo mẫu useDeleteElement): phần tử master khi
  // ở chế độ master, phần tử slide hiện tại khi ở chế độ thường.
  const editingElements = computed(() => isEditingMaster.value ? masterElements.value : currentSlide.value.elements)

  // Chỉ đổi ảnh rời (không đổi ảnh nền slide, giống khối xám).
  const isConvertible = (el: PPTElement): el is PPTImageElement => {
    return el.type === 'image' && el.imageType !== 'background'
  }

  const loadImage = (src: string): Promise<HTMLImageElement> => {
    return new Promise((resolve, reject) => {
      const img = new Image()
      img.crossOrigin = 'anonymous'
      img.onload = () => resolve(img)
      img.onerror = () => reject(new Error('Không đọc được ảnh này'))
      img.src = src
    })
  }

  // Vẽ ảnh lên canvas ẩn ở kích thước làm việc, trả về ImageData đã áp crop,
  // hình cắt (clip shape) và lật — tức đúng vùng ảnh đang hiển thị trên slide.
  // Filter của ảnh được bỏ qua: filter chỉ là CSS lúc render, trace pixel gốc
  // mới là kết quả thật.
  const getWorkingPixels = (img: HTMLImageElement, el: PPTImageElement): { imageData: ImageData, width: number, height: number } => {
    const nw = img.naturalWidth
    const nh = img.naturalHeight
    const scale = Math.min(1, MAX_WORK_EDGE / Math.max(nw, nh))
    const w = Math.max(1, Math.round(nw * scale))
    const h = Math.max(1, Math.round(nh * scale))

    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Trình duyệt không hỗ trợ canvas')

    // Chỉ trace vùng crop (clip.range là % của ảnh gốc).
    let sx = 0, sy = 0, sw = nw, sh = nh
    if (el.clip) {
      const [[x0, y0], [x1, y1]] = el.clip.range
      sx = (x0 / 100) * nw
      sy = (y0 / 100) * nh
      sw = Math.max(1, ((x1 - x0) / 100) * nw)
      sh = Math.max(1, ((y1 - y0) / 100) * nh)
    }
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, w, h)

    // Áp hình cắt (clip shape): chỉ giữ pixel nằm trong hình cắt.
    if (el.clip) {
      const clip = CLIPPATHS[el.clip.shape]
      ctx.save()
      ctx.globalCompositeOperation = 'destination-in'
      if (clip?.type === ClipPathTypes.ELLIPSE) {
        ctx.beginPath()
        ctx.ellipse(w / 2, h / 2, w / 2, h / 2, 0, 0, Math.PI * 2)
        ctx.fill()
      }
      else if (clip?.type === ClipPathTypes.POLYGON && clip.createPath) {
        ctx.fill(new Path2D(clip.createPath(w, h)))
      }
      else if (clip?.type === ClipPathTypes.RECT && clip.radius && clip.radius !== '0') {
        // Bo góc của clip roundRect (vd '10px', tính theo tỉ lệ khung làm việc).
        const radiusPx = parseFloat(clip.radius) || 0
        const r = Math.min(radiusPx * (w / el.width), w / 2, h / 2)
        if (typeof ctx.roundRect === 'function') {
          ctx.beginPath()
          ctx.roundRect(0, 0, w, h, r)
          ctx.fill()
        }
      }
      ctx.restore()
    }

    const imageData = ctx.getImageData(0, 0, w, h)

    // Lật pixel cho khớp đúng hướng ảnh đang hiển thị (không lật shape sau
    // trace — path đã đúng hướng hiển thị).
    if (el.flipH || el.flipV) {
      const data = imageData.data
      const flipped = new Uint8ClampedArray(data.length)
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const sx2 = el.flipH ? w - 1 - x : x
          const sy2 = el.flipV ? h - 1 - y : y
          const from = (sy2 * w + sx2) * 4
          const to = (y * w + x) * 4
          flipped[to] = data[from]
          flipped[to + 1] = data[from + 1]
          flipped[to + 2] = data[from + 2]
          flipped[to + 3] = data[from + 3]
        }
      }
      imageData.data.set(flipped)
    }

    return { imageData, width: w, height: h }
  }

  // Đổi 1 ảnh đang chọn thành (các) shape ngay tại chỗ, 1 Ctrl+Z khôi phục.
  const convertImageToShape = async (el: PPTImageElement) => {
    if (!isConvertible(el)) {
      message.warning('Chỉ đổi được ảnh rời, không đổi ảnh nền')
      return
    }

    let loading = message.loading('Đang đổi hình thành shape...', { duration: 0 })
    try {
      const img = await loadImage(el.src)
      const { imageData, width, height } = getWorkingPixels(img, el)

      // Ảnh chụp nhiều màu: hỏi trước vì kết quả chỉ là các mảng màu phẳng,
      // chữ trong hình thành nét vẽ chứ không còn là chữ sống.
      if (countSampledColors(imageData) > TRACE_WARN_COLOR_COUNT) {
        loading.close()
        const ok = await confirmDialog({
          title: 'Ảnh có nhiều màu',
          message: 'Ảnh này có nhiều màu, đổi sang shape sẽ thành các mảng màu phẳng, không giống ảnh gốc.\nChữ trong hình (nếu có) sẽ thành đường nét vẽ, không sửa được nội dung.',
          confirmText: 'Đổi thành shape',
          cancelText: 'Hủy',
        })
        if (!ok) return
        loading = message.loading('Đang đổi hình thành shape...', { duration: 0 })
      }

      let layers: TracedLayer[]
      let totalSegments: number
      let totalDLength: number
      try {
        const traced = await traceImageDataToLayers(imageData)
        layers = traced.layers
        totalSegments = traced.totalSegments
        totalDLength = traced.totalDLength
      }
      catch {
        message.error('Không tải được thư viện trace. Kiểm tra lại kết nối mạng rồi thử lại.')
        return
      }

      if (!layers.length) {
        message.warning('Không trace được hình này')
        return
      }
      if (totalDLength > TRACE_MAX_TOTAL_D_LENGTH || totalSegments > TRACE_MAX_TOTAL_SEGMENTS) {
        message.error('Hình quá chi tiết, không đổi được thành shape')
        return
      }

      // Một shape cho mỗi lớp màu, chung groupId; viewBox đúng kích thước pixel
      // làm việc nên path phủ khít đúng khung ảnh cũ (tỉ lệ 1:1).
      const groupId = nanoid(10)
      const shapes: PPTShapeElement[] = layers.map(layer => {
        const shape: PPTShapeElement = {
          type: 'shape',
          id: nanoid(10),
          left: el.left,
          top: el.top,
          width: el.width,
          height: el.height,
          rotate: el.rotate,
          viewBox: [width, height],
          path: layer.d,
          fill: layer.fill,
          fixedRatio: false,
          groupId,
        }
        // flipH/flipV đã áp vào pixel trước khi trace nên shape không mang theo.
        // radius bỏ (shape trace có biên riêng); filter bỏ (chỉ là CSS lúc render).
        if (el.outline) shape.outline = el.outline
        if (el.shadow) shape.shadow = el.shadow
        if (el.link) shape.link = el.link
        if (el.lock) shape.lock = el.lock
        if (el.name) shape.name = el.name
        return shape
      })

      // Thay đúng vị trí cũ trong danh sách phần tử (giữ thứ tự lớp z).
      const index = editingElements.value.findIndex(item => item.id === el.id)
      if (index === -1) {
        message.warning('Không tìm thấy hình này trên slide')
        return
      }
      const newElements = [...editingElements.value]
      newElements.splice(index, 1, ...shapes)
      slidesStore.updateSlide({ elements: newElements })
      mainStore.setActiveElementIdList(shapes.map(shape => shape.id))
      addHistorySnapshot()

      message.success(`Đã đổi hình thành ${shapes.length} shape`)
      if (totalSegments > TRACE_SLOW_NODE_THRESHOLD) {
        message.warning('Shape có nhiều điểm neo, kéo Sửa điểm có thể chậm')
      }
    }
    catch (error) {
      message.error(error instanceof Error ? error.message : 'Không đổi được hình này')
    }
    finally {
      loading.close()
    }
  }

  return { isConvertible, convertImageToShape }
}
