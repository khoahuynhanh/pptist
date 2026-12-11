import { ref, type Ref } from 'vue'
import { getActivePinia } from 'pinia'
import { useSlidesStore, useDecksStore } from '@/store'
import { buildSpecificFileJson, hashPlaintext } from '@/utils/specificFile'
import { decrypt, encrypt } from '@/utils/crypto'
import message from '@/utils/message'
import {
  DriveError,
  DRIVE_API_BASE,
  getDriveAccessToken,
  invalidateDriveToken,
} from './googleDrive'

// Lưu đám mây: tự động lưu bản .pptist của bài đang mở lên thư mục "PPTist"
// trên Google Drive của user. Chỉ gửi deck lên Drive của chính user, không
// gửi đi đâu khác. Đường tự lưu im lặng không bao giờ mở popup đăng nhập.
// File id / giờ lưu theo từng bài (tab); xem các key ..._<deckId> dưới đây.

const LS_CLOUD_ENABLED = 'pptist_drive_cloud_enabled'
const LS_CLOUD_FOLDER_ID = 'pptist_drive_cloud_folder_id'
const LS_CLOUD_FILE_ID = 'pptist_drive_cloud_file_id'
const LS_CLOUD_UPDATED_AT = 'pptist_drive_cloud_updated_at'

// Key theo bài: pptist_drive_cloud_file_id_<deckId> /
// pptist_drive_cloud_updated_at_<deckId>. Key toàn cục cũ (không hậu tố)
// chỉ còn dùng để migrate 1 lần cho bài được nhận từ draft 'current'.
const cloudFileIdKey = (deckId: string) => `${LS_CLOUD_FILE_ID}_${deckId}`
const cloudUpdatedAtKey = (deckId: string) => `${LS_CLOUD_UPDATED_AT}_${deckId}`

const CLOUD_FOLDER_NAME = 'PPTist'
const CLOUD_FOLDER_MIME = 'application/vnd.google-apps.folder'
const UPLOAD_API_BASE = 'https://www.googleapis.com/upload/drive/v3/files'

// Lấy store lười (không gọi useSlidesStore()/useDecksStore() ở top-level để
// module này import được an toàn trước khi Pinia khởi tạo xong; decks store
// import module này nên mọi lần gọi store đều phải lười).
let slidesStore: ReturnType<typeof useSlidesStore> | null = null
function getSlidesStore() {
  if (!slidesStore) slidesStore = useSlidesStore()
  return slidesStore
}

let decksStore: ReturnType<typeof useDecksStore> | null = null
function getDecksStore() {
  if (!decksStore) decksStore = useDecksStore()
  return decksStore
}

// Id bài đang mở (đọc lười qua Pinia).
function getActiveDeckId(): string {
  const pinia = getActivePinia()
  return (pinia?.state.value.decks?.activeDeckId as string) || ''
}

function lsGet(key: string): string {
  try {
    return window.localStorage.getItem(key) || ''
  }
  catch {
    return ''
  }
}

function lsSet(key: string, value: string) {
  try {
    if (value) window.localStorage.setItem(key, value)
    else window.localStorage.removeItem(key)
  }
  catch {
    // Bộ nhớ trình duyệt không ghi được thì bỏ qua.
  }
}

export function isCloudSaveEnabled(): boolean {
  return lsGet(LS_CLOUD_ENABLED) === '1'
}

export const cloudSaveStatus: Ref<'disabled' | 'idle' | 'saving' | 'saved' | 'error'> =
  ref(isCloudSaveEnabled() ? 'idle' : 'disabled')

function readStoredUpdatedAt(deckId?: string): number | null {
  // Không truyền deckId thì đọc key toàn cục cũ (chỉ dùng để khởi tạo ref
  // lastCloudSavedAt lúc module nạp, trước khi biết bài đang mở).
  const raw = Number(lsGet(deckId ? cloudUpdatedAtKey(deckId) : LS_CLOUD_UPDATED_AT))
  return Number.isFinite(raw) && raw > 0 ? raw : null
}

