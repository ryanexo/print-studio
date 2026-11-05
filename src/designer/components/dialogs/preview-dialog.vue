<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref, watch } from 'vue'

import { BaseDialog } from '@/components/base-dialog'
import { buildSampleInput } from '@/core/data-source'
import { useEditorContext } from '@/designer/context/editor-context'
import { useDocumentActions } from '@/designer/services/document-actions'
import { trans } from '@/locales/runtime'

import Icon from '../../ui/icon.vue'

const ctx = useEditorContext()
const store = ctx.store()
const { renderPreviewHtml } = useDocumentActions(ctx)

const frameRef = ref<HTMLIFrameElement | null>(null)
const loading = ref(false)
const renderError = ref<null | { detail: string }>(null)
const warnings = ref<string[]>([])
const dataPanelOpen = ref(false)
const inputJson = ref('')
const jsonErrorKey = ref('')
const jsonErrorDetail = ref('')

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
      jsonErrorKey.value = 'designer.previewDialog.objectRequiredMessage'
      return null
    }
    jsonErrorKey.value = ''
    return parsed as Record<string, unknown>
  } catch (err) {
    jsonErrorKey.value = 'designer.previewDialog.jsonParseFailedMessage'
    jsonErrorDetail.value = err instanceof Error ? err.message : ''
    return null
  }
}

async function renderPreview(): Promise<void> {
  const version = ++renderVersion
  loading.value = true
  renderError.value = null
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
    renderError.value = { detail: err instanceof Error ? err.message : '' }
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
  <base-dialog
    :visible="store.ui.activeDialog.name === 'preview'"
    :title="trans('designer.previewDialog.dialogTitle')"
    width="86vw"
    height="86dvh"
    :body-padding="false"
    :footer="false"
    @close="store.ui.closeDialog()"
  >
    <template #header>
      <icon name="eye" class="h-4 w-4 text-accent" />
      <span class="text-[12px] text-ink">
        {{ trans('designer.previewDialog.injectedPreviewLabel') }}
      </span>
    </template>
    <template #header-actions>
      <t-button
        :theme="dataPanelOpen ? 'primary' : 'default'"
        variant="outline"
        @click="toggleDataPanel"
      >
        <icon name="database" class="mr-1 inline h-3 w-3" />
        {{ trans('designer.previewDialog.printDataButton') }}
      </t-button>
      <t-button :disabled="loading" @click="printFrame">
        {{ trans('designer.previewDialog.printButton') }}
      </t-button>
    </template>

    <div
      v-if="warnings.length > 0"
      class="shrink-0 bg-accent/10 px-3 py-1.5 text-[11px] leading-5 text-accent"
    >
      {{
        trans(
          warnings.length > 1
            ? 'designer.previewDialog.multipleWarningsSummary'
            : 'designer.previewDialog.singleWarningSummary',
          { count: warnings.length, warning: warnings[0] },
        )
      }}
    </div>

    <div class="relative min-h-0 flex-1 bg-canvas">
      <div
        v-if="loading"
        class="absolute inset-0 flex items-center justify-center text-[12px] text-ink-dim"
      >
        {{ trans('designer.previewDialog.generatingHtmlMessage') }}
      </div>
      <div
        v-else-if="renderError"
        class="absolute inset-0 flex items-center justify-center px-8 text-center text-[12px] text-danger"
      >
        {{
          trans('designer.previewDialog.htmlParseFailedMessage', {
            errorMessage:
              renderError.detail ||
              trans('designer.previewDialog.unknownErrorMessage'),
          })
        }}
      </div>
      <iframe
        v-else
        ref="frameRef"
        :title="trans('designer.previewDialog.dialogTitle')"
        class="h-full w-full border-0 bg-white"
        sandbox="allow-same-origin allow-modals"
      ></iframe>
    </div>

    <div
      v-if="dataPanelOpen"
      class="max-h-[40%] shrink-0 overflow-auto border-t border-edge px-3 py-2"
    >
      <div class="mb-1 flex items-center gap-2">
        <span class="text-[11px] text-ink">
          {{ trans('designer.previewDialog.printDataLabel') }}
        </span>
        <t-button variant="outline" @click="resetToSample">
          {{ trans('designer.previewDialog.restoreSampleButton') }}
        </t-button>
        <p v-if="jsonErrorKey" class="text-[11px] text-danger">
          {{
            trans(jsonErrorKey, {
              errorMessage:
                jsonErrorDetail ||
                trans('designer.previewDialog.invalidFormatMessage'),
            })
          }}
        </p>
        <div class="flex-1"></div>
      </div>
      <textarea
        v-model="inputJson"
        class="h-[130px] w-full resize-y rounded-sm border border-edge bg-panel-3 p-2 font-mono text-[11px] leading-5 text-ink outline-none focus:border-accent"
        spellcheck="false"
      ></textarea>
    </div>
  </base-dialog>
</template>
