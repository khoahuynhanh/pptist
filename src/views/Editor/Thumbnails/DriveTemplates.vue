<template>
  <div class="drive-templates">
    <div class="status-row">
      <div class="status-text">
        <template v-if="connected">
          <span class="dot" />Đã kết nối<span v-if="accountEmail"> — {{ accountEmail }}</span><span class="saved-tag" v-if="accountSaved"> · Đã lưu</span>
        </template>
        <template v-else>Chưa kết nối Google Drive</template>
      </div>
      <Button v-if="!connected" type="primary" size="small" @click="connect" :disabled="connecting">{{ connecting ? 'Đang kết nối...' : 'Kết nối Google Drive' }}</Button>
      <div v-else class="status-actions">
        <Button size="small" @click="saveAccount">Lưu tài khoản</Button>
        <Button size="small" @click="disconnect">Ngắt kết nối</Button>
      </div>
    </div>

    <template v-if="connected">
      <div class="folder-row">
        <Input v-model:value="folderId" placeholder="ID thư mục mẫu trên Drive" @enter="applyFolder" />
        <Button type="primary" size="small" @click="applyFolder" :disabled="loadingFiles">Áp dụng</Button>
        <Button size="small" @click="loadFiles" :disabled="loadingFiles">Tải lại</Button>
      </div>
      <div class="folder-name" v-if="folderName">Thư mục: {{ folderName }}</div>
      <div class="file-list" v-loading="{ state: loadingFiles, text: 'Đang tải...' }">
        <div class="empty" v-if="!loadingFiles && !files.length">Không có file .pptx nào trong thư mục này.</div>
        <div class="file-item" v-for="file in files" :key="file.id" @click="importFile(file)">
          <div class="file-name">{{ file.name }}</div>
          <div class="file-meta">
            <span>{{ formatDate(file.modifiedTime) }}</span>
            <span class="importing" v-if="importingId === file.id">Đang nhập...</span>
          </div>
        </div>
      </div>
    </template>
    <div class="hint" v-else>
      Kết nối để lấy mẫu .pptx từ thư mục Google Drive của bạn. Bấm vào 1 mẫu để tải về và chèn thêm vào cuối bài hiện tại (không xóa slide đang có).
    </div>

    <div class="error" v-if="error">{{ error }}</div>

    <div class="client-row">
      <span class="client-label">Client ID:</span>
      <Input v-model:value="clientId" @change="saveClientId" />
    </div>
  </div>
</template>

<script lang="ts" setup>
import { ref, onMounted, watch } from 'vue'
import message from '@/utils/message'
import useImport from '@/hooks/useImport'
import {
  getDriveClientId,
  saveDriveClientId,
  getTemplateFolderId,
  saveTemplateFolderId,
  getConnectedAccountEmail,
  ensureDriveAuth,
  clearDriveConnection,
  driveConnected,
  driveAccountEmail,
  saveDriveAccount,
  driveAccountSaved,
  listTemplateFiles,
  downloadTemplateFile,
  DriveError,
  type DriveTemplateFile,
} from '@/services/googleDrive'

import Button from '@/components/Button.vue'
import Input from '@/components/Input.vue'

const { importPPTXFile, exporting } = useImport()

const clientId = ref(getDriveClientId())
const folderId = ref(getTemplateFolderId())
const folderName = ref('')
// Trạng thái kết nối dùng chung với menu ☰ (googleDrive.ts): ngắt kết nối ở
// menu thì panel cũng tự hiện "Chưa kết nối" và ngược lại.
const connected = driveConnected
const accountEmail = driveAccountEmail
const accountSaved = driveAccountSaved
const connecting = ref(false)
const loadingFiles = ref(false)
const files = ref<DriveTemplateFile[]>([])
const importingId = ref('')
const error = ref('')

// Nhập PPTX xong (thành công hay lỗi) thì bỏ trạng thái "Đang nhập..." ở dòng file.
watch(exporting, value => {
  if (!value) importingId.value = ''
})

// Kết nối từ chỗ khác (vd bật "Tự lưu lên Drive" ở menu ☰ xin quyền xong)
// thì panel cũng nạp lại danh sách mẫu. Guard loadingFiles để không gọi
// trùng với loadFiles() mà connect()/onMounted đã chạy ngay sau đó.
watch(connected, value => {
  if (value && !files.value.length && !loadingFiles.value) void loadFiles()
})

const saveClientId = () => {
  saveDriveClientId(clientId.value)
}

const loadFiles = async () => {
  if (!connected.value) return
  error.value = ''
  loadingFiles.value = true
  try {
    const ret = await listTemplateFiles(folderId.value.trim())
    folderName.value = ret.folderName
    files.value = ret.files
  }
  catch (e) {
    error.value = e instanceof Error ? e.message : 'Không tải được danh sách mẫu.'
    if (e instanceof DriveError && e.code === 'expired') connected.value = false
  }
  finally {
    loadingFiles.value = false
  }
}