// Tương thích ngược 1 lần: bài đang mở chưa có key theo bài mà còn key toàn
// cục cũ thì nhận key cũ cho bài đó rồi XÓA key cũ — key cũ chỉ thuộc về 1
// bài duy nhất trước nâng cấp, các bài khác không được nhận ké file id đó.
function migrateLegacyCloudKeys(deckId: string): void {
  if (!deckId) return
  const legacyFileId = lsGet(LS_CLOUD_FILE_ID)
  const legacyUpdatedAt = lsGet(LS_CLOUD_UPDATED_AT)
  if (!legacyFileId && !legacyUpdatedAt) return
  if (legacyFileId && !lsGet(cloudFileIdKey(deckId))) {
    lsSet(cloudFileIdKey(deckId), legacyFileId)
  }
  if (legacyUpdatedAt && !lsGet(cloudUpdatedAtKey(deckId))) {
    lsSet(cloudUpdatedAtKey(deckId), legacyUpdatedAt)
  }
  lsSet(LS_CLOUD_FILE_ID, '')
  lsSet(LS_CLOUD_UPDATED_AT, '')
}

// File id trên Drive của 1 bài (mặc định bài đang mở).
export function getCloudFileId(deckId: string = getActiveDeckId()): string {
  if (!deckId) return ''
  migrateLegacyCloudKeys(deckId)
  return lsGet(cloudFileIdKey(deckId))
}

// Giờ lưu Drive của 1 bài (mặc định bài đang mở).
export function getCloudSavedAt(deckId: string = getActiveDeckId()): number | null {
  if (!deckId) return null
  migrateLegacyCloudKeys(deckId)
  return readStoredUpdatedAt(deckId)
}

// Đồng bộ 2 ref header (lastCloudSavedAt/cloudSaveStatus) + record của bài
// theo giờ lưu Drive của bài đó. decks.switchDeck gọi sau mỗi lần chuyển tab.
export function refreshCloudStatusForDeck(deckId: string): void {
  if (!deckId) return
  const savedAt = getCloudSavedAt(deckId)
  lastCloudSavedAt.value = savedAt
  cloudSaveStatus.value = isCloudSaveEnabled() ? (savedAt ? 'saved' : 'idle') : 'disabled'
  try {
    getDecksStore().setDeckCloudInfo(deckId, {
      fileId: getCloudFileId(deckId) || undefined,
      savedAt,
    })
  }
  catch {
    // Decks store chưa sẵn sàng thì bỏ qua, header vẫn đúng.
  }
}

export const lastCloudSavedAt: Ref<number | null> = ref(readStoredUpdatedAt())

export function setCloudSaveEnabled(v: boolean): void {
  lsSet(LS_CLOUD_ENABLED, v ? '1' : '0')
  cloudSaveStatus.value = v ? 'idle' : 'disabled'
}

// Nội dung đã mã hóa của bản vừa lưu/tải về, theo từng bài (so sánh để lần
// tự lưu sau không upload lại cùng nội dung).
const lastSyncedContentByDeck = new Map<string, string>()

// Hash plaintext của bản vừa lưu/tải về, theo từng bài. So sánh bằng hash
// thay cho giải mã: encrypt() dùng salt ngẫu nhiên nên 2 lần mã hóa cùng
// JSON cho chuỗi khác nhau, trước đây phải decrypt cả 2 bản (~3,4 s với
// bài ~13 MB) mới biết có đổi không — giờ chỉ cần hash JSON mới (vài chục
// ms) rồi so hash, chưa đổi thì khỏi mã hóa lẫn upload.
const lastSyncedHashByDeck = new Map<string, string>()

// Hash plaintext của bản vừa tải về từ Drive, theo từng bài — để lần tự
// lưu sau so hash mà biết chưa đổi, khỏi mã hóa/giải mã. Trước đây App.vue
// ghi nhớ bằng cách mã hóa lại toàn bộ bài vừa tải (~2,4 s với bài ~13 MB).
export function noteCloudHash(hash: string, deckId: string = getActiveDeckId()): void {
  if (deckId) lastSyncedHashByDeck.set(deckId, hash)
}

