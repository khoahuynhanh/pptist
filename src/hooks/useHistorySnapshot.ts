import { debounce, throttle, type DebouncedFunc } from 'lodash'
import { useSnapshotStore } from '@/store'

// Một snapshotStore chỉ có MỘT debounce chung: mọi component gọi
// addHistorySnapshot (chèn phần tử, đổi màu fill, kéo thả...) đều dồn vào
// cùng một timer 100ms, tránh chụp trùng snapshot cho cùng một lần đổi.
// (Trước đây 300ms nên 2 thao tác rời rạc trong cùng 300ms — vd đổi màu
// rồi kéo — bị gộp thành 1 snapshot. 100ms vẫn gộp các lần gọi dồn dập
// của CÙNG 1 thao tác, ví dụ kéo thả.)
// Debounce chỉ ghi khi nội dung thật sự đổi (addSnapshot(..., true)):
// timer chạy muộn sau khi chuyển tab thì đọc trạng thái bài mới — trùng
// snapshot tại cursor thì bỏ qua, không tạo snapshot trùng ở bài mới.
// Trước đây mỗi lần gọi useHistorySnapshot() lại tạo một debounce riêng
// (mỗi component một timer), nên một lần đổi có thể chụp 2 snapshot
// (đổi màu tốn 2 lần Ctrl+Z).
// Đồng thời undo/redo luôn ghi lại snapshot đang chờ TRƯỚC khi hoàn tác:
// nếu không, timer 100ms có thể chạy SAU lần hoàn tác và chụp lại đúng
// trạng thái vừa bị hoàn tác, khiến lần Ctrl+Z sau quay lại trạng thái đó
// thay vì đi tiếp (đỏ → xanh → đỏ → xanh mới gỡ được icon).
interface SnapshotContext {
  saveSnapshot: DebouncedFunc<() => Promise<void>>
  pending: boolean
}

const contexts = new WeakMap<ReturnType<typeof useSnapshotStore>, SnapshotContext>()

export default () => {
  const snapshotStore = useSnapshotStore()
  let ctx = contexts.get(snapshotStore)
  if (!ctx) {
    const saveSnapshot = debounce(function() {
      ctx!.pending = false
      return snapshotStore.addSnapshot(undefined, true)
    }, 100, { trailing: true })
    ctx = { saveSnapshot, pending: false }
    contexts.set(snapshotStore, ctx)
  }

  // 添加历史快照(历史记录)
  const addHistorySnapshot = () => {
    ctx!.pending = true
    ctx!.saveSnapshot()
  }

  // Ghi ngay snapshot đang chờ (nếu có) rồi chờ mọi lần ghi đang chạy xong.
  // Trước đây flush chỉ chờ khi debounce còn pending — còn khi debounce đã
  // chạy nhưng Dexie chưa ghi xong thì undo đọc cursor cũ, khôi phục sai
  // snapshot (nhảy slide, sót thay đổi).
  const flushHistorySnapshots = async () => {
    if (ctx!.pending) {
      // Hủy timer đang chờ rồi ghi ngay 1 snapshot cho trạng thái hiện tại.
      ctx!.saveSnapshot.cancel()
      ctx!.pending = false
      await snapshotStore.addSnapshot()
    }
    await snapshotStore.awaitSnapshotWrites()
  }

  // 重做 — ghi lại snapshot đang chờ trước khi làm lại.
  const redo = throttle(async function() {
    await flushHistorySnapshots()
    await snapshotStore.reDo()
  }, 100, { leading: true, trailing: true })

  // 撤销 — ghi lại snapshot đang chờ trước khi hoàn tác.
  const undo = throttle(async function() {
    await flushHistorySnapshots()
    await snapshotStore.unDo()
  }, 100, { leading: true, trailing: true })

  return {
    addHistorySnapshot,
    flushHistorySnapshots,
    redo,
    undo,
  }
}
