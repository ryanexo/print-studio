<script setup lang="ts">
import { CopyIcon } from 'tdesign-icons-vue-next'
import { Button as TButton, Tooltip as TTooltip } from 'tdesign-vue-next'
import { useData, withBase } from 'vitepress'
import { computed, onMounted, onScopeDispose, ref, watch } from 'vue'

import { findEditorExample } from '../../../playground/editor/editor-examples'

const props = withDefaults(
  defineProps<{
    description?: string
    height?: number
    id: string
    initiallyExpanded?: boolean
    title?: string
  }>(),
  { height: 470, initiallyExpanded: true },
)

const { isDark } = useData()
const example = computed(() => findEditorExample(props.id))
const fileNames = computed(() => Object.keys(example.value?.files ?? {}))
const activeFile = ref('main.ts')
const expanded = ref(props.initiallyExpanded)
const feedback = ref('')
const frame = ref<HTMLIFrameElement>()
const frameKey = ref(0)
const highlightedHtml = ref('')
let feedbackTimer: number | undefined

const statusLabels = {
  idle: '待运行',
  running: '运行中…',
  done: '运行完成',
  error: '运行出错',
}
const status = ref<keyof typeof statusLabels>('idle')
const displayTitle = computed(
  () => props.title || example.value?.label || props.id,
)
const currentCode = computed(() => example.value?.files[activeFile.value] ?? '')

function playgroundUrl(mode: 'editor' | 'preview') {
  return withBase(
    `/playground/index.html?${new URLSearchParams({ example: props.id, mode })}`,
  )
}

function receiveStatus(event: MessageEvent) {
  const data = event.data
  if (
    event.origin !== window.location.origin ||
    event.source !== frame.value?.contentWindow ||
    data?.source !== 'print-studio-demo'
  )
    return
  if (
    typeof data.status === 'string' &&
    Object.hasOwn(statusLabels, data.status)
  ) {
    status.value = data.status as keyof typeof statusLabels
  }
}

onMounted(() => {
  window.addEventListener('message', receiveStatus)
  watch(
    [currentCode, activeFile, isDark, expanded],
    async ([code, file, dark, open], _, onCleanup) => {
      let stale = false
      onCleanup(() => {
        stale = true
      })
      highlightedHtml.value = ''
      if (!open || !code) return
      try {
        const { codeToHtml } = await import('shiki')
        const html = await codeToHtml(code, {
          lang: file.endsWith('.json') ? 'json' : 'ts',
          theme: dark ? 'github-dark' : 'github-light',
        })
        if (!stale) highlightedHtml.value = html
      } catch {
        // 高亮不可用时保留原始源码。
      }
    },
    { immediate: true },
  )
})

onScopeDispose(() => {
  if (typeof window !== 'undefined')
    window.removeEventListener('message', receiveStatus)
  clearTimeout(feedbackTimer)
})

function reloadPreview() {
  status.value = 'idle'
  frameKey.value += 1
}

async function copyCode() {
  try {
    await navigator.clipboard.writeText(currentCode.value)
    feedback.value = '已复制'
  } catch {
    feedback.value = '无法访问剪贴板，请手动复制。'
  }
  clearTimeout(feedbackTimer)
  feedbackTimer = window.setTimeout(() => {
    feedback.value = ''
  }, 2000)
}
</script>

