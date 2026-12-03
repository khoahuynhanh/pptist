import { MIME_MAP } from '@/configs/mime'
import { compressImageFile } from '@/utils/imageCompress'
import useCreateElement from './useCreateElement'
import useImport from './useImport'
import useShapeImage from './useShapeImage'

interface PasteDataTransferOptions {
  // Dán file ảnh ngoài vào shape đang chọn (nếu toàn shape không khóa)
  // thay vì tạo phần tử ảnh mới. Mặc định false: kéo-thả file vẫn tạo
  // ảnh mới như cũ.
  applyToSelectedShapes?: boolean
}

export default () => {
  const { createImageElement, createVideoElement, createAudioElement } = useCreateElement()
  const { importSpecificFile, importPPTXFile } = useImport()
  const { applyImageToSelectedShapes } = useShapeImage()

  const pasteDataTransfer = (dataTransfer: DataTransfer, options?: PasteDataTransferOptions) => {
    const dataItems = dataTransfer.items
    const dataTransferFirstItem = dataItems[0]

    // 检查事件对象中是否存在有效文件，存在则插入对应数据，否则可继续检查是否存在文字
    let isFile = false
    // Chỉ file ảnh ĐẦU TIÊN mới thử gán vào shape đang chọn (dán nhiều file
    // cùng lúc thì các file sau tạo ảnh mới như cũ, tránh file cuối thắng
    // và toast hiện nhiều lần).
    let shapeApplyTried = false

    for (const item of dataItems) {
      if (item.kind === 'file') {
        if (item.type.indexOf('image') !== -1) {
          const imageFile = item.getAsFile()
          if (imageFile) {
            const tryShape = !!options?.applyToSelectedShapes && !shapeApplyTried
            shapeApplyTried = true
            // Dán ảnh: nén trước khi tạo element (nén lỗi thì giữ gốc, không chặn dán).
            compressImageFile(imageFile).then(({ dataUrl }) => {
              if (!dataUrl) return
              // Dán từ clipboard (không phải kéo-thả) và đang chọn toàn shape
              // không khóa thì gán ảnh vào shape, không tạo phần tử ảnh mới.
              if (tryShape && applyImageToSelectedShapes(dataUrl)) return
              createImageElement(dataUrl)
            })
            isFile = true
          }
        }
        else if (item.type.indexOf('video') !== -1) {
          const videoFile = item.getAsFile()
          if (videoFile) {
            const videoURL = URL.createObjectURL(videoFile)
            const ext = MIME_MAP[videoFile.type] || ''
            createVideoElement(videoURL, ext)
            isFile = true
          }
        }
        else if (item.type.indexOf('audio') !== -1) {
          const audioFile = item.getAsFile()
          if (audioFile) {
            const audioURL = URL.createObjectURL(audioFile)
            const ext = MIME_MAP[audioFile.type] || ''
            createAudioElement(audioURL, ext)
            isFile = true
          }
        }
      }
    }

    if (!isFile && dataTransferFirstItem && dataTransferFirstItem.kind === 'file') {
      if (!isFile && dataTransferFirstItem.type === 'application/vnd.openxmlformats-officedocument.presentationml.presentation') {
        const pptxFile = dataTransferFirstItem.getAsFile()
        if (pptxFile) {
          importPPTXFile([pptxFile])
          isFile = true
        }
      }
      else if (!isFile) {
        const unknownFile = dataTransferFirstItem.getAsFile()

        if (unknownFile && unknownFile.name) {
          const ext = unknownFile.name.split('.').pop() || ''

          if (ext === 'pptist') {
            importSpecificFile([unknownFile])
            isFile = true
          }
        }
      }
    }

    return { isFile, dataTransferFirstItem }
  }

  return {
    pasteDataTransfer,
  }
}