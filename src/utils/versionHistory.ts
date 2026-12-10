import { nanoid } from 'nanoid'
import { autosaveDb, type DeckVersion } from '@/utils/autosave'
import type { Master, Slide, SlideTheme } from '@/types/slides'

// Lịch sử phiên bản: snapshot đầy đủ của bài, lưu trong IndexedDB
// (store `versions`, xem utils/autosave.ts). Không dùng localStorage vì
// chỉ ~5 MB trong khi bài có ảnh base64 lớn hơn nhiều.

export const MAX_VERSIONS_PER_DECK = 20
// Tự lưu phiên bản tối đa 1 lần / 15 phút và chỉ khi nội dung đã đổi
// (so fingerprint) — để danh sách không đầy những bản giống hệt nhau.
export const AUTO_VERSION_MIN_INTERVAL_MS = 15 * 60 * 1000

export interface DeckSnapshotData {
  slides: Slide[]
  title: string
  theme?: SlideTheme
  masters?: Master[]
  defaultLayoutId?: string
  viewportSize?: number
  viewportRatio?: number
}

// Nhớ lần tự lưu gần nhất của từng bài (chỉ trong phiên, không cần bền).
const autoState = new Map<string, { at: number, fingerprint: string }>()

// Dấu vân tay rẻ của nội dung bài: số slide + tiêu đề + độ dài JSON.
// Chỉ tính khi đã qua khoảng chờ tự lưu nên không tốn kém lúc đang gõ.
export const versionFingerprint = (data: DeckSnapshotData): string => {
  return `${data.slides.length}|${data.title}|${JSON.stringify(data.slides).length}`
}

export const saveVersion = async (deckId: string, data: DeckSnapshotData, auto: boolean): Promise<DeckVersion | null> => {
  try {
    const version: DeckVersion = {
      id: nanoid(10),
      deckId,
      title: data.title,
      slides: JSON.parse(JSON.stringify(data.slides)),
      theme: data.theme ? JSON.parse(JSON.stringify(data.theme)) : undefined,
      masters: data.masters ? JSON.parse(JSON.stringify(data.masters)) : [],
      defaultLayoutId: data.defaultLayoutId || '',
      viewportSize: data.viewportSize,
      viewportRatio: data.viewportRatio,
      slideCount: data.slides.length,
      createdAt: Date.now(),
      auto,
    }
    await autosaveDb.versions.put(version)
    // Nhớ fingerprint để lần tự lưu sau biết nội dung đã đổi chưa (kể cả
    // bản lưu tay cũng cập nhật fingerprint để khỏi lưu trùng ngay sau đó).
    const prev = autoState.get(deckId)
    autoState.set(deckId, { at: auto ? version.createdAt : (prev?.at || 0), fingerprint: versionFingerprint(data) })
    await pruneVersions(deckId)
    return version
  }
  catch (err) {
    console.error('[Lịch sử phiên bản] Không lưu được phiên bản:', err)
    return null
  }
}

export const listVersions = async (deckId: string): Promise<DeckVersion[]> => {
  try {
    const rows = await autosaveDb.versions.where('deckId').equals(deckId).sortBy('createdAt')
    return rows.reverse()
  }
  catch (err) {
    console.error('[Lịch sử phiên bản] Không đọc được danh sách phiên bản:', err)
    return []
  }
}

export const deleteVersion = async (id: string): Promise<void> => {
  try {
    await autosaveDb.versions.delete(id)
  }
  catch (err) {
    console.error('[Lịch sử phiên bản] Không xóa được phiên bản:', err)
  }
}

// Chỉ giữ tối đa MAX_VERSIONS_PER_DECK bản mới nhất của bài; bản cũ hơn
// tự xóa để không đầy bộ nhớ trình duyệt.
const pruneVersions = async (deckId: string): Promise<void> => {
  const rows = await autosaveDb.versions.where('deckId').equals(deckId).sortBy('createdAt')
  if (rows.length <= MAX_VERSIONS_PER_DECK) return
  const overflow = rows.slice(0, rows.length - MAX_VERSIONS_PER_DECK)
  await autosaveDb.versions.bulkDelete(overflow.map(row => row.id))
}

// Tự lưu 1 phiên bản nếu đã qua khoảng chờ VÀ nội dung đã đổi so với
// phiên bản gần nhất. Trả true khi đã lưu.
export const maybeAutoSaveVersion = async (deckId: string, data: DeckSnapshotData): Promise<boolean> => {
  const now = Date.now()
  const prev = autoState.get(deckId)
  if (prev && now - prev.at < AUTO_VERSION_MIN_INTERVAL_MS) return false
  const fingerprint = versionFingerprint(data)
  if (prev && prev.fingerprint === fingerprint) return false
  const saved = await saveVersion(deckId, data, true)
  return !!saved
}
