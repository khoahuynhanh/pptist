<template>
  <div class="rich-text-base">
    <div class="sub-group">
      <div class="sub-title">Font &amp; cỡ chữ</div>
    <SelectGroup class="row">
      <Select
        class="font-select"
        :value="richTextAttrs.fontname"
        search
        searchLabel="Tìm font chữ"
        autofocus
        @update:value="value => emitRichTextCommand('fontname', value as string)"
        :options="FONTS"
      >
        <template #icon>
          <i-icon-park-outline:font-size />
        </template>
      </Select>
    </SelectGroup>
    <div class="row">
      <div class="size-select size-edit">
        <Input
          simple
          :value="sizeText"
          placeholder="Cỡ chữ, vd 19"
          @update:value="value => sizeText = value"
          @enter="commitSizeText"
          @blur="commitSizeText"
        />
        <Popover trigger="click" placement="bottom" v-model:value="sizePopoverVisible">
          <template #content>
            <div class="size-presets">
              <div
                class="size-preset"
                :class="{ 'selected': item === richTextAttrs.fontsize }"
                v-for="item in fontSizeOptions"
                :key="item"
                @click="() => { handleFontSizeChange(item); sizePopoverVisible = false }"
              >{{ item }}</div>
            </div>
          </template>
          <div class="size-chevron" v-tooltip="'Chọn cỡ chữ'"><i-icon-park-outline:down /></div>
        </Popover>
      </div>
      <Button
        class="local-font-btn"
        v-tooltip="'Thêm font trong máy tính (Chrome/Edge sẽ hỏi quyền 1 lần)'"
        @click="addLocalFonts"
      ><i-icon-park-outline:computer /></Button>
    </div>

    <ButtonGroup class="row" passive>
      <Button
        class="font-size-btn grow"
        v-tooltip="'Giảm cỡ chữ'"
        @click="emitRichTextCommand('fontsize-reduce')"
      ><i-icon-park-outline:font-size />-</Button>
      <Button
        class="font-size-btn grow"
        v-tooltip="'Tăng cỡ chữ'"
        @click="emitRichTextCommand('fontsize-add')"
      ><i-icon-park-outline:font-size />+</Button>
    </ButtonGroup>
    </div>

    <!-- Màu chữ dời lên ngay sau Font & cỡ chữ (trước đây ở vị trí thứ 3,
         sau Kiểu dáng) để 2 thứ chỉnh nhiều nhất nằm sát nhau ở đầu panel. -->
    <div class="sub-group">
      <div class="sub-title">Màu chữ</div>
      <div class="row">
        <Popover trigger="click" class="color-popover">
          <template #content>
            <ColorPicker
              :modelValue="richTextAttrs.color"
              @update:modelValue="value => emitRichTextCommand('color', value)"
            />
          </template>
          <TextColorButton v-tooltip="'Màu chữ'" :color="richTextAttrs.color">
            <i-icon-park-outline:text />
          </TextColorButton>
        </Popover>
        <Popover trigger="click" class="color-popover">
          <template #content>
            <ColorPicker
              :modelValue="richTextAttrs.backcolor"
              @update:modelValue="value => emitRichTextCommand('backcolor', value)"
            />
          </template>
          <TextColorButton v-tooltip="'Tô sáng chữ'" :color="richTextAttrs.backcolor">
            <i-icon-park-outline:high-light />
          </TextColorButton>
        </Popover>
      </div>
    </div>

    <div class="sub-group">
      <div class="sub-title">Kiểu dáng</div>

    <ButtonGroup class="row">
      <CheckboxButton 
        class="grow"
        :checked="richTextAttrs.bold"
        v-tooltip="'Đậm'"
        @click="emitRichTextCommand('bold')"
      ><i-icon-park-outline:text-bold /></CheckboxButton>
      <CheckboxButton 
        class="grow"
        :checked="richTextAttrs.em"
        v-tooltip="'Nghiêng'"
        @click="emitRichTextCommand('em')"
      ><i-icon-park-outline:text-italic /></CheckboxButton>
      <CheckboxButton 
        class="grow"
        :checked="richTextAttrs.underline"
        v-tooltip="'Gạch chân'"
        @click="emitRichTextCommand('underline')"
      ><i-icon-park-outline:text-underline /></CheckboxButton>
      <CheckboxButton 
        class="grow"
        :checked="richTextAttrs.strikethrough"
        v-tooltip="'Gạch ngang'"
        @click="emitRichTextCommand('strikethrough')"
      ><i-icon-park-outline:strikethrough /></CheckboxButton>
    </ButtonGroup>

    <ButtonGroup class="row">
      <CheckboxButton
        class="grow text-style-btn"
        :checked="richTextAttrs.superscript"
        v-tooltip="'Chỉ số trên'"
        @click="emitRichTextCommand('superscript')"
      >A²</CheckboxButton>
      <CheckboxButton
        class="grow text-style-btn"
        :checked="richTextAttrs.subscript"
        v-tooltip="'Chỉ số dưới'"
        @click="emitRichTextCommand('subscript')"
      >A₂</CheckboxButton>
      <CheckboxButton
        class="grow text-style-btn"
        v-tooltip="'Viết hoa toàn bộ'"
        @click="emitRichTextCommand('uppercase')"
      >AA</CheckboxButton>
      <CheckboxButton
        class="grow text-style-btn"
        v-tooltip="'Viết thường toàn bộ'"
        @click="emitRichTextCommand('lowercase')"
      >aa</CheckboxButton>
      <CheckboxButton
        class="grow text-style-btn"
        :checked="richTextAttrs.code"
        v-tooltip="'Mã nội dòng'"
        @click="emitRichTextCommand('code')"
      ><i-icon-park-outline:code /></CheckboxButton>
      <CheckboxButton
        class="grow text-style-btn"
        :checked="richTextAttrs.blockquote"
        v-tooltip="'Trích dẫn'"
        @click="emitRichTextCommand('blockquote')"
      ><i-icon-park-outline:quote /></CheckboxButton>
    </ButtonGroup>
    </div>

    <div class="sub-group">
      <!-- Nhóm Công cụ (AI / Cọ định dạng / Link) ít dùng nên thu gọn mặc
           định, bấm tiêu đề để mở; trước đây nó chiếm một hàng dài ở giữa. -->
      <div class="sub-title collapsible" @click="toolsCollapsed = !toolsCollapsed">{{ toolsCollapsed ? '▸' : '▾' }} Công cụ</div>
      <div v-show="!toolsCollapsed">
    <ButtonGroup class="row" passive>
      <Popover trigger="click" v-model:value="AIPopoverVisible" class="tool-popover">
        <template #content>
          <PopoverMenuItem center @click="execAI('美化改写')">Làm đẹp</PopoverMenuItem>
          <PopoverMenuItem center @click="execAI('扩写丰富')">Mở rộng</PopoverMenuItem>
          <PopoverMenuItem center @click="execAI('精简提炼')">Rút gọn</PopoverMenuItem>
        </template>
        <CheckboxButton
          first
          class="full-width"
          v-tooltip="'Hỗ trợ AI'"
        ><span :class="{ 'ai-loading': isAIWriting }">{{ isAIWriting ? '' : 'AI' }}</span></CheckboxButton>
      </Popover>
      <CheckboxButton
        class="grow"
        v-tooltip="'Xóa định dạng'"
        @click="emitRichTextCommand('clear')"
      ><i-icon-park-outline:format /></CheckboxButton>
      <CheckboxButton
        class="grow"
        :checked="!!textFormatPainter"
        v-tooltip="'Cọ định dạng (nhấp đúp để dùng liên tiếp)'"
        @click="toggleTextFormatPainter()"
        @dblclick="toggleTextFormatPainter(true)"
      ><i-icon-park-outline:format-brush /></CheckboxButton>
      <Popover placement="bottom-end" trigger="click" v-model:value="linkPopoverVisible" class="tool-popover">
        <template #content>
          <div class="link-popover">
            <Input v-model:value="link" placeholder="Nhập siêu liên kết" />
            <div class="btns">
              <Button size="small" :disabled="!richTextAttrs.link" @click="removeLink()">Gỡ bỏ</Button>
              <Button size="small" type="primary" @click="updateLink(link)">Xác nhận</Button>
            </div>
          </div>
        </template>
        <CheckboxButton
          last
          class="full-width"
          :checked="!!richTextAttrs.link"
          v-tooltip="'Siêu liên kết'"
          @click="openLinkPopover()"
        ><i-icon-park-outline:link-one /></CheckboxButton>
      </Popover>
    </ButtonGroup>
      </div>
    </div>
    <Divider :margin="8" />

    <div class="sub-group">
      <div class="sub-title">Căn lề &amp; danh sách</div>
    <RadioGroup 
      class="row" 
      button-style="solid" 
      :value="richTextAttrs.align"
      @update:value="value => emitRichTextCommand('align', value)"
    >
      <RadioButton value="left" v-tooltip="'Căn trái'" class="grow"><i-icon-park-outline:align-text-left /></RadioButton>
      <RadioButton value="center" v-tooltip="'Căn giữa'" class="grow"><i-icon-park-outline:align-text-center /></RadioButton>
      <RadioButton value="right" v-tooltip="'Căn phải'" class="grow"><i-icon-park-outline:align-text-right /></RadioButton>
      <RadioButton value="justify" v-tooltip="'Căn đều hai bên'" class="grow"><i-icon-park-outline:align-text-both /></RadioButton>
    </RadioGroup>

    <div class="row list-row" passive>
      <ButtonGroup class="grow">
        <Button
          first
          :type="richTextAttrs.bulletList ? 'primary' : 'default'"
          class="grow"
          v-tooltip="'Dấu đầu dòng'"
          @click="emitRichTextCommand('bulletList')"
        ><i-icon-park-outline:list /></Button>
        <Popover trigger="click" v-model:value="bulletListPanelVisible">
          <template #content>
            <div class="list-wrap">
              <ul class="list" 
                v-for="item in bulletListStyleTypeOption" 
                :key="item" 
                :style="{ listStyleType: item }"
                @click="emitRichTextCommand('bulletList', item)"
              >
                <li class="list-item" v-for="key in 3" :key="key"><span></span></li>
              </ul>
            </div>
          </template>
          <Button last class="popover-btn"><i-icon-park-outline:down /></Button>
        </Popover>
      </ButtonGroup>
      <ButtonGroup class="grow" passive>
        <Button
          first
          :type="richTextAttrs.orderedList ? 'primary' : 'default'"
          class="grow"
          v-tooltip="'Đánh số'"
          @click="emitRichTextCommand('orderedList')"
        ><i-icon-park-outline:ordered-list /></Button>
        <Popover trigger="click" v-model:value="orderedListPanelVisible">
          <template #content>
            <div class="list-wrap">
              <ul class="list" 
                v-for="item in orderedListStyleTypeOption" 
                :key="item" 
                :style="{ listStyleType: item }"
                @click="emitRichTextCommand('orderedList', item)"
              >
                <li class="list-item" v-for="key in 3" :key="key"><span></span></li>
              </ul>
            </div>
          </template>
          <Button last class="popover-btn"><i-icon-park-outline:down /></Button>
        </Popover>
      </ButtonGroup>
    </div>

    <div class="row">
      <ButtonGroup class="grow" passive>
        <Button first class="grow" v-tooltip="'Giảm thụt lề đoạn'" @click="emitRichTextCommand('indent', '-1')"><i-icon-park-outline:indent-left /></Button>
        <Popover trigger="click" v-model:value="indentLeftPanelVisible">
          <template #content>
            <PopoverMenuItem center @click="emitRichTextCommand('textIndent', '-1')">Giảm thụt lề dòng đầu</PopoverMenuItem>
          </template>
          <Button last class="popover-btn"><i-icon-park-outline:down /></Button>
        </Popover>
      </ButtonGroup>
      <ButtonGroup class="grow" passive>
        <Button first class="grow" v-tooltip="'Tăng thụt lề đoạn'" @click="emitRichTextCommand('indent', '+1')"><i-icon-park-outline:indent-right /></Button>
        <Popover trigger="click" v-model:value="indentRightPanelVisible">
          <template #content>
            <PopoverMenuItem center @click="emitRichTextCommand('textIndent', '+1')">Tăng thụt lề dòng đầu</PopoverMenuItem>
          </template>
          <Button last class="popover-btn"><i-icon-park-outline:down /></Button>
        </Popover>
      </ButtonGroup>
    </div>
    </div>
  </div>
