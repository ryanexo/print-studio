<script setup lang="ts">
import {
  CodeIcon,
  CopyIcon,
  PlayCircleIcon,
  RefreshIcon,
} from 'tdesign-icons-vue-next'
import { Button as TButton, Tooltip as TTooltip } from 'tdesign-vue-next'
import { useData, withBase } from 'vitepress'
import { computed, onScopeDispose, ref, watch } from 'vue'

import { findEditorExample } from '../../../playground/editor/editor-examples'

/**
 * CodeDemo：TDesign 风格的文档示例卡片。
 * - 上方：实时预览区（复用 Playground 预览模式）
 * - 右下角：重置预览、复制代码、在 Playground 中打开、展开/收起代码（默认折叠）
 * - 下方：折叠代码区（使用 Shiki 官方高亮 + 行号，可切换文件）
 */
const props = withDefaults(
  defineProps<{
    /** 可选描述 */
    description?: string
    /** 预览区高度（像素） */
    height?: number
    /** 示例 ID，对应 editor-examples.ts 中的 id */
    id: string
    /** 使用示例源码作为预览，而非同名交互组件。 */
    sourcePreview?: boolean
    /** 可选自定义标题，默认取示例 label */
    title?: string
  }>(),
  {
    description: '',
    height: 460,
    title: '',
  },
)

const { isDark } = useData()
const example = computed(() => findEditorExample(props.id))
const hasEditorCode = computed(() => Boolean(example.value))
const fileNames = computed(() =>
  example.value ? Object.keys(example.value.files) : [],
)
const activeFile = ref('')
const codeExpanded = ref(false)
const copied = ref(false)
const frameKey = ref(0)
const highlightedHtml = ref('')
const copyError = ref(false)
let copyTimer: number | undefined

const displayTitle = computed(
  () => props.title || example.value?.label || props.id,
)

const previewSrc = computed(() => {
  const params = new URLSearchParams({ example: props.id, mode: 'preview' })
  if (props.sourcePreview) {
    params.set('source', '1')
  }
  return withBase(`/playground/index.html?${params.toString()}`)
})

const playgroundUrl = computed(() =>
  withBase(
    `/playground/index.html?mode=editor&example=${encodeURIComponent(props.id)}`,
  ),
)

const currentCode = computed(() =>
  (example.value?.files[activeFile.value] ?? '')
    .replace(/\r\n/g, '\n')
    .replace(/\n$/, ''),
)

const languages = new Set(['css', 'html', 'js', 'json', 'ts', 'vue'])

function detectLang(filename: string): string {
  const extension = filename.split('.').pop() ?? ''
  return languages.has(extension) ? extension : 'text'
}

watch(
  example,
  (value) => {
    activeFile.value = value?.initialFile ?? fileNames.value[0] ?? ''
  },
  { immediate: true },
)

watch(
  [codeExpanded, currentCode, activeFile, isDark],
  async ([expanded, code, file, dark], _, onCleanup) => {
    let stale = false
    onCleanup(() => {
      stale = true
    })
    highlightedHtml.value = ''
    if (!expanded || !code) {
      return
    }
    try {
      const { codeToHtml } = await import('shiki')
      const html = await codeToHtml(code, {
        lang: detectLang(file),
        theme: dark ? 'github-dark' : 'github-light',
      })
      if (!stale) {
        highlightedHtml.value = html
      }
    } catch {
      // 高亮不可用时保留原始源码。
    }
  },
)

onScopeDispose(() => {
  clearTimeout(copyTimer)
})

function toggleCode() {
  codeExpanded.value = !codeExpanded.value
}

function reloadPreview() {
  frameKey.value += 1
}

async function copyCode() {
  try {
    await navigator.clipboard.writeText(currentCode.value)
    copied.value = true
    copyError.value = false
  } catch {
    copied.value = false
    copyError.value = true
    codeExpanded.value = true
  }
  clearTimeout(copyTimer)
  copyTimer = window.setTimeout(() => {
    copied.value = false
    copyError.value = false
  }, 1500)
}
</script>