// Tên file trên Drive từ 1 tiêu đề: làm sạch ký tự cấm, rỗng thì dùng tên mặc định.
export function fileNameForTitle(title: string): string {
  const raw = String(title || '').replace(/[\\/:*?"<>|]/g, '').trim()
  return (raw || 'Bài thuyết trình') + '.pptist'
}

// Tên file trên Drive: tiêu đề đã làm sạch, rỗng thì dùng tên mặc định.
function deckFileName(): string {
  return fileNameForTitle(getSlidesStore().title)
}

// Tránh 2 bài đang mở cùng tên file trên Drive: nếu bài KHÁC đang mở đã giữ
// tên file đó (tên đã lưu thực tế, hoặc tên suy ra từ tiêu đề) thì đổi tên
// file upload thành `Tên (2).pptist`, `(3)`... cho tới khi hết trùng.
// Hạn chế: 2 bài trùng tên mở ở 2 PHIÊN trình duyệt khác nhau vẫn có thể tạo
// 2 file cùng tên trên Drive (Drive cho phép trùng tên) — chỉ chống được
// trùng trong cùng 1 phiên app.
function resolveUniqueFileName(baseName: string, deckId: string): string {
  let taken: Set<string>
  try {
    taken = new Set(
      getDecksStore().decks
        .filter(deck => deck.id !== deckId)
        .map(deck => deck.cloudFileName || fileNameForTitle(deck.title)),
    )
  }
  catch {
    taken = new Set()
  }
  if (!taken.has(baseName)) return baseName
  const stem = baseName.replace(/\.pptist$/i, '')
  let n = 2
  let candidate = `${stem} (${n}).pptist`
  while (taken.has(candidate)) {
    n++
    candidate = `${stem} (${n}).pptist`
  }
  return candidate
}

function finishSave(content: string, fileId: string, deckId: string, fileName: string, hash?: string): void {
  const now = Date.now()
  lsSet(cloudFileIdKey(deckId), fileId)
  lsSet(cloudUpdatedAtKey(deckId), String(now))
  conflictOverrideByDeck.delete(deckId)
  lastSyncedContentByDeck.set(deckId, content)
  if (hash) lastSyncedHashByDeck.set(deckId, hash)
  // Chỉ cập nhật ref header khi bài vừa lưu là bài đang mở.
  if (deckId === getActiveDeckId()) {
    lastCloudSavedAt.value = now
    cloudSaveStatus.value = 'saved'
  }
  try {
    getDecksStore().setDeckCloudInfo(deckId, { fileId, fileName, savedAt: now })
  }
  catch {
    // Decks store chưa sẵn sàng thì bỏ qua (key localStorage đã ghi đúng).
  }
}

async function driveErrorFromResponse(res: Response): Promise<DriveError> {
  let msg = `HTTP ${res.status}`
  let reason = ''
  try {
    const data = await res.json() as { error?: { message?: string, errors?: { reason?: string }[] } }
    if (data?.error?.message) msg = data.error.message
    reason = data?.error?.errors?.[0]?.reason || ''
  }
  catch {
    // Giữ nguyên mã lỗi HTTP.
  }
  if (res.status === 401) {
    invalidateDriveToken()
    return new DriveError('Phiên đăng nhập Google đã hết hạn. Hãy bấm “Ngắt kết nối” rồi kết nối lại.', 'expired')
  }
  if (res.status === 429) {
    return new DriveError('Google Drive đang giới hạn tốc độ, thử lại sau ít phút.', 'ratelimited')
  }
  if (res.status === 403) {
    if (reason === 'rateLimitExceeded' || reason === 'dailyLimitExceeded' || reason === 'userRateLimitExceeded') {
      return new DriveError('Google Drive đang giới hạn tốc độ, thử lại sau ít phút.', 'ratelimited')
    }
    if (reason === 'storageQuotaExceeded') {
      return new DriveError('Drive đã hết dung lượng, dọn bớt file rồi thử lại.', 'quota')
    }
    invalidateDriveToken()
    return new DriveError('Quyền Drive đã thay đổi, bấm Kết nối lại.', 'scopechanged')
  }
  if (res.status === 404) return new DriveError('Không tìm thấy file trên Drive.', 'notfound')
  return new DriveError('Google Drive báo lỗi: ' + msg, 'driveapi')
}

interface DriveApiOptions {
  method?: string
  body?: string
  interactive?: boolean
  timeoutMs?: number
}

// Gọi Drive API (JSON) với Authorization header, xử lý 401/403 như trên.
async function driveApiJson(path: string, options: DriveApiOptions = {}): Promise<any> {
  const timeoutMs = options.timeoutMs ?? 20000
  const token = await getDriveAccessToken(options.interactive ?? true)
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch(`${DRIVE_API_BASE}/${path}`, {
      method: options.method || 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: options.body,
      signal: controller.signal,
    })
    if (!res.ok) throw await driveErrorFromResponse(res)
    return await res.json()
  }
  catch (e) {
    if (e instanceof DriveError) throw e
    if ((e as Error)?.name === 'AbortError') throw new DriveError('Google Drive không phản hồi trong ' + Math.round(timeoutMs / 1000) + ' giây (quá thời gian chờ).', 'timeout')
    throw new DriveError('Không gọi được Google Drive. Kiểm tra mạng rồi thử lại.', 'network')
  }
  finally {
    window.clearTimeout(timer)
  }
}

// Tìm thư mục "PPTist" ở gốc Drive, chưa có thì tạo mới. Kết quả cache
// vào localStorage để lần sau khỏi tìm lại.
export async function ensureCloudFolder(interactive = true): Promise<string> {
  const cached = lsGet(LS_CLOUD_FOLDER_ID)
  if (cached) return cached
  const q = `mimeType = '${CLOUD_FOLDER_MIME}' and name = '${CLOUD_FOLDER_NAME}' and 'root' in parents and trashed = false`
  const data = await driveApiJson(`files?q=${encodeURIComponent(q)}&pageSize=1&fields=${encodeURIComponent('files(id)')}`, { interactive }) as { files?: { id?: string }[] }
  const found = data.files?.[0]?.id
  if (found) {
    lsSet(LS_CLOUD_FOLDER_ID, String(found))
    return String(found)
  }
  const created = await driveApiJson('files', {
    method: 'POST',
    interactive,
    body: JSON.stringify({ name: CLOUD_FOLDER_NAME, mimeType: CLOUD_FOLDER_MIME }),
  }) as { id?: string }
  if (!created?.id) throw new DriveError('Google Drive không tạo được thư mục lưu đám mây.', 'driveapi')
  lsSet(LS_CLOUD_FOLDER_ID, String(created.id))
  return String(created.id)
}

// Xung đột lưu Drive (lỗi 2): bản trên Drive mới hơn bản local thì không
// ghi đè im lặng. conflictOverrideByDeck ghi lại modifiedTime mà user đã
// chọn "Giữ bản này" để lần lưu sau được ghi đè đúng bản đó; autosave bị
// tạm dừng khi gặp xung đột cho tới khi user chọn hướng xử lý.
// Giới hạn: hàng đợi chỉ có tác dụng trong cùng 1 tab, 2 tab cùng bấm lưu
// đúng 1 lúc vẫn có thể đè nhau (chặn tuyệt đối cần If-Match/etag).
const conflictOverrideByDeck = new Map<string, string>()
const autosavePausedByConflict = new Set<string>()
const conflictWarnedByDeck = new Set<string>()

// Xung đột đang chờ user xử lý (lưu tay): App.vue theo dõi ref này để mở
// modal "Bản trên Drive mới hơn".
export const cloudConflict: Ref<{ deckId: string, modifiedTime: string } | null> = ref(null)

// User chọn "Giữ bản này": cho phép ghi đè đúng bản Drive đó, mở lại autosave.
export function keepLocalAfterConflict(): void {
  const conflict = cloudConflict.value
  if (!conflict) return
  conflictOverrideByDeck.set(conflict.deckId, conflict.modifiedTime)
  autosavePausedByConflict.delete(conflict.deckId)
  conflictWarnedByDeck.delete(conflict.deckId)
  cloudConflict.value = null
}

// Xóa trạng thái xung đột (vd user đã tải bản Drive về). Không có deckId
// thì xóa hết.
export function clearCloudConflict(deckId?: string): void {
  if (!deckId) {
    cloudConflict.value = null
    autosavePausedByConflict.clear()
    conflictWarnedByDeck.clear()
    return
  }
  if (cloudConflict.value?.deckId === deckId) cloudConflict.value = null
  autosavePausedByConflict.delete(deckId)
  conflictWarnedByDeck.delete(deckId)
}

// Ném DriveError code 'conflict' khi bản trên Drive mới hơn giờ lưu Drive
// gần nhất đã ghi (dung sai 5000ms). Lưu tay thì đặt cloudConflict để
// App.vue mở modal; autosave thì chỉ tạm dừng (không mở modal).
async function assertCloudNotNewer(deckId: string, interactive: boolean): Promise<void> {
  if (!deckId) return
  const meta = await getCloudFileMeta(deckId)
  if (!meta) return
  const cloudTime = Date.parse(meta.modifiedTime)
  if (Number.isNaN(cloudTime)) return
  if (conflictOverrideByDeck.get(deckId) === meta.modifiedTime) return
  const lastSaved = getCloudSavedAt(deckId) ?? 0
  if (cloudTime > lastSaved + 5000) {
    if (interactive) cloudConflict.value = { deckId, modifiedTime: meta.modifiedTime }
    else autosavePausedByConflict.add(deckId)
    throw new DriveError('Bản trên Drive mới hơn bản này.', 'conflict')
  }
}

// Upload 1 bản deck lên Drive bằng resumable upload: lần đầu POST tạo file
// mới, các lần sau PATCH đè lên file cũ. Nội dung chia chunk 8MB, mỗi chunk
// timeout riêng 120 giây; lỗi thoáng qua (timeout/mạng/giới hạn tốc độ/5xx)
// thử lại tối đa 3 lần với backoff 1s/2s, hỏi lại offset trước khi gửi tiếp.
// Dùng chung cho lưu ngay và lưu tự động im lặng.
// File .pptist bị user xóa tay trên Drive thì PATCH trả 404 — lần lưu đó
// tạo lại file mới bằng POST và trả về id mới để phía gọi lưu đè lên id cũ
// trong localStorage (qua finishSave).
const UPLOAD_CHUNK_SIZE = 8 * 1024 * 1024
const UPLOAD_CHUNK_TIMEOUT_MS = 120000
const UPLOAD_MAX_ATTEMPTS = 3

// Mã lỗi không thử lại khi upload (hết hạn/quyền/xung đột/hết dung lượng/
// không tìm thấy thì thử lại cũng vô ích).
const NON_RETRYABLE_UPLOAD_CODES = new Set(['notfound', 'conflict', 'expired', 'scopechanged', 'quota'])

const sleep = (ms: number): Promise<void> => new Promise(resolve => window.setTimeout(resolve, ms))

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs: number): Promise<Response> {
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await fetch(url, { ...init, signal: controller.signal })
  }
  finally {
    window.clearTimeout(timer)
  }
}