<template>
  <div class="ps-code-demo">
    <div class="ps-code-demo__header">
      <div class="ps-code-demo__title">{{ displayTitle }}</div>
      <p v-if="description" class="ps-code-demo__desc">{{ description }}</p>
    </div>
    <div
      class="ps-code-demo__body"
      :class="{ 'ps-code-demo__body--split': expanded }"
      :style="{ '--ps-demo-height': `${height}px` }"
    >
      <section v-if="expanded" class="ps-code-demo__code" aria-label="示例源码">
        <div class="ps-code-demo__filebar">
          <div class="ps-code-demo__files" role="group" aria-label="示例文件">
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
          <div class="ps-code-demo__copy">
            <TTooltip :content="feedback || '复制代码'" placement="top">
              <TButton
                aria-label="复制代码"
                shape="square"
                size="small"
                variant="text"
                @click="copyCode"
              >
                <template #icon><CopyIcon /></template>
              </TButton>
            </TTooltip>
          </div>
        </div>
        <div class="ps-code-demo__source">
          <!-- eslint-disable vue/no-v-html -- Shiki 对示例源码中的 HTML 字符进行转义。 -->
          <div
            v-if="highlightedHtml"
            class="ps-code-demo__shiki"
            v-html="highlightedHtml"
          ></div>
          <!-- eslint-enable vue/no-v-html -->
          <pre
            v-else
            class="ps-code-demo__fallback"
          ><code>{{ currentCode }}</code></pre>
        </div>
      </section>
      <div class="ps-code-demo__preview">
        <ClientOnly>
          <iframe
            :key="frameKey"
            ref="frame"
            class="ps-code-demo__iframe"
            :src="playgroundUrl('preview')"
            :title="displayTitle"
            loading="lazy"
          ></iframe>
        </ClientOnly>
      </div>
    </div>
    <div class="ps-code-demo__toolbar">
      <span class="ps-code-demo__status" role="status" :data-status="status">
        {{ feedback || statusLabels[status] }}
      </span>
      <div class="ps-code-demo__actions">
        <TButton variant="text" size="small" @click="reloadPreview">
          重置预览
        </TButton>
        <TButton
          variant="text"
          size="small"
          :aria-expanded="expanded"
          @click="expanded = !expanded"
        >
          {{ expanded ? '折叠代码' : '展开代码' }}
        </TButton>
        <TButton
          variant="text"
          size="small"
          tag="a"
          :href="playgroundUrl('editor')"
          target="_blank"
          rel="noopener"
        >
          在 Playground 运行 ↗
        </TButton>
      </div>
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

.ps-code-demo__toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 4px;
  padding: 4px 8px;
  border-top: 1px solid var(--vp-c-divider);
  background: var(--vp-c-bg-soft);
}

.ps-code-demo__filebar {
  position: relative;
  flex: none;
  padding-inline-end: 36px;
  border-bottom: 1px solid var(--vp-c-divider);
}

.ps-code-demo__files {
  display: flex;
  align-items: center;
  overflow-x: auto;
  padding: 4px;
}

.ps-code-demo__copy {
  position: absolute;
  inset-block-start: 4px;
  inset-inline-end: 4px;
}

.ps-code-demo__source {
  flex: 1 1 auto;
  min-height: 0;
  overflow: auto;
}

.ps-code-demo__actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: 4px;
  margin-left: auto;
}

.ps-code-demo__body {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  height: var(--ps-demo-height);
}

.ps-code-demo__body--split {
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
}

.ps-code-demo__status {
  color: var(--vp-c-text-2);
  font-size: 13px;
  padding: 0 4px;
}

.ps-code-demo__status[data-status='error'] {
  color: var(--vp-c-danger-1);
}

.ps-code-demo__code {
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border-right: 1px solid var(--vp-c-divider);
  background: var(--vp-c-bg);
}

.ps-code-demo__preview {
  min-width: 0;
  min-height: 0;
  background: var(--vp-c-bg);
}

.ps-code-demo__iframe {
  display: block;
  width: 100%;
  height: 100%;
  border: 0;
  background: var(--vp-c-bg);
}

.ps-code-demo__fallback,
.ps-code-demo__shiki :deep(pre.shiki) {
  margin: 0;
  padding: 14px 0;
  overflow-x: auto;
  font-family: var(--vp-font-family-mono);
  font-size: 13px;
  line-height: 1.6;
}

.ps-code-demo__fallback > code,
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