<template>
  <div class="ps-code-demo">
    <div v-if="displayTitle || props.description" class="ps-code-demo__header">
      <div class="ps-code-demo__title">{{ displayTitle }}</div>
      <p v-if="props.description" class="ps-code-demo__desc">
        {{ props.description }}
      </p>
    </div>

    <div class="ps-code-demo__preview">
      <ClientOnly>
        <iframe
          :key="frameKey"
          class="ps-code-demo__iframe"
          :src="previewSrc"
          :style="{ height: `${props.height}px` }"
          :title="displayTitle"
          loading="lazy"
        ></iframe>
      </ClientOnly>
    </div>

    <div class="ps-code-demo__toolbar">
      <div class="ps-code-demo__actions">
        <TTooltip content="重置预览">
          <TButton
            variant="text"
            shape="square"
            size="small"
            aria-label="重置预览"
            @click="reloadPreview"
          >
            <template #icon><RefreshIcon /></template>
          </TButton>
        </TTooltip>

        <TTooltip
          v-if="hasEditorCode"
          :content="copied ? '已复制' : '复制代码'"
        >
          <TButton
            variant="text"
            shape="square"
            size="small"
            :aria-label="copied ? '已复制' : '复制代码'"
            @click="copyCode"
          >
            <template #icon><CopyIcon /></template>
          </TButton>
        </TTooltip>

        <TTooltip content="在 Playground 中打开">
          <TButton
            variant="text"
            size="small"
            aria-label="在 Playground 中打开"
            tag="a"
            :href="playgroundUrl"
            target="_blank"
            rel="noopener"
          >
            <template #icon><PlayCircleIcon /></template>
            Playground
          </TButton>
        </TTooltip>

        <TTooltip
          v-if="hasEditorCode"
          :content="codeExpanded ? '收起代码' : '展开代码'"
        >
          <TButton
            :variant="codeExpanded ? 'outline' : 'text'"
            :theme="codeExpanded ? 'primary' : 'default'"
            size="small"
            :aria-label="codeExpanded ? '收起代码' : '展开代码'"
            :aria-expanded="codeExpanded"
            @click="toggleCode"
          >
            <template #icon><CodeIcon /></template>
            {{ codeExpanded ? '收起代码' : '查看代码' }}
          </TButton>
        </TTooltip>
      </div>
    </div>

    <p v-if="copyError" role="status" class="ps-code-demo__desc">
      无法访问剪贴板，请手动复制下方代码。
    </p>
    <div v-if="codeExpanded" class="ps-code-demo__code">
      <div
        v-if="fileNames.length > 1"
        class="ps-code-demo__files"
        role="group"
        aria-label="示例文件"
      >
        <TButton
          v-for="file in fileNames"
          :key="file"
          :aria-pressed="activeFile === file"
          :theme="activeFile === file ? 'primary' : 'default'"
          variant="text"
          size="small"
          @click="activeFile = file"
        >
          {{ file }}
        </TButton>
      </div>
      <!-- eslint-disable vue/no-v-html -- Shiki 对示例源码中的 HTML 字符进行转义。 -->
      <div
        v-if="highlightedHtml"
        class="ps-code-demo__shiki"
        v-html="highlightedHtml"
      ></div>
      <pre
        v-else
        class="ps-code-demo__shiki"
      ><code>{{ currentCode }}</code></pre>
      <!-- eslint-enable vue/no-v-html -->
    </div>
  </div>
</template>

<style scoped>
.ps-code-demo {
  margin: 20px 0;
  border: 1px solid var(--vp-c-divider);
  border-radius: 8px;
  overflow: hidden;
  background: var(--vp-c-bg);
}

.ps-code-demo__header {
  padding: 12px 16px;
  border-bottom: 1px solid var(--vp-c-divider);
  background: var(--vp-c-bg-soft);
}

.ps-code-demo__title {
  font-size: 14px;
  font-weight: 600;
  color: var(--vp-c-text-1);
}

.ps-code-demo__desc {
  margin: 4px 0 0;
  font-size: 13px;
  color: var(--vp-c-text-2);
}

.ps-code-demo__preview {
  background: var(--vp-c-bg);
}

.ps-code-demo__iframe {
  display: block;
  width: 100%;
  border: 0;
  background: var(--vp-c-bg);
}

.ps-code-demo__toolbar {
  display: flex;
  justify-content: flex-end;
  align-items: center;
  padding: 6px 12px;
  border-top: 1px solid var(--vp-c-divider);
  background: var(--vp-c-bg-soft);
}

.ps-code-demo__actions {
  display: flex;
  align-items: center;
  gap: 4px;
}

.ps-code-demo__code {
  border-top: 1px solid var(--vp-c-divider);
  /* 展开后固定最大高度，长代码在容器内滚动查看，不无限拉高页面 */
  max-height: 480px;
  overflow-y: auto;
}

.ps-code-demo__files {
  position: sticky;
  top: 0;
  z-index: 1;
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  background: var(--vp-c-bg-soft);
  border-bottom: 1px solid var(--vp-c-divider);
}

.ps-code-demo__shiki :deep(pre.shiki) {
  margin: 0;
  padding: 14px 0;
  overflow-x: auto;
  font-family: var(--vp-font-family-mono);
  font-size: 13px;
  line-height: 1.6;
}

.ps-code-demo__shiki :deep(code) {
  display: block;
  padding: 0;
  background: transparent;
  counter-reset: shiki-line;
}

/* 保持 Shiki 默认的行内 .line：span 之间的 \n 文本节点已产生换行，
 * 若改成 block 会出现「块级换行 + \n 换行」的双重行距 */
.ps-code-demo__shiki :deep(.line) {
  display: inline;
}

.ps-code-demo__shiki :deep(.line::before) {
  counter-increment: shiki-line;
  content: counter(shiki-line);
  display: inline-block;
  width: 40px;
  margin-right: 14px;
  padding-right: 12px;
  text-align: right;
  color: var(--vp-c-text-3);
  border-right: 1px solid var(--vp-c-divider);
  user-select: none;
}
</style>
