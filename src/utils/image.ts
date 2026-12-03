interface ImageSize {
  width: number
  height: number
}

/**
 * 获取图片的原始宽高
 * @param src 图片地址
 */
export const getImageSize = (src: string): Promise<ImageSize> => {
  return new Promise(resolve => {
    const img = document.createElement('img')
    img.src = src
    img.style.opacity = '0'
    document.body.appendChild(img)

    img.onload = () => {
      const imgWidth = img.clientWidth
      const imgHeight = img.clientHeight
    
      img.onload = null
      img.onerror = null

      document.body.removeChild(img)

      resolve({ width: imgWidth, height: imgHeight })
    }

    img.onerror = () => {
      img.onload = null
      img.onerror = null
    }
  })
}

/**
 * 读取图片文件的dataURL
 * @param file 图片文件
 */
export const getImageDataURL = (file: File): Promise<string> => {
  return new Promise(resolve => {
    const reader = new FileReader()
    reader.addEventListener('load', () => {
      const dataURL = reader.result as string
      // Nén tự động kiểu Facebook ngay lúc up ảnh (xem compressImageDataURL
      // bên dưới): lỗi nén thì giữ ảnh gốc, không chặn việc chèn ảnh.
      compressImageDataURL(dataURL).then(resolve, () => resolve(dataURL))
    })
    reader.readAsDataURL(file)
  })
}

// Nén ảnh tự động kiểu Facebook — chốt với user 2026-12-03:
// ảnh vừa up/nhập vào là tự thu nhỏ + nén nhẹ, không cần bấm gì thêm.
// PPT chỉ cần xem trên màn hình (không in khổ lớn) nên nén mạnh tay được
// mà vẫn giữ hình nét, không vỡ: cạnh dài nhất 1920px, JPEG chất lượng 0.8,
// in thường khổ A4 vẫn đẹp; file gốc vẫn còn trên máy/Drive nên cần in nét
// thì nhập lại từ file gốc là được. Ảnh có kênh alpha (logo, icon trong
// suốt) thì giữ PNG để không mất nền trong suốt; SVG/GIF giữ nguyên.
// Logic nén nằm ở @/utils/imageCompress (1 util duy nhất cho mọi đường ảnh
// vào app: chèn tay + nhập PPTX); hàm compressImageDataURL dưới chỉ là cầu
// nối giữ tương thích cho getImageDataURL (dùng ở removeBackground).
import { compressImageDataUrl, IMAGE_COMPRESS_DEFAULTS } from './imageCompress'

export const MAX_IMAGE_DIMENSION = IMAGE_COMPRESS_DEFAULTS.maxEdge
export const IMAGE_JPEG_QUALITY = IMAGE_COMPRESS_DEFAULTS.jpegQuality

/**
 * Nén một ảnh dataURL (cầu nối tương thích — logic thật ở imageCompress).
 * Ảnh nhỏ/SVG/GIF giữ nguyên; nén xong mà nặng hơn bản gốc thì giữ bản gốc;
 * mọi lỗi đều trả về ảnh gốc, không bao giờ làm mất ảnh.
 * @param dataURL Ảnh dạng dataURL
 */
export const compressImageDataURL = async (dataURL: string): Promise<string> => {
  try {
    if (!dataURL.startsWith('data:image/')) return dataURL
    const { dataUrl } = await compressImageDataUrl(dataURL)
    return dataUrl
  }
  catch {
    return dataURL
  }
}

/**
 * 判断是否为SVG代码字符串
 * @param text 待验证文本
 */
export const isSVGString = (text: string): boolean => {
  const svgRegex = /<svg[\s\S]*?>[\s\S]*?<\/svg>/i
  if (!svgRegex.test(text)) return false

  try {
    const parser = new DOMParser()
    const doc = parser.parseFromString(text, 'image/svg+xml')
    return doc.documentElement.nodeName === 'svg'
  } 
  catch {
    return false
  }
}

/**
 * SVG代码转文件
 * @param svg SVG代码
 */
export const svg2File = (svg: string): File => {
  const blob = new Blob([svg], { type: 'image/svg+xml' })
  return new File([blob], `${Date.now()}.svg`, { type: 'image/svg+xml' })
}