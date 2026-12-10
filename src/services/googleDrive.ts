// Mẫu từ Google Drive: đăng nhập bằng Google Identity Services (GIS) rồi
// liệt kê / tải file .pptx trong thư mục mẫu trên Drive.
// Xin quyền ĐỌC Drive (drive.readonly, cho tính năng mẫu) + TẠO FILE trên
// Drive (drive.file, cho tính năng lưu đám mây). Access token chỉ giữ trong
// bộ nhớ, hết hạn thì xin lại khi user thao tác tiếp — không dùng refresh token.
// Client ID là định danh công khai của OAuth client "PPT Workflow" nên ghi sẵn
// trong code được; không có secret nào khác.

import { ref } from 'vue'

export interface DriveTemplateFile {
  id: string
  name: string
  mimeType: string
  modifiedTime: string
}

export interface DriveFolderTemplates {
  folderName: string
  files: DriveTemplateFile[]
}

export interface SavedDriveAccount {
  email: string
  folderId: string
  savedAt: string
}

export const DEFAULT_TEMPLATE_FOLDER_ID = '1rlhH1bkxC7ZbvfpUFCGl5i1yni0barhm'

const GOOGLE_CLIENT_ID_DEFAULT = '275489509262-ujiomnu8fd2ci6oerj4bb81bj24rfb3o.apps.googleusercontent.com'
const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.readonly https://www.googleapis.com/auth/drive.file'
export const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3'
const GIS_SCRIPT_URL = 'https://accounts.google.com/gsi/client'

const LS_CLIENT_ID = 'pptist_drive_client_id'
const LS_FOLDER_ID = 'pptist_drive_folder_id'
const LS_ACCOUNT_HINT = 'pptist_drive_account_hint'
// Bản lưu tường minh bằng nút "Lưu tài khoản" (khác hint email tự lưu âm thầm
// khi cấp token): JSON { email, folderId, savedAt }.
const LS_SAVED_ACCOUNT = 'pptist_drive_saved_account'

const PPTX_MIME = 'application/vnd.openxmlformats-officedocument.presentationml.presentation'

interface TokenResponse {
  access_token?: string
  expires_in?: number | string
  error?: string
  error_description?: string
}

interface TokenError {
  type?: string
  message?: string
}

interface TokenClient {
  requestAccessToken: (options?: { prompt?: string; hint?: string }) => void
}

interface GoogleOAuth2 {
  initTokenClient: (config: {
    client_id: string
    scope: string
    callback: (resp: TokenResponse) => void
    error_callback: (err: TokenError) => void
  }) => TokenClient
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        oauth2?: GoogleOAuth2
      }
    }
  }
}

export class DriveError extends Error {
  code: string
  constructor(message: string, code = '') {
    super(message)
    this.name = 'DriveError'
    this.code = code
  }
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
    // Bộ nhớ trình duyệt không ghi được thì bỏ qua, lần sau nhập lại.
  }
}

export function getDriveClientId(): string {
  return lsGet(LS_CLIENT_ID) || GOOGLE_CLIENT_ID_DEFAULT
}

export function saveDriveClientId(id: string) {
  lsSet(LS_CLIENT_ID, id.trim())
}

export function getTemplateFolderId(): string {
  return lsGet(LS_FOLDER_ID) || DEFAULT_TEMPLATE_FOLDER_ID
}

export function saveTemplateFolderId(id: string) {
  lsSet(LS_FOLDER_ID, id.trim())
}

export function getConnectedAccountEmail(): string {
  return lsGet(LS_ACCOUNT_HINT)
}

// Bản lưu tường minh bằng nút "Lưu tài khoản": đọc/ghi key riêng
// pptist_drive_saved_account (JSON { email, folderId, savedAt }).
export function getSavedDriveAccount(): SavedDriveAccount | null {
  try {
    const raw = window.localStorage.getItem(LS_SAVED_ACCOUNT)
    if (!raw) return null
    const data = JSON.parse(raw) as Partial<SavedDriveAccount>
    if (!data || typeof data.email !== 'string' || !data.email) return null
    return {
      email: data.email,
      folderId: typeof data.folderId === 'string' ? data.folderId : '',
      savedAt: typeof data.savedAt === 'string' ? data.savedAt : '',
    }
  }
  catch {
    return null
  }
}

