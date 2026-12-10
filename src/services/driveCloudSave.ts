import { ref, type Ref } from 'vue'
import { getActivePinia } from 'pinia'
import { useSlidesStore, useDecksStore } from '@/store'
import { buildSpecificFileJson, hashPlaintext } from '@/utils/specificFile'
import { decrypt, encrypt } from '@/utils/crypto'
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
  try {
    const data = await res.json() as { error?: { message?: string } }
    if (data?.error?.message) msg = data.error.message
  }
  catch {
    // Giữ nguyên mã lỗi HTTP.
  }
  if (res.status === 401) {
    invalidateDriveToken()
    return new DriveError('Phiên đăng nhập Google đã hết hạn. Hãy bấm “Ngắt kết nối” rồi kết nối lại.', 'expired')
  }
  if (res.status === 403) {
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

// Upload 1 bản deck lên Drive: lần đầu POST tạo file mới, các lần sau PATCH
// đè lên file cũ. Dùng chung cho lưu ngay và lưu tự động im lặng.
// File .pptist bị user xóa tay trên Drive thì PATCH trả 404 — lần lưu đó
// tạo lại file mới bằng POST (chỉ thử lại 1 lần) và trả về id mới để phía
// gọi lưu đè lên id cũ trong localStorage (qua finishSave).
async function uploadDeck(content: string, fileName: string, interactive: boolean, deckId: string = getActiveDeckId()): Promise<{ id: string }> {
  const existingId = deckId ? getCloudFileId(deckId) : ''
  const token = await getDriveAccessToken(interactive)

  const doUpload = async (fileId: string | null): Promise<Response> => {
    let folderId = ''
    if (!fileId) folderId = await ensureCloudFolder(interactive)
    const boundary = 'pptist-cloud-' + Math.random().toString(36).slice(2)
    const metadata = fileId
      ? { name: fileName }
      : { name: fileName, mimeType: 'application/octet-stream', parents: [folderId] }
    const body = [
      `--${boundary}`,
      'Content-Type: application/json; charset=UTF-8',
      '',
      JSON.stringify(metadata),
      `--${boundary}`,
      'Content-Type: application/octet-stream',
      '',
      content,
      `--${boundary}--`,
      '',
    ].join('\r\n')
    const url = fileId
      ? `${UPLOAD_API_BASE}/${encodeURIComponent(fileId)}?uploadType=multipart`
      : `${UPLOAD_API_BASE}?uploadType=multipart`
    const controller = new AbortController()
    const timer = window.setTimeout(() => controller.abort(), 20000)
    try {
      return await fetch(url, {
        method: fileId ? 'PATCH' : 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': `multipart/related; boundary=${boundary}`,
        },
        body,
        signal: controller.signal,
      })
    }
    finally {
      window.clearTimeout(timer)
    }
  }

  try {
    let res = await doUpload(existingId || null)
    if (!res.ok && res.status === 404 && existingId) {
      // File cũ không còn trên Drive: bỏ id đã lưu để lần lưu sau không
      // PATCH vào id chết nữa, rồi tạo file mới bằng POST.
      if (deckId) lsSet(cloudFileIdKey(deckId), '')
      res = await doUpload(null)
    }
    if (!res.ok) throw await driveErrorFromResponse(res)
    const data = await res.json() as { id?: string }
    if (!data?.id) throw new DriveError('Google Drive không trả về ID file.', 'driveapi')
    return { id: String(data.id) }
  }
  catch (e) {
    if (e instanceof DriveError) throw e
    if ((e as Error)?.name === 'AbortError') throw new DriveError('Google Drive không phản hồi trong 20 giây (quá thời gian chờ).', 'timeout')
    throw new DriveError('Không gọi được Google Drive. Kiểm tra mạng rồi thử lại.', 'network')
  }
}

// Lưu ngay bản hiện tại lên Drive (người dùng bấm nút). Lỗi thì
// cloudSaveStatus = 'error' rồi throw để phía gọi hiện thông báo.
export async function saveDeckToDriveNow(interactive: boolean): Promise<void> {
  cloudSaveStatus.value = 'saving'
  try {
    const deckId = getActiveDeckId()
    if (!deckId) throw new DriveError('Chưa có bài nào đang mở.', 'driveapi')
    await getDriveAccessToken(interactive)
    const plaintext = buildSpecificFileJson(getSlidesStore().slides)
    const hash = hashPlaintext(plaintext)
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

async function runScheduledSave(): Promise<void> {
  // Chỉ lưu BÀI ĐANG MỞ — nội dung lấy từ useSlidesStore như cũ (slidesStore
  // luôn là bài đang mở).
  const deckId = getActiveDeckId()
  if (!deckId) return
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
  catch {
    // Lưu im lặng thất bại: chỉ đổi trạng thái, không throw, không toast,
    // không mở popup.
    cloudSaveStatus.value = 'error'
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
