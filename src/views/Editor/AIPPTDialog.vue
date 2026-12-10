<template>
  <div class="aippt-dialog">
    <div class="header">
      <span class="title">AIPPT</span>
      <span class="subtite" v-if="step === 'outline'">Bước 2/2 — Xem và sửa dàn ý bên dưới, rồi bấm Tạo PPT</span>
    </div>
    
    <template v-if="step === 'setup'">
      <div class="mode-switch">
        <Button size="small" :type="inputMode === 'topic' ? 'primary' : 'default'" @click="inputMode = 'topic'">Nhập chủ đề</Button>
        <Button size="small" :type="inputMode === 'longtext' ? 'primary' : 'default'" @click="inputMode = 'longtext'">Dán văn bản dài</Button>
      </div>
      <Input class="input" 
        v-if="inputMode === 'topic'"
        ref="inputRef"
        v-model:value="keyword" 
        :maxlength="50" 
        placeholder="Nhập chủ đề PPT, VD: Lập kế hoạch nghề nghiệp cho sinh viên" 
        @enter="createOutline()"
      >
        <template #suffix>
          <span class="count">{{ keyword.length }} / 50</span>
          <div class="submit" type="primary" @click="createOutline()"><i-icon-park-outline:send class="icon" /> Tạo bằng AI</div>
        </template>
      </Input>
      <template v-else>
        <TextArea
          class="longtext-input"
          v-model:value="longText"
          :rows="8"
          placeholder="Dán văn bản dài vào đây (bài viết, tài liệu, ghi chú...) — AI sẽ rút thành dàn ý rồi tạo slide"
        />
        <div class="longtext-btns">
          <Button type="primary" @click="createOutline()">Tạo dàn ý từ văn bản</Button>
        </div>
      </template>
    </template>
    <div class="preview" v-if="step === 'outline'">
      <template v-if="outlineCreating">
        <pre ref="outlineRef">{{ outline }}</pre>
        <div class="outline-hint">AI đang viết dàn ý — xong bạn sửa ngay tại đây, không cần mở chỗ khác</div>
      </template>
      <div v-else>
        <div class="outline-head">
          <span class="outline-title">Dàn ý</span>
          <span class="outline-hint">Bấm vào một dòng để sửa ngay tại đây, chuột phải để thêm/xóa mục</span>
        </div>
        <div class="outline-view">
          <OutlineEditor v-model:value="outline" />
        </div>
      </div>
      <div class="btns" v-if="!outlineCreating">
        <Button class="btn" type="primary" @click="createPPT()">Tạo PPT từ dàn ý này</Button>
        <Button class="btn" title="Tải lên tệp mẫu định dạng .pptist hoặc .pptx" @click="uploadLocalTemplate()">Dùng mẫu trên máy</Button>
        <Button class="btn" @click="outline = ''; step = 'setup'">Quay lại tạo lại</Button>
      </div>
    </div>

    <FullscreenSpin :loading="loading" tip="AI đang tạo, vui lòng chờ ..." />
  </div>
</template>

<script lang="ts" setup>
import { ref, onMounted, useTemplateRef } from 'vue'
import { jsonrepair } from 'jsonrepair'
import api, { getGeminiApiKey } from '@/services'
import useAIPPT from '@/hooks/useAIPPT'
import useImport from '@/hooks/useImport'
import useSlideHandler from '@/hooks/useSlideHandler'
import type { AIPPTSlide } from '@/types/AIPPT'
import type { Slide, SlideTheme } from '@/types/slides'
import message from '@/utils/message'
import { decrypt } from '@/utils/crypto'
import { translateKeywordViToEn, translateKeywordViToEnStrict } from '@/utils/viEnKeywords'
import { createDefaultAIPPTTemplate } from '@/utils/defaultAipptTemplate'
import { useMainStore, useSlidesStore, useAIPPTSettingsStore } from '@/store'
import Input from '@/components/Input.vue'
import TextArea from '@/components/TextArea.vue'
import Button from '@/components/Button.vue'
import FullscreenSpin from '@/components/FullscreenSpin.vue'
import OutlineEditor from '@/components/OutlineEditor.vue'