</template>

<script lang="ts" setup>
import { ref, watch } from 'vue'
import { storeToRefs } from 'pinia'
import api, { getTextGenFailedMessage } from '@/services'
import { useMainStore } from '@/store'
import emitter, { EmitterEvents } from '@/utils/emitter'
import { FONTS } from '@/configs/font'
import { loadLocalFonts } from '@/utils/font'
import useTextFormatPainter from '@/hooks/useTextFormatPainter'
import message from '@/utils/message'
import { htmlToText } from '@/utils/common'

import TextColorButton from '@/components/TextColorButton.vue'
import CheckboxButton from '@/components/CheckboxButton.vue'
import ColorPicker from '@/components/ColorPicker/index.vue'
import Input from '@/components/Input.vue'
import Button from '@/components/Button.vue'
import ButtonGroup from '@/components/ButtonGroup.vue'
import Select from '@/components/Select.vue'
import SelectGroup from '@/components/SelectGroup.vue'
import Divider from '@/components/Divider.vue'
import Popover from '@/components/Popover.vue'
import RadioButton from '@/components/RadioButton.vue'
import RadioGroup from '@/components/RadioGroup.vue'
import PopoverMenuItem from '@/components/PopoverMenuItem.vue'

const { handleElement, handleElementId, richTextAttrs, textFormatPainter } = storeToRefs(useMainStore())