// 'bytes=0-8388607' -> 8388608 (offset tiếp theo cần gửi).
function parseRangeEnd(range: string | null): number {
  if (!range) return 0
  const m = /bytes=\d+-(\d+)/.exec(range)
  return m ? Number(m[1]) + 1 : 0
}

// Hỏi server đã nhận tới đâu (PUT rỗng, server trả 308 + header Range;
// đã xong thì trả 200/201 kèm id file).
async function queryUploadOffset(sessionUri: string, total: number): Promise<{ offset: number, id?: string }> {
  const res = await fetchWithTimeout(sessionUri, {
    method: 'PUT',
    headers: {
      'Content-Length': '0',
      'Content-Range': `bytes */${total}`,
    },
    body: '',
  }, UPLOAD_CHUNK_TIMEOUT_MS)
  if (res.status === 308) return { offset: parseRangeEnd(res.headers.get('Range')) }
  if (res.ok) {
    const data = await res.json() as { id?: string }
    return { offset: total, id: data?.id ? String(data.id) : undefined }
  }
  throw await driveErrorFromResponse(res)
}

// Mở phiên resumable rồi gửi từng chunk 8MB. fileId null thì tạo file mới.
async function uploadResumable(content: string, fileName: string, fileId: string | null, interactive: boolean, token: string): Promise<{ id: string }> {
  const bytes = new TextEncoder().encode(content)
  const total = bytes.byteLength
  let folderId = ''
  if (!fileId) folderId = await ensureCloudFolder(interactive)
  const metadata = fileId
    ? { name: fileName }
    : { name: fileName, mimeType: 'application/octet-stream', parents: [folderId] }
  let sessionUri = ''
  let offset = 0
  for (let attempt = 1; attempt <= UPLOAD_MAX_ATTEMPTS; attempt++) {
    try {
      if (!sessionUri) {
        const startRes = await fetchWithTimeout(
          fileId
            ? `${UPLOAD_API_BASE}/${encodeURIComponent(fileId)}?uploadType=resumable`
            : `${UPLOAD_API_BASE}?uploadType=resumable`,
          {
            method: fileId ? 'PATCH' : 'POST',
            headers: {
              Authorization: `Bearer ${token}`,
              'Content-Type': 'application/json; charset=UTF-8',
              'X-Upload-Content-Type': 'application/octet-stream',
              'X-Upload-Content-Length': String(total),
            },
            body: JSON.stringify(metadata),
          },
          UPLOAD_CHUNK_TIMEOUT_MS,
        )
        if (!startRes.ok) throw await driveErrorFromResponse(startRes)
        sessionUri = startRes.headers.get('Location') || ''
        if (!sessionUri) throw new DriveError('Google Drive không trả về phiên upload.', 'driveapi')
        offset = 0
      }
      let stalled308 = 0
      while (offset < total) {
        const end = Math.min(offset + UPLOAD_CHUNK_SIZE, total)
        const res = await fetchWithTimeout(sessionUri, {
          method: 'PUT',
          headers: {
            'Content-Length': String(end - offset),
            'Content-Range': `bytes ${offset}-${end - 1}/${total}`,
          },
          body: bytes.slice(offset, end),
        }, UPLOAD_CHUNK_TIMEOUT_MS)
        if (res.status === 308) {
          const next = parseRangeEnd(res.headers.get('Range'))
          if (next <= offset) {
            stalled308++
            if (stalled308 >= 3) throw new DriveError('Google Drive không báo tiến độ upload.', 'driveapi')
            continue
          }
          stalled308 = 0
          offset = next
          continue
        }
        if (res.ok) {
          const data = await res.json() as { id?: string }
          if (!data?.id) throw new DriveError('Google Drive không trả về ID file.', 'driveapi')
          return { id: String(data.id) }
        }
        throw await driveErrorFromResponse(res)
      }
      // Hết chunk mà chưa nhận 200/201 (chunk cuối trả 308): hỏi lại server.
      const done = await queryUploadOffset(sessionUri, total)
      if (done.id) return { id: done.id }
      if (done.offset >= total) throw new DriveError('Google Drive không trả về ID file.', 'driveapi')
      offset = done.offset
    }
    catch (e) {
      if (e instanceof DriveError && NON_RETRYABLE_UPLOAD_CODES.has(e.code)) throw e
      if (attempt >= UPLOAD_MAX_ATTEMPTS) {
        if (e instanceof DriveError) throw e
        if ((e as Error)?.name === 'AbortError') throw new DriveError('Google Drive không phản hồi trong 120 giây (quá thời gian chờ).', 'timeout')
        throw new DriveError('Không gọi được Google Drive. Kiểm tra mạng rồi thử lại.', 'network')
      }
      // Thử lại: hỏi server đã nhận tới đâu rồi gửi tiếp từ đó.
      try {
        if (sessionUri) offset = (await queryUploadOffset(sessionUri, total)).offset
      }
      catch {
        // Hỏi offset thất bại thì giữ offset cũ, gửi lại chunk đó.
      }
      await sleep(1000 * attempt)
    }
  }
  throw new DriveError('Không gọi được Google Drive. Kiểm tra mạng rồi thử lại.', 'network')
}

