<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref, watch } from 'vue'

import { buildSampleInput } from '@/core/data-source'
import { useEditorContext } from '@/designer/context/editor-context'
import { useDocumentActions } from '@/designer/services/document-actions'

import Icon from '../../ui/icon.vue'

const ctx = useEditorContext()
const store = ctx.store()
const { renderPreviewHtml } = useDocumentActions(ctx)

const frameRef = ref<HTMLIFrameElement | null>(null)
const loading = ref(false)
const error = ref('')
const warnings = ref<string[]>([])
const dataPanelOpen = ref(false)
const inputJson = ref('')
const jsonError = ref('')

/** 当前文本对应的合法输入（解析失败时沿用上次成功值） */
let parsedInput: Record<string, unknown> = {}
let renderTimer: ReturnType<typeof setTimeout> | undefined
let renderVersion = 0

onBeforeUnmount(function () {
  clearTimeout(renderTimer)
  renderVersion += 1
})

watch(
  function () {
    return store.ui.activeDialog.name
  },
  async function (name) {
    if (name !== 'preview') {
      clearTimeout(renderTimer)
      renderVersion += 1
      return
    }
    inputJson.value = JSON.stringify(
      buildSampleInput(store.document.data),
      null,
      2,
    )
    parsedInput = safeParse(inputJson.value) ?? {}
    dataPanelOpen.value = false
    await renderPreview()
  },
  { immediate: true },
)

/** 输入变化后自动重渲染（防抖，JSON 解析错误只提示不中断） */
watch(inputJson, function (text) {
  clearTimeout(renderTimer)
  renderTimer = setTimeout(async function () {
    if (store.ui.activeDialog.name !== 'preview') {
      return
    }
    const parsed = safeParse(text)
    if (!parsed) {
      return
    }
    parsedInput = parsed
    await renderPreview()
  }, 700)
})

function safeParse(text: string): null | Record<string, unknown> {
  try {
    const parsed = JSON.parse(text) as unknown
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      jsonError.value = '打印数据必须是 JSON 对象（键 = 数据源键名）'
      return null
    }
    jsonError.value = ''
    return parsed as Record<string, unknown>
  } catch (err) {
    jsonError.value = `JSON 解析失败：${err instanceof Error ? err.message : '格式不正确'}`
    return null
  }
}

async function renderPreview(): Promise<void> {
  const version = ++renderVersion
  loading.value = true
  error.value = ''
  try {
    const { html, warnings: items } = await renderPreviewHtml(parsedInput)
    if (version !== renderVersion) {
      return
    }
    warnings.value = items
    loading.value = false
    await nextTick()
    if (version === renderVersion && frameRef.value) {
      frameRef.value.srcdoc = html
    }
  } catch (err) {
    if (version !== renderVersion) {
      return
    }
    loading.value = false
    error.value = `HTML 解析失败：${err instanceof Error ? err.message : '未知错误'}`
    await ctx.errors.capture(err, { source: 'preview.render' })
  }
}

function toggleDataPanel(): void {
  dataPanelOpen.value = !dataPanelOpen.value
}

function resetToSample(): void {
  inputJson.value = JSON.stringify(
    buildSampleInput(store.document.data),
    null,
    2,
  )
}

function printFrame(): void {
  const target = frameRef.value?.contentWindow
  if (target) {
    target.focus()
    target.print()
  }
}
</script>

<template>
  <teleport to="body">
    <div
      v-if="store.ui.activeDialog.name === 'preview'"
      class="fixed inset-0 z-[1050] flex items-center justify-center bg-black/60"
      @pointerdown.self="store.ui.closeDialog()"
    >
      <div
        class="flex h-[86vh] w-[86vw] flex-col overflow-hidden rounded-[3px] border border-edge bg-panel shadow-2xl"
      >
        <div
          class="flex h-10 shrink-0 items-center gap-2 border-b border-edge px-3"
        >
          <icon name="eye" class="h-4 w-4 text-accent" />
          <span class="text-[12px] text-ink">打印预览（数据已注入）</span>
          <div class="flex-1"></div>
          <button
            class="dialog-btn"
            :class="{ 'border-accent text-accent': dataPanelOpen }"
            @click="toggleDataPanel"
          >
            <icon name="database" class="mr-1 inline h-3 w-3" />
            打印数据
          </button>
          <button class="dialog-btn" :disabled="loading" @click="printFrame">
            打印
          </button>
          <button class="dialog-btn" @click="store.ui.closeDialog()">
            关闭
          </button>
        </div>

        <div
          v-if="warnings.length > 0"
          class="shrink-0 bg-accent/10 px-3 py-1.5 text-[11px] leading-5 text-accent"
        >
          {{ warnings.length }} 条绑定警告：{{ warnings[0]
          }}{{ warnings.length > 1 ? ` 等 ${warnings.length} 条` : '' }}
        </div>

        <div class="relative min-h-0 flex-1 bg-canvas">
          <div
            v-if="loading"
            class="absolute inset-0 flex items-center justify-center text-[12px] text-ink-dim"
          >
            正在生成 HTML…
          </div>
          <div
            v-else-if="error"
            class="absolute inset-0 flex items-center justify-center px-8 text-center text-[12px] text-danger"
          >
            {{ error }}
          </div>
          <iframe
            v-else
            ref="frameRef"
            title="打印预览"
            class="h-full w-full border-0 bg-white"
            sandbox="allow-same-origin allow-modals"
          ></iframe>
        </div>

        <div
          v-if="dataPanelOpen"
          class="shrink-0 border-t border-edge px-3 py-2"
        >
          <div class="mb-1 flex items-center gap-2">
            <span class="text-[11px] text-ink">
              打印数据（JSON，注入 input —— dataSources 的键即顶层键）
            </span>
            <button class="dialog-btn" @click="resetToSample">
              恢复示例数据
            </button>
            <p v-if="jsonError" class="text-[11px] text-danger">
              {{ jsonError }}
            </p>
            <div class="flex-1"></div>
          </div>
          <textarea
            v-model="inputJson"
            class="h-[130px] w-full resize-y rounded-sm border border-edge bg-panel-3 p-2 font-mono text-[11px] leading-5 text-ink outline-none focus:border-accent"
            spellcheck="false"
          ></textarea>
        </div>
      </div>
    </div>
  </teleport>
</template>

<style scoped>
.dialog-btn {
  border-radius: 4px;
  border: 1px solid var(--color-edge);
  background: var(--color-panel-3);
  padding: 4px 12px;
  font-size: 12px;
  color: var(--color-ink);
}

.dialog-btn:hover:not(:disabled) {
  border-color: var(--color-accent);
}
</style>
