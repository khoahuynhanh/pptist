<template>
  <div class="design-qa-dialog">
    <div class="header">
      <span class="title">Kiểm tra lỗi thiết kế</span>
      <span class="subtitle">Chỉ cảnh báo — không chặn xuất file, không tự sửa</span>
    </div>

    <div class="summary" v-if="!scanning">
      <template v-if="issues.length">
        Phát hiện <b>{{ issues.length }} lỗi</b> trên {{ issueSlideCount }} slide — bấm vào một dòng để tới slide đó
      </template>
      <template v-else>Không phát hiện lỗi</template>
    </div>
    <div class="summary scanning" v-else>Đang quét...</div>

    <div class="issue-list" v-if="!scanning && grouped.length">
      <div class="slide-group" v-for="group in grouped" :key="group.slideIndex">
        <div class="slide-title">Slide {{ group.slideNo }} <span class="count">{{ group.issues.length }} lỗi</span></div>
        <div
          class="issue-row"
          v-for="issue in group.issues"
          :key="issue.type + (issue.elementId || '')"
          @click="goToSlide(issue)"
        >
          <span class="tag" :class="issue.type">{{ QA_ISSUE_LABELS[issue.type] }}</span>
          <span class="msg">{{ issue.message }}</span>
        </div>
      </div>
    </div>

    <div class="note">Không kiểm tra chữ trên nền ảnh hoặc nền gradient, chữ trong bảng / biểu đồ / công thức, và ảnh SVG.</div>

    <div class="footer">
      <div class="btns">
        <Button class="btn" :disabled="scanning" @click="runScan()">Quét lại</Button>
        <Button class="btn" type="primary" @click="close()">Đóng</Button>
      </div>
    </div>
  </div>
</template>

<script lang="ts" setup>
import { computed, onMounted, ref } from 'vue'
import { useSlidesStore } from '@/store/slides'
import { runDesignQA, QA_ISSUE_LABELS, type QAIssue } from '@/utils/designQA'
import Button from '@/components/Button.vue'

const emit = defineEmits<{
  (event: 'close'): void
}>()

const slidesStore = useSlidesStore()

const scanning = ref(false)
const issues = ref<QAIssue[]>([])

const issueSlideCount = computed(() => new Set(issues.value.map(issue => issue.slideIndex)).size)

const grouped = computed(() => {
  const map = new Map<number, QAIssue[]>()
  for (const issue of issues.value) {
    const list = map.get(issue.slideIndex) ?? []
    list.push(issue)
    map.set(issue.slideIndex, list)
  }
  return [...map.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([slideIndex, list]) => ({ slideIndex, slideNo: slideIndex + 1, issues: list }))
})

const runScan = async () => {
  scanning.value = true
  issues.value = []
  try {
    issues.value = await runDesignQA(slidesStore.slides, {
      themeBackgroundColor: slidesStore.theme.backgroundColor,
    })
  }
  finally {
    scanning.value = false
  }
}

onMounted(() => {
  runScan()
})

const goToSlide = (issue: QAIssue) => {
  slidesStore.updateSlideIndex(issue.slideIndex)
  emit('close')
}

const close = () => {
  emit('close')
}
</script>

<style lang="scss" scoped>
.design-qa-dialog {
  margin: -20px;
  padding: 30px;
}
.header {
  margin-bottom: 12px;

  .title {
    font-weight: 700;
    font-size: 20px;
    margin-right: 8px;
    vertical-align: text-bottom;
    line-height: 1.1;
  }
  .subtitle {
    color: #888;
    font-size: 12px;
  }
}
.summary {
  font-size: 14px;
  margin-bottom: 12px;

  &.scanning {
    color: #888;
  }
}
.issue-list {
  max-height: 380px;
  overflow-y: auto;
  margin-bottom: 12px;
}
.slide-group {
  margin-bottom: 12px;

  .slide-title {
    font-weight: 700;
    font-size: 14px;
    margin-bottom: 6px;

    .count {
      font-weight: 400;
      font-size: 12px;
      color: #888;
      margin-left: 4px;
    }
  }
}
.issue-row {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 8px 10px;
  border: 1px solid #eee;
  border-radius: $borderRadius;
  margin-bottom: 6px;
  cursor: pointer;

  &:hover {
    background-color: #f7f7f7;
  }

  .tag {
    flex-shrink: 0;
    font-size: 12px;
    font-weight: 700;
    padding: 1px 8px;
    border-radius: $borderRadius;
    background-color: #fef3c7;
    color: #92400e;
    margin-top: 1px;

    &.overflow, &.contrast {
      background-color: #fee2e2;
      color: #991b1b;
    }
    &.lowResImage {
      background-color: #dbeafe;
      color: #1e40af;
    }
  }
  .msg {
    font-size: 13px;
    line-height: 1.5;
  }
}
.note {
  font-size: 12px;
  color: #888;
  line-height: 1.5;
}
.footer {
  margin-top: 16px;
  display: flex;
  justify-content: flex-end;

  .btns {
    display: flex;
    align-items: center;

    .btn {
      width: 100px;
      margin-left: 8px;
    }
  }
}
</style>