async function uploadDeck(content: string, fileName: string, interactive: boolean, deckId: string = getActiveDeckId()): Promise<{ id: string }> {
  const existingId = deckId ? getCloudFileId(deckId) : ''
  const token = await getDriveAccessToken(interactive)
  await assertCloudNotNewer(deckId, interactive)

  try {
    return await uploadResumable(content, fileName, existingId || null, interactive, token)
  }
  catch (e) {
    if (e instanceof DriveError && e.code === 'notfound' && existingId) {
      // File cũ không còn trên Drive: bỏ id đã lưu để lần lưu sau không
      // PATCH vào id chết nữa, rồi tạo file mới bằng POST.
      if (deckId) lsSet(cloudFileIdKey(deckId), '')
      return await uploadResumable(content, fileName, null, interactive, token)
    }
    if (e instanceof DriveError) throw e
    if ((e as Error)?.name === 'AbortError') throw new DriveError('Google Drive không phản hồi trong 120 giây (quá thời gian chờ).', 'timeout')
    throw new DriveError('Không gọi được Google Drive. Kiểm tra mạng rồi thử lại.', 'network')
  }
}

// Hàng đợi lưu theo từng bài (lỗi 1): lưu tay và autosave của cùng 1 bài
// xếp hàng nối tiếp nhau, không chạy song song đè nhau nữa. Mỗi bài có
// 1 chuỗi promise riêng; bài khác nhau vẫn lưu song song được.
const saveQueueByDeck = new Map<string, Promise<void>>()
function enqueueDriveSave(deckId: string, task: () => Promise<void>): Promise<void> {
  const prev = saveQueueByDeck.get(deckId) ?? Promise.resolve()
  const run = prev.then(task, task)
  saveQueueByDeck.set(deckId, run.catch(() => {}))
  return run
}