const { toggleTextFormatPainter } = useTextFormatPainter()

const fontSizeOptions = [
  '12px', '13px', '14px', '15px', '16px', '17px', '18px', '19px', '20px', '21px',
  '22px', '23px', '24px', '25px', '26px', '27px', '28px', '30px', '32px', '36px',
  '40px', '44px', '48px', '54px', '60px', '66px', '72px', '76px',
  '80px', '88px', '96px', '104px', '112px', '120px',
]

// Ô cỡ chữ gõ trực tiếp được (như PowerPoint): chữ trong ô đồng bộ với cỡ
// chữ đang chọn; Enter hoặc click ra ngoài thì áp dụng; nhập sai thì trả về
// cỡ hiện tại. Trước đây ô này chỉ là Select hiển thị nên bấm vào gõ không được.
const sizeText = ref('')
const sizePopoverVisible = ref(false)
watch(() => richTextAttrs.value.fontsize, (size) => { sizeText.value = size }, { immediate: true })
const commitSizeText = () => {
  const size = normalizeFontSize(sizeText.value)
  if (!size) { sizeText.value = richTextAttrs.value.fontsize; return }
  sizeText.value = size
  handleFontSizeChange(size)
}

// Đọc font đã cài trên máy (Chrome/Edge): bấm xong trình duyệt hỏi quyền,
// đồng ý là toàn bộ font trong máy chui vào ô chọn font phía trên.
const addLocalFonts = async () => {
  const result = await loadLocalFonts()
  if ('added' in result) {
    if (result.added) message.success(`Đã thêm ${result.added} font trong máy tính vào ô chọn font`)
    else message.success('Font trong máy đã có đủ trong danh sách rồi')
  }
  else if (result.error === 'unsupported') {
    message.warning('Trình duyệt này không đọc được font trong máy (cần Chrome/Edge). Danh sách đã có sẵn các font Windows thông dụng.')
  }
  else {
    message.warning('Bạn chưa cho phép đọc font trong máy. Bấm lại nút này rồi chọn Cho phép ở hộp thoại trình duyệt.')
  }
}