// Lưu tường minh tài khoản Drive đang kết nối (email + ID thư mục mẫu đang
// dùng). Trả về bản lưu, hoặc null khi chưa có tài khoản nào để lưu (hay
// trình duyệt không ghi được localStorage).
export function saveDriveAccount(): SavedDriveAccount | null {
  const email = driveAccountEmail.value || lsGet(LS_ACCOUNT_HINT)
  if (!email) return null
  const record: SavedDriveAccount = {
    email,
    folderId: getTemplateFolderId(),
    savedAt: new Date().toISOString(),
  }
  try {
    window.localStorage.setItem(LS_SAVED_ACCOUNT, JSON.stringify(record))
  }
  catch {
    return null
  }
  driveAccountSaved.value = true
  return record
}

export function clearSavedDriveAccount() {
  try {
    window.localStorage.removeItem(LS_SAVED_ACCOUNT)
  }
  catch {
    // Bộ nhớ trình duyệt không ghi được thì bỏ qua.
  }
  driveAccountSaved.value = false
}

// Đồng bộ cờ "đã lưu" với bản lưu + email đang kết nối: chỉ true khi bản lưu
// khớp đúng email hiện tại (đổi sang tài khoản khác mà chưa bấm Lưu thì false).
function refreshSavedState() {
  const saved = getSavedDriveAccount()
  driveAccountSaved.value = !!saved && !!driveAccountEmail.value && saved.email === driveAccountEmail.value
}

// Trạng thái kết nối Drive dùng chung cho panel kho mẫu + menu ☰: trước đây
// DriveTemplates giữ ref riêng nên ngắt kết nối ở chỗ khác thì panel không
// biết (2 nơi lệch nhau). Mọi chỗ đổi trạng thái kết nối đều cập nhật 2 ref
// này (xem clearDriveConnection / callback cấp token / invalidateDriveToken).
export const driveConnected = ref(false)
export const driveAccountEmail = ref(lsGet(LS_ACCOUNT_HINT))
// Tài khoản đã lưu tường minh bằng nút "Lưu tài khoản" (khác hint email tự
// lưu âm thầm khi cấp token). Panel kho mẫu hiện "· Đã lưu" theo ref này.
export const driveAccountSaved = ref(false)

// Khởi tạo từ bản lưu cũ khi mở lại app: khớp email hint thì coi là đã lưu.
refreshSavedState()

export function clearDriveConnection() {
  accessToken = ''
  tokenExpiresAt = 0
  lsSet(LS_ACCOUNT_HINT, '')
  clearSavedDriveAccount()
  driveConnected.value = false
  driveAccountEmail.value = ''
}

let accessToken = ''
let tokenExpiresAt = 0
let tokenClient: TokenClient | null = null
let tokenClientFor = ''

function tokenValid(): boolean {
  return !!accessToken && tokenExpiresAt > Date.now() + 30000
}

export function hasDriveToken(): boolean {
  return tokenValid()
}

// Xóa token trong bộ nhớ (khi Drive báo 401/403). Giữ nguyên account hint
// để lần xin token sau Google bỏ qua bảng chọn tài khoản.
export function invalidateDriveToken(): void {
  accessToken = ''
  tokenExpiresAt = 0
  driveConnected.value = false
}

let gisPromise: Promise<boolean> | null = null

// Nạp thư viện GIS nếu trang chưa có (thẻ script trong index.html nạp sẵn,
// đây là đường dự phòng khi tải lần đầu thất bại).
function ensureGis(): Promise<boolean> {
  if (window.google?.accounts?.oauth2) return Promise.resolve(true)
  if (gisPromise) return gisPromise
  gisPromise = new Promise<boolean>(resolve => {
    const script = document.createElement('script')
    script.src = GIS_SCRIPT_URL
    script.async = true
    script.defer = true
    const timer = window.setTimeout(() => {
      gisPromise = null
      resolve(false)
    }, 12000)
    script.onload = () => {
      window.clearTimeout(timer)
      const ok = !!window.google?.accounts?.oauth2
      if (!ok) gisPromise = null
      resolve(ok)
    }
    script.onerror = () => {
      window.clearTimeout(timer)
      gisPromise = null
      resolve(false)
    }
    document.head.appendChild(script)
  })
  return gisPromise
}

interface PendingToken {
  promise: Promise<string>
  resolve: (token: string) => void
  reject: (err: Error) => void
  timer: number | null
}

let pendingToken: PendingToken | null = null

function settleToken(err: Error | null, token = '') {
  const p = pendingToken
  if (!p) return
  pendingToken = null
  if (p.timer !== null) window.clearTimeout(p.timer)
  if (err) p.reject(err)
  else p.resolve(token)
}