// Lưu ngay bản hiện tại lên Drive (người dùng bấm nút). Lỗi thì
// cloudSaveStatus = 'error' rồi throw để phía gọi hiện thông báo.
export async function saveDeckToDriveNow(interactive: boolean): Promise<void> {
  const deckId = getActiveDeckId()
  if (!deckId) {
    cloudSaveStatus.value = 'error'
    throw new DriveError('Chưa có bài nào đang mở.', 'driveapi')
  }
  return enqueueDriveSave(deckId, () => saveDeckToDriveNowInner(interactive, deckId))
}

async function saveDeckToDriveNowInner(interactive: boolean, deckId: string): Promise<void> {
  // Bài đã chuyển tab trong lúc xếp hàng thì bỏ qua: slidesStore lúc này
  // là bài khác, lưu nữa sẽ ghi nhầm nội dung sang file của bài cũ.
  if (deckId !== getActiveDeckId()) return
  cloudSaveStatus.value = 'saving'
  try {
    await getDriveAccessToken(interactive)
    const plaintext = buildSpecificFileJson(getSlidesStore().slides)
    const hash = hashPlaintext(plaintext)
    // Nội dung chưa đổi so với bản vừa lưu/tải về thì khỏi mã hóa + upload lại.
    if (lastSyncedHashByDeck.get(deckId) === hash) {
      cloudSaveStatus.value = 'saved'
      return
    }
    const content = encrypt(plaintext)
    const fileName = resolveUniqueFileName(deckFileName(), deckId)
    const { id } = await uploadDeck(content, fileName, interactive, deckId)
    finishSave(content, id, deckId, fileName, hash)
  }
  catch (e) {
    cloudSaveStatus.value = 'error'
    throw e
  }
}