const mainStore = useMainStore()
const slidesStore = useSlidesStore()
// Cài đặt AIPPT (ngôn ngữ / phong cách / mô hình / ảnh minh họa / ghi đè)
// giờ nằm trong store dùng chung với panel Cài đặt trên header — sửa ở
// panel thì dialog dùng đúng giá trị đó, không còn ref cục bộ nữa.
const settings = useAIPPTSettingsStore()

const { resetSlides } = useSlideHandler()
const { AIPPT, presetImgPool, getMdContent } = useAIPPT()
const { importPPTXFile } = useImport()

const keyword = ref('')
const longText = ref('')
// Chế độ nhập ở bước 1: gõ chủ đề ngắn (như cũ) hoặc dán văn bản dài
// để AI rút thành dàn ý.
const inputMode = ref<'topic' | 'longtext'>('topic')
const outline = ref('')
const loading = ref(false)
const outlineCreating = ref(false)
const step = ref<'setup' | 'outline'>('setup')
const outlineRef = useTemplateRef<HTMLElement>('outlineRef')
const inputRef = useTemplateRef<InstanceType<typeof Input>>('inputRef')

onMounted(() => {
  setTimeout(() => {
    inputRef.value!.focus()
  }, 500)
})

const createOutline = async () => {
  if (inputMode.value === 'longtext') {
    if (!longText.value.trim()) return message.error('Vui lòng dán văn bản dài vào trước')
  }
  else if (!keyword.value) return message.error('Vui lòng nhập chủ đề PPT trước')
  if (!getGeminiApiKey()) return message.error('Chưa nhập key Gemini — bấm nút Cài đặt (bánh răng) trên thanh công cụ để nhập key')

  loading.value = true
  outlineCreating.value = true

  let stream
  try {
    stream = inputMode.value === 'longtext'
      ? await api.AIPPT_OutlineFromText({
          content: longText.value.trim(),
          language: settings.language,
          model: settings.model,
        })
      : await api.AIPPT_Outline({
          content: keyword.value,
          language: settings.language,
          model: settings.model,
        })
  }
  catch (err: any) {
    loading.value = false
    outlineCreating.value = false
    return message.error(err?.message || 'Gọi Gemini thất bại, vui lòng thử lại')
  }

  loading.value = false
  step.value = 'outline'

  const reader: ReadableStreamDefaultReader = stream.body.getReader()
  const decoder = new TextDecoder('utf-8')
  
  const readStream = () => {
    reader.read().then(({ done, value }) => {
      if (done) {
        outline.value = getMdContent(outline.value)
        outline.value = outline.value.replace(/<!--[\s\S]*?-->/g, '')
        outlineCreating.value = false
        return
      }
  
      const chunk = decoder.decode(value, { stream: true })
      outline.value += chunk

      if (outlineRef.value) {
        outlineRef.value.scrollTop = outlineRef.value.scrollHeight + 20
      }

      readStream()
    })
  }
  readStream()
}