function gisErrorToMessage(err: TokenError): DriveError {
  const type = err?.type || ''
  if (type === 'popup_failed_to_open') {
    return new DriveError('Không mở được cửa sổ đăng nhập Google. Bấm lại nút vừa rồi để đăng nhập — nếu vẫn không mở được thì trình duyệt đang chặn popup cho trang này, hãy cho phép popup rồi bấm lại.', 'popupblocked')
  }
  if (type === 'popup_closed_by_user') {
    return new DriveError('Bạn đã đóng cửa sổ đăng nhập — bấm Kết nối để thử lại.', 'popupclosed')
  }
  if (type === 'access_denied') {
    return new DriveError('Bạn đã từ chối cấp quyền truy cập Drive. Cần cho phép quyền đọc Drive và tạo file trên Drive thì app mới dùng được mẫu và lưu đám mây.', 'accessdenied')
  }
  return new DriveError('Cấp quyền Google thất bại: ' + (err?.message || 'lỗi không xác định từ Google Identity Services') + '.', 'authfail')
}

async function requestToken(interactive: boolean) {
  try {
    const ok = await ensureGis()
    if (!ok) throw new DriveError('Chưa tải được thư viện Google Identity Services (cần kết nối mạng).', 'gisload')
    const clientId = getDriveClientId()
    if (!clientId) throw new DriveError('Chưa nhập Google OAuth Client ID.', 'noclientid')
    const oauth2 = window.google?.accounts?.oauth2
    if (!oauth2) throw new DriveError('Chưa tải được thư viện Google Identity Services (cần kết nối mạng).', 'gisload')

    if (!tokenClient || tokenClientFor !== clientId + '|' + DRIVE_SCOPE) {
      tokenClientFor = clientId + '|' + DRIVE_SCOPE
      tokenClient = oauth2.initTokenClient({
        client_id: clientId,
        scope: DRIVE_SCOPE,
        callback: resp => {
          if (resp && resp.access_token) {
            accessToken = resp.access_token
            tokenExpiresAt = Date.now() + (Number(resp.expires_in) || 3600) * 1000
            driveConnected.value = true
            settleToken(null, accessToken)
            void rememberAccountHint()
          }
          else {
            settleToken(new DriveError('Google không cấp được quyền truy cập Drive' + (resp?.error ? ' — Google báo lỗi: ' + resp.error : '') + '. Kiểm tra lại Client ID và quyền của tài khoản.', 'authfail'))
          }
        },
        error_callback: err => settleToken(gisErrorToMessage(err)),
      })
    }

    if (pendingToken) {
      pendingToken.timer = window.setTimeout(() => {
        settleToken(new DriveError(interactive
          ? 'Quá 60 giây mà Google chưa cấp quyền xong — bấm Kết nối để thử lại.'
          : 'Xin lại quyền Google im lặng quá thời gian chờ — phiên đăng nhập Google có thể đã hết.', 'authtimeout'))
      }, interactive ? 60000 : 20000)
    }

    const opts: { prompt?: string; hint?: string } = { prompt: interactive ? '' : 'none' }
    const hint = lsGet(LS_ACCOUNT_HINT)
    if (hint) opts.hint = hint
    tokenClient.requestAccessToken(opts)
  }
  catch (e) {
    settleToken(e instanceof Error ? e : new DriveError('Cấp quyền Google thất bại.', 'authfail'))
  }
}

function getAccessToken(interactive: boolean): Promise<string> {
  if (pendingToken) return pendingToken.promise
  let resolveFn!: (token: string) => void
  let rejectFn!: (err: Error) => void
  const promise = new Promise<string>((resolve, reject) => {
    resolveFn = resolve
    rejectFn = reject
  })
  pendingToken = { promise, resolve: resolveFn, reject: rejectFn, timer: null }
  void requestToken(interactive)
  return promise
}

// Đảm bảo có token còn hạn: interactive = true thì mở popup đăng nhập ngay;
// interactive = false (lưu tự động) thì chỉ thử im lặng, không mở popup.
export async function ensureDriveAuth(interactive: boolean): Promise<boolean> {
  if (tokenValid()) return true
  if (interactive) {
    await getAccessToken(true)
    return tokenValid()
  }
  try {
    await getAccessToken(false)
  }
  catch {
    // Im lặng không lấy lại được token thì thôi, không mở popup.
  }
  return tokenValid()
}