let saveTimer: number | null = null
let retryTimer: number | null = null

async function runScheduledSave(): Promise<void> {
  const deckId = getActiveDeckId()
  if (!deckId) return
  // Autosave đang tạm dừng vì xung đột thì không lưu nữa.
  if (autosavePausedByConflict.has(deckId)) return
  return enqueueDriveSave(deckId, () => runScheduledSaveInner(deckId))
}

async function runScheduledSaveInner(deckId: string): Promise<void> {
  // Chỉ lưu BÀI ĐANG MỞ — nội dung lấy từ useSlidesStore như cũ (slidesStore
  // luôn là bài đang mở).
  if (deckId !== getActiveDeckId()) return
  // So sánh bằng hash plaintext TRƯỚC khi mã hóa: chưa đổi thì về ngay,
  // khỏi trả ~2,4 s mã hóa + ~3,4 s giải mã 2 bản như trước. Hash của bản
  // vừa lưu/tải về được ghi ở finishSave/noteCloudHash.
  const plaintext = buildSpecificFileJson(getSlidesStore().slides)
  const hash = hashPlaintext(plaintext)
  const lastHash = lastSyncedHashByDeck.get(deckId)
  if (lastHash && lastHash === hash) return
  const content = encrypt(plaintext)
  const lastSyncedContent = lastSyncedContentByDeck.get(deckId)
  if (!lastHash && lastSyncedContent) {
    // Chưa biết hash (bản trên Drive tải về từ trước, hoặc lưu lần đầu sau
    // khi mở app): giữ đường so sánh cũ bằng giải mã 1 lần này, rồi ghi
    // hash để các lần sau đi đường nhanh.
    try {
      if (decrypt(content) === decrypt(lastSyncedContent)) {
        lastSyncedHashByDeck.set(deckId, hash)
        return
      }
    }
    catch {
      // Giải mã bản cũ thất bại thì cứ lưu lại cho chắc.
    }
  }
  try {
    const fileName = resolveUniqueFileName(deckFileName(), deckId)
    const { id } = await uploadDeck(content, fileName, false, deckId)
    finishSave(content, id, deckId, fileName, hash)
  }
  catch (e) {
    // Lưu im lặng thất bại: chỉ đổi trạng thái + toast 1 lần + hẹn thử lại
    // sau 30 giây, không throw, không mở popup.
    cloudSaveStatus.value = 'error'
    if (e instanceof DriveError && e.code === 'conflict') {
      autosavePausedByConflict.add(deckId)
      if (!conflictWarnedByDeck.has(deckId)) {
        conflictWarnedByDeck.add(deckId)
        message.warning('Bản trên Drive mới hơn bản này — đã tạm dừng tự lưu để không ghi đè. Bấm “Lưu lên Drive ngay” để chọn giữ bản nào.')
      }
      return
    }
    message.warning('Tự lưu Drive thất bại: ' + (e instanceof Error ? e.message : 'lỗi không rõ') + ' Sẽ thử lại sau 30 giây.')
    if (retryTimer === null) {
      retryTimer = window.setTimeout(() => {
        retryTimer = null
        void runScheduledSave()
      }, 30000)
    }
  }
}