const createPPT = async (template?: { slides: Slide[], theme: SlideTheme }) => {
  loading.value = true
  mainStore.setAIPPTDialogState('running')
  message.loading('Đang tạo bài thuyết trình, vui lòng chờ ...', { duration: 0 })

  if (settings.overwrite) resetSlides()

  let stream
  try {
    stream = await api.AIPPT({
      content: outline.value,
      language: settings.language,
      style: settings.style,
      model: settings.model,
    })
  }
  catch (err: any) {
    loading.value = false
    message.closeAll()
    mainStore.setAIPPTDialogState(true)
    return message.error(err?.message || 'Gọi Gemini thất bại, vui lòng thử lại')
  }

  if (settings.img === 'test') {
    const imgs = await api.getMockData('imgs')
    presetImgPool(imgs)
  }
  else if (settings.img === '') {
    // Không chọn ảnh minh họa: tự lấy vài ảnh miễn phí theo chủ đề
    // (Wikimedia Commons, searchImage đã dịch từ khóa Việt→Anh sẵn).
    // Thử lần lượt các cách viết truy vấn đến khi có ảnh: câu đầy đủ ->
    // chỉ giữ từ dịch được -> 2 từ khóa đầu (hoặc 'students'); best-effort
    // tối đa 8 giây — lỗi thì bỏ qua, slide dùng shape trang trí thay
    // khung hình, không làm hỏng luồng tạo slide.
    try {
      const deadline = Date.now() + 8000
      // Dán văn bản dài thì không có chủ đề ngắn: lấy tiêu đề bài từ dàn ý
      // (dòng "# ...") làm từ khóa tìm ảnh minh họa.
      const imgKeyword = keyword.value || outline.value.match(/^#\s+(.+)$/m)?.[1]?.trim() || ''
      const strict = translateKeywordViToEnStrict(imgKeyword)
      const candidates = [
        translateKeywordViToEn(imgKeyword),
        strict,
        strict.split(' ').slice(0, 2).join(' ') || 'students',
      ].map(q => q.trim()).filter((q, i, arr) => q && arr.indexOf(q) === i)
      for (const q of candidates) {
        if (Date.now() > deadline) break
        const res = await api.searchImage({ query: q, per_page: 8 }).catch(() => null) as { data?: { id: number | string; width: number; height: number; src: string }[] } | null
        const items = (res?.data || []).filter(item => item && item.src && item.width > 0 && item.height > 0)
        if (items.length) {
          presetImgPool(items.map(item => ({ id: String(item.id), src: item.src, width: item.width, height: item.height })))
          break
        }
      }
    }
    catch {
      // bỏ qua, tạo slide tiếp bằng shape dự phòng
    }
  }

  // Không còn mẫu JSON có sẵn: dùng mẫu mặc định tạo bằng code (đủ 5 loại
  // slide cho useAIPPT) với theme hiện tại của bài; chỉ khi người dùng tải
  // tệp .pptist lên thì mới dùng mẫu đó thay thế.
  const templateData = template ?? createDefaultAIPPTTemplate(slidesStore.theme)
  const templateSlides: Slide[] = templateData.slides
  const templateTheme: SlideTheme = templateData.theme

  const reader: ReadableStreamDefaultReader = stream.body.getReader()
  const decoder = new TextDecoder('utf-8')

  // Đệm dòng JSON dở qua các chunk: textToStreamResponse() cắt stream thành
  // đoạn 120 ký tự nên 1 dòng JSONL có thể bị chẻ đôi giữa 2 chunk — chỉ
  // parse dòng đã kết thúc bằng xuống dòng, phần dở giữ lại cho chunk sau.
  // (Trước đây parse ngay từng chunk khiến dòng JSON bị cắt dở, nội dung
  // slide rớt mất hoặc chỉ còn mảnh câu.)
  let lineBuffer = ''
  const readStream = () => {
    reader.read().then(({ done, value }) => {
      if (done) {
        if (lineBuffer.trim()) processChunk(lineBuffer)
        loading.value = false
        message.closeAll()
        mainStore.setAIPPTDialogState(false)
        slidesStore.setTheme(templateTheme)
        return
      }

      lineBuffer += decoder.decode(value, { stream: true })
      const lines = lineBuffer.split('\n')
      lineBuffer = lines.pop() || ''

      for (const line of lines) {
        if (line.trim()) processChunk(line)
      }

      readStream()
    })
  }

  const processChunk = (chunk: string) => {
    try {
      const text = chunk.replace('```jsonl', '').replace('```json', '').replace('```', '').trim()
      if (text) {
        const slide: AIPPTSlide = JSON.parse(jsonrepair(text))
        AIPPT(templateSlides, [slide], undefined, templateTheme.themeColors?.[0])
      }
    }
    catch (err) {
      // eslint-disable-next-line
      console.error(err)
    }
  }
  readStream()
}

const uploadLocalTemplate = () => {
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = '.pptist,.pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation'
  input.click()
  input.addEventListener('change', e => {
    const file = (e.target as HTMLInputElement).files?.[0]
    if (!file) return
    // File PowerPoint của Office: đọc bằng đường nhập PPTX có sẵn
    // (pptxtojson), phân loại slide làm mẫu rồi mới tạo PPT — co/giãn
    // về bề rộng chuẩn 1000px để khớp khung slide; không mở tab mới.
    if (/\.pptx$/i.test(file.name) || file.type === 'application/vnd.openxmlformats-officedocument.presentationml.presentation') {
      importPPTXFile([file], {
        fixedViewport: true,
        onTemplate: template => createPPT(template),
      })
      return
    }
    const reader = new FileReader()
    reader.addEventListener('load', () => {
      try {
        const { slides, theme } = JSON.parse(decrypt(reader.result as string))
        createPPT({ slides, theme })
      }
      catch {
        message.error('Dữ liệu tệp mẫu tải lên không hợp lệ, vui lòng tải lại tệp .pptist hoặc .pptx khác')
      }
    })
    reader.readAsText(file)
  })
}
</script>

<style lang="scss" scoped>
.aippt-dialog {
  margin: -20px;
  padding: 30px;
}
.header {
  margin-bottom: 12px;
  // Chữ tĩnh ở đầu hộp thoại, không cho kéo chuột bôi xanh.
  user-select: none;

  .title {
    font-weight: 700;
    font-size: 20px;
    margin-right: 8px;
    background: linear-gradient(270deg, #d897fd, #33bcfc);
    background-clip: text;
    color: transparent;
    vertical-align: text-bottom;
    line-height: 1.1;
  }
  .subtite {
    color: #888;
    font-size: 12px;
  }
}
.preview {
  .outline-head {
    display: flex;
    align-items: baseline;
    gap: 8px;
    margin-bottom: 8px;
    user-select: none;

    .outline-title {
      font-weight: 700;
      font-size: 16px;
    }
  }
  .outline-hint {
    color: #888;
    font-size: 12px;
    margin-bottom: 15px;
    user-select: none;
  }
  pre {
    max-height: 450px;
    padding: 10px;
    margin-bottom: 15px;
    background-color: #f1f1f1;
    overflow: auto;
  }
  .outline-view {
    max-height: 450px;
    padding: 10px;
    margin-bottom: 15px;
    background-color: #f1f1f1;
    overflow: auto;
  }
  .btns {
    display: flex;
    justify-content: center;
    align-items: center;

    .btn {
      min-width: 120px;
      flex: 0 0 auto;
      white-space: nowrap;
      margin: 0 5px;
    }
  }
}
.count {
  font-size: 12px;
  color: #999;
  margin-right: 10px;
}
.mode-switch {
  display: flex;
  gap: 8px;
  margin-bottom: 10px;
}
.longtext-input {
  width: 100%;
}
.longtext-btns {
  display: flex;
  justify-content: flex-end;
  margin-top: 10px;
}
.submit {
  height: 20px;
  font-size: 12px;
  background-color: $themeColor;
  color: #fff;
  display: flex;
  align-items: center;
  padding: 0 8px 0 6px;
  border-radius: $borderRadius;
  cursor: pointer;

  &:hover {
    background-color: $themeHoverColor;
  }

  .icon {
    font-size: 15px;
    margin-right: 3px;
  }
}

@media screen and (width <= 380px) {
  .preview {
    pre {
      max-height: 400px;
    }
    .outline-view {
      max-height: 400px;
    }
  }
}
</style>