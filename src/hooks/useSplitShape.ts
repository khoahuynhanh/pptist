import { storeToRefs } from 'pinia'
import { nanoid } from 'nanoid'
import { useMainStore, useSlidesStore } from '@/store'
import { copyText } from '@/utils/clipboard'
import { encrypt } from '@/utils/crypto'
import message from '@/utils/message'
import useHistorySnapshot from '@/hooks/useHistorySnapshot'
import { splitShapeByRegion, type BooleanPiece } from '@/utils/shapeBoolean'
import type { PPTShapeElement } from '@/types/slides'

export default () => {
  const mainStore = useMainStore()
  const slidesStore = useSlidesStore()
  const { activeElementIdList, activeElementList, splitRegion } = storeToRefs(mainStore)
  const { addHistorySnapshot } = useHistorySnapshot()

  // Shape đang được chọn để tách: đúng 1 element loại 'shape'.
  const getTargetShape = (): PPTShapeElement | null => {
    if (activeElementIdList.value.length !== 1) return null
    const el = activeElementList.value[0]
    if (!el || el.type !== 'shape') return null
    return el
  }

  // Dựng shape kết quả từ 1 mảnh (theo mẫu buildResultShape trong
  // useMergeShapes): khung + path mới, fill/outline lấy từ shape gốc;
  // xoay/lật/formula/group/chữ đều bỏ (path đã đúng hướng hiển thị,
  // không còn là shape công thức nữa).
  const buildSplitElement = (source: PPTShapeElement, piece: BooleanPiece): PPTShapeElement => {
    const shape: PPTShapeElement = {
      type: 'shape',
      id: nanoid(10),
      left: piece.left,
      top: piece.top,
      width: piece.width,
      height: piece.height,
      rotate: 0,
      viewBox: [piece.width, piece.height],
      path: piece.path,
      fill: source.fill,
      fixedRatio: false,
    }
    if (source.gradient) shape.gradient = source.gradient
    if (source.pattern) {
      shape.pattern = source.pattern
      if (source.patternOffsetX !== undefined) shape.patternOffsetX = source.patternOffsetX
      if (source.patternOffsetY !== undefined) shape.patternOffsetY = source.patternOffsetY
      if (source.patternScale !== undefined) shape.patternScale = source.patternScale
      if (source.patternKeepSize !== undefined) shape.patternKeepSize = source.patternKeepSize
      if (source.patternImageAspect !== undefined) shape.patternImageAspect = source.patternImageAspect
    }
    if (source.outline) shape.outline = source.outline
    if (source.opacity !== undefined) shape.opacity = source.opacity
    if (source.shadow) shape.shadow = source.shadow
    if (source.link) shape.link = source.link
    if (source.name) shape.name = source.name
    return shape
  }

  // Ghi các element vào clipboard theo đúng định dạng copy sẵn có của app
  // ({type: 'elements', data}) để Ctrl+V dán ra bằng đường paste sẵn có.
  const writeElementsToClipboard = (elements: PPTShapeElement[]) => {
    const text = encrypt(JSON.stringify({
      type: 'elements',
      data: elements,
    }))
    copyText(text).then(() => {
      mainStore.setEditorareaFocus(true)
    })
  }

  // Tách shape theo vùng đã vẽ (paper.js, giữ nguyên đường cong), trả về
  // các mảnh trong/ngoài. Hết vùng, vùng không cắt qua shape, hoặc
  // selection không hợp lệ → báo tiếng Việt, không thay đổi gì.
  const splitByRegion = async (): Promise<{ inside: BooleanPiece[], outside: BooleanPiece[], original: PPTShapeElement } | null> => {
    const region = splitRegion.value
    if (!region) return null
    const original = getTargetShape()
    if (!original) {
      message.warning('Hãy chọn đúng 1 hình (shape) rồi vẽ lại vùng chọn.')
      return null
    }
    if (region.elementId !== original.id) {
      message.warning('Vùng chọn không khớp với hình đang chọn. Hãy vẽ lại vùng chọn.')
      return null
    }
    try {
      const { inside, outside } = await splitShapeByRegion(
        original,
        region.points.map(([x, y]) => ({ x, y })),
      )
      if (!inside.length || !outside.length) {
        message.warning('Vùng chọn không cắt qua hình. Hãy vẽ vùng đè lên một phần của hình.')
        return null
      }
      return { inside, outside, original }
    }
    catch (error) {
      message.error(error instanceof Error ? error.message : 'Không tách được hình này')
      return null
    }
  }

  // Ctrl+C khi có vùng chọn: chỉ copy phần trong, shape gốc giữ nguyên.
  const splitCopy = async () => {
    const result = await splitByRegion()
    if (!result) return
    const elements = result.inside.map(piece => buildSplitElement(result.original, piece))
    writeElementsToClipboard(elements)
    mainStore.setSplitRegion(null)
    message.success(`Đã copy ${elements.length} mảnh. Nhấn Ctrl+V để dán thành lớp mới.`)
  }

  // Ctrl+X khi có vùng chọn: cắt phần trong ra khỏi shape gốc, phần trong vào clipboard.
  const splitCut = async () => {
    const result = await splitByRegion()
    if (!result) return
    const { inside, outside, original } = result
    const elements = inside.map(piece => buildSplitElement(original, piece))
    writeElementsToClipboard(elements)

    // Shape gốc chỉ còn phần ngoài. Mảnh ngoài đầu tiên ghi đè lên shape
    // gốc (giữ nguyên id, text và vị trí trong danh sách lớp); nếu phần
    // ngoài có nhiều mảnh thì các mảnh còn lại thành element mới ngay tại chỗ.
    // Path đã bao gồm xoay/lật nên khung mới để rotate 0, bỏ flip/formula.
    const [firstOutside, ...restOutside] = outside
    slidesStore.updateElement({
      id: original.id,
      props: {
        path: firstOutside.path,
        viewBox: [firstOutside.width, firstOutside.height],
        left: firstOutside.left,
        top: firstOutside.top,
        width: firstOutside.width,
        height: firstOutside.height,
        rotate: 0,
        flipH: undefined,
        flipV: undefined,
        pathFormula: undefined,
        special: undefined,
        keypoints: undefined,
      },
    })
    if (restOutside.length) {
      slidesStore.addElement(restOutside.map(piece => buildSplitElement(original, piece)))
    }
    addHistorySnapshot()
    mainStore.setSplitRegion(null)
    message.success(`Đã cắt ${elements.length} mảnh. Nhấn Ctrl+V để dán thành lớp mới.`)
  }

  return {
    getTargetShape,
    splitCopy,
    splitCut,
  }
}