const emitRichTextCommand = (command: string, value?: string) => {
  emitter.emit(EmitterEvents.RICH_TEXT_COMMAND, { action: { command, value } })
}

// Chuẩn hóa cỡ chữ nhập tay: "19" hay "19px" đều thành "19px"; sai/trống/
// <=0 thì trả null để giữ cỡ hiện tại, không crash, không set 0.
// Giới hạn 1–1000px (user muốn nhập số nào cũng được nên không khóa ở 120).
const normalizeFontSize = (raw: string | number): string | null => {
  const num = typeof raw === 'number' ? raw : parseFloat(String(raw).replace(/px/gi, '').trim())
  if (!Number.isFinite(num) || num <= 0) return null
  return Math.min(Math.max(Math.round(num), 1), 1000) + 'px'
}
const handleFontSizeChange = (value: string | number) => {
  const size = normalizeFontSize(value)
  if (!size || size === richTextAttrs.value.fontsize) return
  emitRichTextCommand('fontsize', size)
}

const bulletListPanelVisible = ref(false)
const orderedListPanelVisible = ref(false)
const indentLeftPanelVisible = ref(false)
const indentRightPanelVisible = ref(false)

const bulletListStyleTypeOption = ref(['disc', 'circle', 'square', "'★'", "'◆'", "'▶'", "'✓'", "'–'", "'▪'", "'●'"])
const orderedListStyleTypeOption = ref(['decimal', 'lower-roman', 'upper-roman', 'lower-alpha', 'upper-alpha', 'lower-greek'])

