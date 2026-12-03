<template>
  <div class="aippt-dialog">
    <div class="header">
      <span class="title">AIPPT</span>
      <span class="subtite" v-if="step === 'outline'">Xác nhận dàn ý bên dưới (bấm để sửa nội dung, chuột phải để thêm/xóa mục dàn ý), rồi bấm Tạo để tạo PPT</span>
      <span class="subtite" v-else>Nhập chủ đề PPT bên dưới và bổ sung thêm thông tin như ngành nghề, vị trí, môn học, mục đích sử dụng…</span>
    </div>
    
    <template v-if="step === 'setup'">
      <Input class="input" 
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
      <div class="recommends">
        <div class="recommend" v-for="(item, index) in recommends" :key="index" @click="setKeyword(item)">{{ item }}</div>
      </div>
      <div class="configs">
        <div class="config-item">
          <div class="label">Ngôn ngữ:</div>
          <Select 
            class="config-content"
            v-model:value="language"
            :options="[
              { label: 'Tiếng Việt', value: 'Tiếng Việt' },
              { label: 'Tiếng Trung', value: '中文' },
              { label: 'Tiếng Anh', value: 'English' },
              { label: 'Tiếng Nhật', value: '日本語' },
            ]"
          />
        </div>
        <div class="config-item">
          <div class="label">Phong cách:</div>
          <Select 
            class="config-content"
            v-model:value="style"
            :options="[
              { label: 'Chung', value: '通用' },
              { label: 'Học thuật', value: '学术风' },
              { label: 'Công sở', value: '职场风' },
              { label: 'Giáo dục', value: '教育风' },
              { label: 'Marketing', value: '营销风' },
            ]"
          />
        </div>
        <div class="config-item">
          <div class="label">Mô hình:</div>
          <Select 
            class="config-content"
            v-model:value="model"
            :options="[
              { label: 'Gemini 3.5 Flash Lite', value: 'gemini-3.5-flash-lite' },
              { label: 'Gemini 3.5 Flash', value: 'gemini-3.5-flash' },
              { label: 'Gemini Flash (mới nhất)', value: 'gemini-flash-latest' },
            ]"
          />
        </div>
        <div class="config-item">
          <div class="label">Ảnh minh họa:</div>
          <Select 
            class="config-content"
            v-model:value="img"
            :options="[
              { label: 'Không có', value: '' },
              { label: 'Mô phỏng kiểm tra', value: 'test' },
              { label: 'Tìm ảnh bằng AI', value: 'ai-search', disabled: true },
              { label: 'Tạo ảnh bằng AI', value: 'ai-create', disabled: true },
            ]"
          />
        </div>
      </div>
      <div class="api-key">
        <div class="api-key-row">
          <div class="label">Key Gemini:</div>
          <Input class="key-input" v-model:value="apiKey" type="password" placeholder="Dán key Gemini (AIza...)" />
          <Button class="btn" @click="saveApiKey()">Lưu</Button>
        </div>
        <div class="hint">Lấy key miễn phí tại <a href="https://aistudio.google.com" target="_blank" rel="noopener">aistudio.google.com</a> — key chỉ lưu trên trình duyệt của bạn.</div>
      </div>
      <div class="configs" v-if="!isEmptySlide">
        <div class="config-item">
          <Checkbox v-model:value="overwrite">Ghi đè lên các slide hiện có</Checkbox>
        </div>
      </div>
    </template>
    <div class="preview" v-if="step === 'outline'">
      <pre ref="outlineRef" v-if="outlineCreating">{{ outline }}</pre>
       <div class="outline-view" v-else>
         <OutlineEditor v-model:value="outline" />
       </div>
      <div class="btns" v-if="!outlineCreating">
        <Button class="btn" type="primary" @click="createPPT()">Tạo</Button>
        <Button class="btn" title="Tải lên tệp mẫu định dạng .pptist" @click="uploadLocalTemplate()">Dùng mẫu trên máy</Button>
        <Button class="btn" @click="outline = ''; step = 'setup'">Quay lại tạo lại</Button>
      </div>
    </div>

    <FullscreenSpin :loading="loading" tip="AI đang tạo, vui lòng chờ ..." />
  </div>
</template>

<script lang="ts" setup>
import { ref, onMounted, useTemplateRef } from 'vue'
import { jsonrepair } from 'jsonrepair'
import api, { getGeminiApiKey, setGeminiApiKey } from '@/services'
import useAIPPT from '@/hooks/useAIPPT'
import useSlideHandler from '@/hooks/useSlideHandler'
import type { AIPPTSlide } from '@/types/AIPPT'
import type { Slide, SlideTheme } from '@/types/slides'
import message from '@/utils/message'
import { decrypt } from '@/utils/crypto'
import { translateKeywordViToEn, translateKeywordViToEnStrict } from '@/utils/viEnKeywords'
import { createDefaultAIPPTTemplate } from '@/utils/defaultAipptTemplate'
import { useMainStore, useSlidesStore } from '@/store'
import Input from '@/components/Input.vue'
import Button from '@/components/Button.vue'
import Select from '@/components/Select.vue'
import FullscreenSpin from '@/components/FullscreenSpin.vue'
import OutlineEditor from '@/components/OutlineEditor.vue'
import Checkbox from '@/components/Checkbox.vue'

const mainStore = useMainStore()
const slidesStore = useSlidesStore()