// Hẹn lưu tự động sau 10 giây kể từ lần thay đổi cuối (debounce). Trước đây
// 5 giây — với bài ảnh lớn, mỗi lần lưu tự động chặn main thread ~6 giây
// (mã hóa + giải mã + upload) nên kéo dài ra để không khựng lúc đang gõ.
// Không làm gì nếu chưa bật lưu đám mây. deckId (nếu truyền) khác bài đang
// mở thì bỏ qua — chỉ lưu bài đang mở.
export function scheduleCloudSave(deckId?: string): void {
  if (!isCloudSaveEnabled()) return
  if (deckId && deckId !== getActiveDeckId()) return
  if (saveTimer !== null) window.clearTimeout(saveTimer)
  saveTimer = window.setTimeout(() => {
    saveTimer = null
    void runScheduledSave()
  }, 10000)
}

// Lưu Drive ngay (bỏ qua debounce 10s + hẹn thử lại 30s): dùng khi đóng tab.
// Trả false khi chưa bật lưu Drive hoặc chưa có bài mở; ngược lại đã xếp
// 1 lần lưu và trả true. Lưu là bất đồng bộ nên không chờ được kết quả ở đây.
export function flushCloudSaveNow(): boolean {
  if (!isCloudSaveEnabled()) return false
  const deckId = getActiveDeckId()
  if (!deckId) return false
  if (saveTimer !== null) {
    window.clearTimeout(saveTimer)
    saveTimer = null
  }
  if (retryTimer !== null) {
    window.clearTimeout(retryTimer)
    retryTimer = null
  }
  void runScheduledSave()
  return true
}

export interface CloudDeckInfo {
  id: string
  name: string
  modifiedTime: string
}

// Liệt kê các bản .pptist trong thư mục đám mây, mới nhất trước.
// Cần auth tương tác (người dùng bấm mở dialog).
export async function listCloudDecks(): Promise<CloudDeckInfo[]> {
  const folderId = await ensureCloudFolder(true)
  // Drive query không có endsWith nên lọc ".pptist" ở phía client.
  const q = `'${folderId}' in parents and trashed = false and name contains '.pptist'`
  const data = await driveApiJson(
    `files?q=${encodeURIComponent(q)}&orderBy=${encodeURIComponent('modifiedTime desc')}&fields=${encodeURIComponent('files(id,name,modifiedTime)')}&pageSize=100`,
    { interactive: true },
  ) as { files?: { id?: string; name?: string; modifiedTime?: string }[] }
  const decks: CloudDeckInfo[] = []
  for (const f of data.files || []) {
    const name = String(f.name || '')
    if (f?.id && name.endsWith('.pptist')) {
      decks.push({ id: String(f.id), name, modifiedTime: String(f.modifiedTime || '') })
    }
  }
  return decks
}

// Tải 1 bản .pptist từ Drive về dạng Blob. Không tái dùng
// downloadTemplateFile vì nó luôn ensureDriveAuth(true) sẽ mở popup —
// đường im lặng lúc mở app không được mở popup.
export async function downloadCloudDeck(fileId: string, interactive = false): Promise<Blob> {
  const token = await getDriveAccessToken(interactive)
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), 60000)
  try {
    const res = await fetch(`${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?alt=media`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: controller.signal,
    })
    if (!res.ok) throw await driveErrorFromResponse(res)
    return await res.blob()
  }
  catch (e) {
    if (e instanceof DriveError) throw e
    if ((e as Error)?.name === 'AbortError') throw new DriveError('Tải file từ Drive quá 60 giây nên đã dừng (quá thời gian chờ).', 'timeout')
    throw new DriveError('Không gọi được Google Drive khi tải file. Kiểm tra mạng rồi thử lại.', 'network')
  }
  finally {
    window.clearTimeout(timer)
  }
}

// Thời gian sửa lần cuối của file đám mây đã lưu của 1 bài (mặc định bài
// đang mở), để so sánh với bản local. Trả null nếu chưa có file đã lưu hoặc
// lỗi (không throw).
export async function getCloudFileMeta(deckId?: string): Promise<{ modifiedTime: string } | null> {
  const fileId = getCloudFileId(deckId)
  if (!fileId) return null
  try {
    const data = await driveApiJson(`files/${encodeURIComponent(fileId)}?fields=${encodeURIComponent('modifiedTime')}`, { interactive: false }) as { modifiedTime?: string }
    return data?.modifiedTime ? { modifiedTime: String(data.modifiedTime) } : null
  }
  catch {
    return null
  }
}