const link = ref('')
const linkPopoverVisible = ref(false)
const AIPopoverVisible = ref(false)
// Nhóm Công cụ ít dùng nên thu gọn mặc định.
const toolsCollapsed = ref(true)
const isAIWriting = ref(false)

watch(richTextAttrs, () => linkPopoverVisible.value = false)
watch(handleElementId, () => {
  if (isAIWriting.value) isAIWriting.value = false
})

const openLinkPopover = () => {
  link.value = richTextAttrs.value.link
}
const updateLink = (link?: string) => {
  const linkRegExp = /^(https?):\/\/[\w\-]+(\.[\w\-]+)+([\w\-.,@?^=%&:\/~+#]*[\w\-@?^=%&\/~+#])?$/
  if (!link || !linkRegExp.test(link)) return message.error('Không phải địa chỉ liên kết web hợp lệ')

  emitRichTextCommand('link', link)
  linkPopoverVisible.value = false
}

const removeLink = () => {
  emitRichTextCommand('link')
  linkPopoverVisible.value = false
}

const execAI = async (command: string) => {
  AIPopoverVisible.value = false

  if (!handleElement.value) return

  let content = ''
  if (handleElement.value.type === 'text' && handleElement.value.content) {
    content = handleElement.value.content
  }
  if (handleElement.value.type === 'shape' && handleElement.value.text && handleElement.value.text.content) {
    content = handleElement.value.text.content
  }

  if (!content) return message.error('Không có nội dung văn bản để thực hiện')

  let resultText = ''

  let stream
  try {
    stream = await api.AI_Writing({
      content: htmlToText(content),
      command,
    })
  }
  catch (err: any) {
    return message.error(err?.message || getTextGenFailedMessage())
  }

  isAIWriting.value = true

  const reader: ReadableStreamDefaultReader = stream.body.getReader()
  const decoder = new TextDecoder('utf-8')
  
  const readStream = () => {
    reader.read().then(({ done, value }) => {
      if (!isAIWriting.value) return
      if (done) {
        isAIWriting.value = false
        return
      }

      const chunk = decoder.decode(value, { stream: true })
      resultText += chunk
      emitRichTextCommand('replace', resultText)

      readStream()
    })
  }
  readStream()
}
</script>

<style lang="scss" scoped>
.rich-text-base {
  user-select: none;

  ::v-deep(.ai-loading) {
    width: 16px;
    height: 16px;
    display: inline-block;
    margin-top: 8px;
    border: 1px solid $themeColor;
    border-top-color: transparent;
    border-radius: 50%;
    animation: spinner .8s linear infinite;
  }
}
.row {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 8px;

  &:last-child {
    margin-bottom: 0;
  }
}
.grow {
  flex: 1;
  min-width: 0;
}
.full-width {
  width: 100%;
}
.sub-group {
  margin-bottom: 10px;

  &:last-child {
    margin-bottom: 0;
  }
}
.sub-title {
  font-size: 13px;
  color: #0F172A;
  margin-bottom: 10px;
  font-weight: 700;
  text-transform: uppercase;

  &.collapsible {
    cursor: pointer;
    user-select: none;
  }
}
.font-select {
  flex: 1;
  min-width: 0;
}
.size-select {
  flex: 1;
  min-width: 0;
}
// Ô cỡ chữ gõ trực tiếp: Input không viền nằm trong khung có viền, nút mũi
// tên bên phải mở danh sách cỡ mẫu.
.size-edit {
  display: flex;
  align-items: center;
  height: 32px;
  border: 1px solid #d9d9d9;
  border-radius: $borderRadius;
  background-color: #fff;
  transition: border-color .25s;

  &:hover {
    border-color: $themeColor;
  }
  &:focus-within {
    border-color: $themeColor;
  }
  .size-chevron {
    flex: none;
    width: 26px;
    height: 30px;
    display: flex;
    align-items: center;
    justify-content: center;
    color: #bfbfbf;
    cursor: pointer;
  }
}
// Nút thêm font trong máy: ô vuông 32px, nằm cuối hàng font & cỡ chữ.
.local-font-btn {
  flex: none;
  width: 32px;
  padding: 0;
}
.size-presets {
  max-height: 260px;
  width: 92px;
  padding: 5px;
  overflow: auto;
  font-size: 13px;
}
.size-preset {
  height: 32px;
  line-height: 32px;
  padding: 0 8px;
  border-radius: $borderRadius;
  cursor: pointer;

  &:hover {
    background-color: rgba($themeColor, .05);
  }
  &.selected {
    color: $themeColor;
    font-weight: 700;
  }
}
.color-popover {
  flex: 1;
  min-width: 0;
}
.tool-popover {
  flex: 1;
  min-width: 0;
}

// Nút đang bật: nền tint nhạt + chữ/viền đỏ chủ đạo — vẫn nhận biết rõ,
// không còn nền đỏ đặc chói như trước. Chỉ áp trong panel này, không đổi
// component Button dùng chung. Nút "Xác nhận" trong popover link giữ nguyên.
::v-deep(.button.checkbox.checked),
::v-deep(.button.radio.checked) {
  background-color: rgba($themeColor, .08);
  color: $themeColor;
  border-color: $themeColor;

  &:hover {
    background-color: rgba($themeColor, .12);
    color: $themeColor;
    border-color: $themeColor;
  }
}
::v-deep(.list-row .button.primary) {
  background-color: rgba($themeColor, .08);
  color: $themeColor;
  border-color: $themeColor;

  &:hover {
    background-color: rgba($themeColor, .12);
    color: $themeColor;
    border-color: $themeColor;
  }
}
.font-size-btn {
  padding: 0;
}
// Nút chữ (A²/A₂/AA/aa/icon) trong hàng Kiểu dáng: bỏ padding ngang mặc
// định của Button để chữ không tràn khỏi nút 38px (như .font-size-btn).
.text-style-btn {
  padding: 0;
}
.link-popover {
  width: 240px;

  .btns {
    margin-top: 10px;
    display: flex;
    justify-content: flex-end;
    gap: 5px;
  }
}
.list-wrap {
  width: 176px;
  color: #666;
  padding: 8px;
  margin: -12px;
  display: flex;
  flex-wrap: wrap;
  align-content: flex-start;
}
.list {
  background-color: $lightGray;
  padding: 4px 4px 4px 20px;
  cursor: pointer;

  &:not(:nth-child(3n)) {
    margin-right: 8px;
  }

  &:nth-child(n+4) {
    margin-top: 8px;
  }

  &:hover {
    color: $themeColor;

    span {
      background-color: $themeColor;
    }
  }
}
.list-item {
  width: 24px;
  height: 12px;
  position: relative;
  font-size: 10px;
  top: -2px;

  span {
    width: 100%;
    height: 2px;
    display: inline-block;
    position: absolute;
    top: 8px;
    background-color: #666;
  }
}
.popover-btn {
  padding: 0 3px;
}

@keyframes spinner {
  0% {
    transform: rotate(0deg);
  }
  100% {
    transform: rotate(360deg);
  }
}
</style>