// Lấy access token còn hạn: interactive = true thì mở popup đăng nhập ngay;
// interactive = false (lưu tự động) thì chỉ thử im lặng, không mở popup.
// Dùng cho module lưu đám mây.
export async function getDriveAccessToken(interactive: boolean): Promise<string> {
  const ok = await ensureDriveAuth(interactive)
  if (!ok || !accessToken) throw new DriveError('Chưa có quyền truy cập Drive.', 'noauth')
  return accessToken
}

let hintFetching = false

// Lấy email tài khoản vừa cấp quyền (qua Drive API about) để lần xin token sau
// truyền hint cho Google: có hint thì Google bỏ qua bảng chọn tài khoản.
function rememberAccountHint(): Promise<void> {
  if (hintFetching || !accessToken) return Promise.resolve()
  hintFetching = true
  return fetch(`${DRIVE_API_BASE}/about?fields=user`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  })
    .then(res => (res.ok ? res.json() as Promise<{ user?: { emailAddress?: string } }> : null))
    .then(data => {
      hintFetching = false
      const email = data?.user?.emailAddress?.trim() || ''
      if (email) {
        lsSet(LS_ACCOUNT_HINT, email)
        driveAccountEmail.value = email
        refreshSavedState()
      }
    })
    .catch(() => {
      hintFetching = false
    })
}

async function driveFetchJson(path: string, timeoutMs = 20000): Promise<any> {
  await ensureDriveAuth(true)
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch(`${DRIVE_API_BASE}/${path}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: controller.signal,
    })
    if (!res.ok) {
      let msg = `HTTP ${res.status}`
      try {
        const data = await res.json() as { error?: { message?: string } }
        if (data?.error?.message) msg = data.error.message
      }
      catch {
        // Giữ nguyên mã lỗi HTTP.
      }
      if (res.status === 401) {
        accessToken = ''
        tokenExpiresAt = 0
        driveConnected.value = false
        throw new DriveError('Phiên đăng nhập Google đã hết hạn. Hãy bấm “Ngắt kết nối” rồi kết nối lại.', 'expired')
      }
      if (res.status === 403) throw new DriveError('Tài khoản này không có quyền xem thư mục mẫu. Kiểm tra lại ID thư mục hoặc quyền chia sẻ. (Google báo: ' + msg + ')', 'forbidden')
      if (res.status === 404) throw new DriveError('Không tìm thấy thư mục mẫu (sai ID hoặc thư mục đã bị xóa).', 'notfound')
      throw new DriveError('Google Drive báo lỗi: ' + msg, 'driveapi')
    }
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

// Liệt kê file .pptx trong thư mục mẫu (kèm tên thư mục để hiển thị).
export async function listTemplateFiles(folderId: string): Promise<DriveFolderTemplates> {
  const folder = await driveFetchJson(`files/${encodeURIComponent(folderId)}?fields=${encodeURIComponent('id,name')}`) as { id?: string; name?: string }
  const files: DriveTemplateFile[] = []
  let pageToken = ''
  do {
    const q = `'${folderId}' in parents and trashed = false and mimeType = '${PPTX_MIME}'`
    const url = `files?q=${encodeURIComponent(q)}&pageSize=100&orderBy=${encodeURIComponent('name')}&fields=${encodeURIComponent('files(id,name,mimeType,modifiedTime),nextPageToken')}` + (pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : '')
    const data = await driveFetchJson(url) as { files?: DriveTemplateFile[]; nextPageToken?: string }
    for (const f of data.files || []) {
      if (f && f.id) {
        files.push({
          id: String(f.id),
          name: String(f.name || ''),
          mimeType: String(f.mimeType || ''),
          modifiedTime: String(f.modifiedTime || ''),
        })
      }
    }
    pageToken = data.nextPageToken || ''
  } while (pageToken)
  return { folderName: folder?.name || 'Thư mục Drive', files }
}

// Tải nội dung 1 file mẫu (files.get alt=media), giới hạn chờ 60 giây.
export async function downloadTemplateFile(fileId: string): Promise<Blob> {
  await ensureDriveAuth(true)
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), 60000)
  try {
    const res = await fetch(`${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?alt=media`, {
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: controller.signal,
    })
    if (!res.ok) {
      if (res.status === 401) {
        accessToken = ''
        tokenExpiresAt = 0
        driveConnected.value = false
        throw new DriveError('Phiên đăng nhập Google đã hết hạn. Hãy bấm “Ngắt kết nối” rồi kết nối lại.', 'expired')
      }
      throw new DriveError(`Tải file từ Drive báo lỗi: HTTP ${res.status}.`, 'download')
    }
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