const { resetSlides, isEmptySlide } = useSlideHandler()
const { AIPPT, presetImgPool, getMdContent } = useAIPPT()

const language = ref('Tiếng Việt')
const style = ref('通用')
const img = ref('')
const keyword = ref('')
const apiKey = ref('')
const outline = ref('')
const loading = ref(false)
const outlineCreating = ref(false)
const overwrite = ref(true)
const step = ref<'setup' | 'outline'>('setup')
const model = ref('gemini-3.5-flash-lite')
const outlineRef = useTemplateRef<HTMLElement>('outlineRef')
const inputRef = useTemplateRef<InstanceType<typeof Input>>('inputRef')

const recommends = ref([
  'Xu hướng công nghệ mới nhất 2025',
  'Dữ liệu lớn đang thay đổi thế giới như thế nào',
  'Khảo sát và nghiên cứu thị trường ẩm thực',
  'Ứng dụng AIGC trong lĩnh vực giáo dục',
  'Mạng xã hội và marketing thương hiệu',
  'Công nghệ 5G đang thay đổi cuộc sống như thế nào',
  'Tổng kết công việc năm và định hướng',
  'Công nghệ blockchain và ứng dụng',
  'Lập kế hoạch nghề nghiệp cho sinh viên',
  'Kế hoạch tổ chức tiệc tất niên công ty',
]) 

onMounted(() => {
  apiKey.value = getGeminiApiKey()
  setTimeout(() => {
    inputRef.value!.focus()
  }, 500)
})

const setKeyword = (value: string) => {
  keyword.value = value
  inputRef.value!.focus()
}

const saveApiKey = () => {
  if (!apiKey.value.trim()) return message.error('Vui lòng dán key Gemini trước')
  setGeminiApiKey(apiKey.value)
  message.success('Đã lưu key Gemini')
}

const createOutline = async () => {
  if (!keyword.value) return message.error('Vui lòng nhập chủ đề PPT trước')
  if (!getGeminiApiKey()) return message.error('Chưa nhập key Gemini — dán key ở mục Key Gemini bên dưới rồi bấm Lưu')

  loading.value = true
  outlineCreating.value = true

  let stream
  try {
    stream = await api.AIPPT_Outline({
      content: keyword.value,
      language: language.value,
      model: model.value,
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

  if (overwrite.value) resetSlides()

  let stream
  try {
    stream = await api.AIPPT({
      content: outline.value,
      language: language.value,
      style: style.value,
      model: model.value,
    })
  }
  catch (err: any) {
    loading.value = false
    message.closeAll()
    mainStore.setAIPPTDialogState(true)
    return message.error(err?.message || 'Gọi Gemini thất bại, vui lòng thử lại')
  }

  if (img.value === 'test') {
    const imgs = await api.getMockData('imgs')
    presetImgPool(imgs)
  }
  else if (img.value === '') {
    // Không chọn ảnh minh họa: tự lấy vài ảnh miễn phí theo chủ đề
    // (Wikimedia Commons, searchImage đã dịch từ khóa Việt→Anh sẵn).
    // Thử lần lượt các cách viết truy vấn đến khi có ảnh: câu đầy đủ ->
    // chỉ giữ từ dịch được -> 2 từ khóa đầu (hoặc 'students'); best-effort
    // tối đa 8 giây — lỗi thì bỏ qua, slide dùng shape trang trí thay
    // khung hình, không làm hỏng luồng tạo slide.
    try {
      const deadline = Date.now() + 8000
      const strict = translateKeywordViToEnStrict(keyword.value)
      const candidates = [
        translateKeywordViToEn(keyword.value),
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
  input.accept = '.pptist'
  input.click()
  input.addEventListener('change', e => {
    const file = (e.target as HTMLInputElement).files?.[0]
    if (file) {
      const reader = new FileReader()
      reader.addEventListener('load', () => {
        try {
          const { slides, theme } = JSON.parse(decrypt(reader.result as string))
          createPPT({ slides, theme })
        }
        catch {
          message.error('Dữ liệu tệp mẫu tải lên không hợp lệ, vui lòng tải lại tệp khác')
        }
      })
      reader.readAsText(file)
    }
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
.recommends {
  display: flex;
  flex-wrap: wrap;
  margin-top: 10px;

  .recommend {
    font-size: 12px;
    background-color: #f1f1f1;
    border-radius: $borderRadius;
    padding: 3px 5px;
    margin-right: 5px;
    margin-top: 5px;
    cursor: pointer;

    &:hover {
      color: $themeColor;
    }
  }
}
.configs {
  margin-top: 15px;
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px 24px;

  .config-item {
    font-size: 13px;
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;

    .label {
      flex-shrink: 0;
      white-space: nowrap;
    }

    .config-content {
      flex: 1;
      min-width: 0;
    }
  }
}
.api-key {
  margin-top: 15px;
  font-size: 13px;

  .api-key-row {
    display: flex;
    align-items: center;
    gap: 8px;

    .label {
      flex-shrink: 0;
    }
    .key-input {
      flex: 1;
    }
  }
  .hint {
    margin-top: 6px;
    font-size: 12px;
    color: #999;

    a {
      color: $themeColor;
    }
  }
}
.count {
  font-size: 12px;
  color: #999;
  margin-right: 10px;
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

@media screen and (width <= 800px) {
  .configs {
    grid-template-columns: 1fr;
    gap: 8px;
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