const connect = async () => {
  error.value = ''
  connecting.value = true
  // Lưới an toàn: nút không bao giờ được kẹt ở "Đang kết nối..." — quá 65 giây
  // mà luồng xin token chưa xong thì tự trả nút về trạng thái bấm được.
  const stuckGuard = window.setTimeout(() => {
    connecting.value = false
  }, 65000)
  try {
    saveDriveClientId(clientId.value)
    const ok = await ensureDriveAuth(true)
    if (!ok) throw new DriveError('Không cấp được quyền truy cập Drive.', 'authfail')
    connected.value = true
    accountEmail.value = getConnectedAccountEmail()
    await loadFiles()
  }
  catch (e) {
    error.value = e instanceof Error ? e.message : 'Kết nối Google Drive thất bại.'
    message.error(error.value)
  }
  finally {
    window.clearTimeout(stuckGuard)
    connecting.value = false
  }
}

const disconnect = () => {
  // clearDriveConnection() đã lật state dùng chung (connected/accountEmail)
  // nên cả panel lẫn menu ☰ tự cập nhật theo.
  clearDriveConnection()
  files.value = []
  folderName.value = ''
  error.value = ''
  message.info('Đã ngắt kết nối Google Drive.')
}

const saveAccount = () => {
  const record = saveDriveAccount()
  if (record) message.success(`Đã lưu tài khoản Drive: ${record.email}`)
  else message.error('Chưa có tài khoản Drive nào để lưu.')
}

const applyFolder = async () => {
  const id = folderId.value.trim()
  if (!id) {
    error.value = 'Hãy nhập ID thư mục mẫu trên Drive.'
    return
  }
  saveTemplateFolderId(id)
  await loadFiles()
}

const importFile = async (file: DriveTemplateFile) => {
  if (importingId.value) return
  error.value = ''
  importingId.value = file.id
  try {
    const blob = await downloadTemplateFile(file.id)
    const pptxFile = new File([blob], file.name, { type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' })
    importPPTXFile([pptxFile])
  }
  catch (e) {
    importingId.value = ''
    error.value = e instanceof Error ? e.message : 'Tải mẫu thất bại.'
    message.error(error.value)
  }
}

const formatDate = (iso: string) => {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' }) + ' ' + d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })
}

onMounted(async () => {
  // Đã kết nối trước đó thì thử xin token im lặng để hiện sẵn danh sách mẫu.
  try {
    const ok = await ensureDriveAuth(false)
    if (ok) {
      connected.value = true
      accountEmail.value = getConnectedAccountEmail()
      await loadFiles()
    }
  }
  catch {
    // Im lặng thất bại thì để user bấm Kết nối.
  }
})
</script>

<style lang="scss" scoped>
.drive-templates {
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  font-size: 13px;
}
.status-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 10px;

  .status-text {
    display: flex;
    align-items: center;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background-color: #52c41a;
    margin-right: 6px;
    flex-shrink: 0;
  }

  .saved-tag {
    flex-shrink: 0;
    color: #52c41a;
    margin-left: 2px;
  }
}
.status-actions {
  display: flex;
  gap: 6px;
  flex-shrink: 0;
}
.folder-row {
  display: flex;
  align-items: center;
  margin-bottom: 8px;

  .input {
    flex: 1;
    min-width: 0;
    margin-right: 6px;
  }

  .button + .button {
    margin-left: 6px;
  }
}
.folder-name {
  font-size: 12px;
  color: #888;
  margin-bottom: 8px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.file-list {
  flex: 1;
  overflow: auto;
  border: 1px solid $borderColor;
  border-radius: $borderRadius;
  margin-bottom: 10px;

  .empty {
    padding: 20px 10px;
    text-align: center;
    color: #888;
    font-size: 12px;
  }
}
.file-item {
  padding: 8px 10px;
  cursor: pointer;

  & + .file-item {
    border-top: 1px solid $borderColor;
  }

  &:hover {
    background-color: #f5f5f5;
  }

  .file-name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .file-meta {
    font-size: 12px;
    color: #888;
    margin-top: 2px;
  }

  .importing {
    color: $themeColor;
    margin-left: 6px;
  }
}
.hint {
  flex: 1;
  font-size: 12px;
  color: #888;
  line-height: 1.8;
  margin-bottom: 10px;
}
.error {
  font-size: 12px;
  color: #d14424;
  line-height: 1.6;
  margin-bottom: 10px;
}
.client-row {
  display: flex;
  align-items: center;

  .client-label {
    font-size: 12px;
    color: #888;
    margin-right: 6px;
    flex-shrink: 0;
  }

  .input {
    flex: 1;
    min-width: 0;
    font-size: 12px;
  }
}
</style>
