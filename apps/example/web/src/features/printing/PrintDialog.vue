<script setup lang="ts">
import type { Designer } from '@printstack/print-studio'
import type { Printer } from '@printstack/print-studio/printer'

import { createDesigner } from '@printstack/print-studio'
import { createPrinter } from '@printstack/print-studio/printer'
import { MessagePlugin } from 'tdesign-vue-next'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useRouter } from 'vue-router'

import type { TemplateRecord } from './api'

import { errorMessage } from '../../platform/http'
import { printingApi } from './api'
import { hasVisibleElements } from './order-template'
import { useDesktopPrinting } from './useDesktopPrinting'

const props = defineProps<{ input: Record<string, unknown> | undefined }>()
const visible = defineModel<boolean>('visible', { required: true })
const router = useRouter()
const templates = ref<TemplateRecord[]>([])
const templateId = ref('')
const templatesLoading = ref(false)
const browserBusy = ref(false)
const selected = computed(() =>
  templates.value.find((template) => template.id === templateId.value),
)
const hasContent = computed(() => {
  const document = selected.value?.document
  return document ? hasVisibleElements(document) : false
})
const canOutput = computed(
  () =>
    !!selected.value &&
    !!props.input &&
    hasContent.value &&
    !templatesLoading.value &&
    !browserBusy.value,
)
const {
  busy: desktopBusy,
  canDesktopPrint,
  canPair,
  connect,
  connecting,
  connectionHint,
  desktop,
  lastJob,
  listPrinters,
  pair,
  pairingCode,
  printerId,
  printers,
  state,
  stateLabel,
} = useDesktopPrinting(visible, canOutput, current)
let loadId = 0
let previewStudio: Designer | undefined
let browserPrinter: Printer | undefined
async function runBrowserOutput(action: () => Promise<void>) {
  if (browserBusy.value) return
  browserBusy.value = true
  try {
    await action()
  } catch (error) {
    MessagePlugin.error(errorMessage(error))
  } finally {
    browserBusy.value = false
  }
}
watch(visible, (open) => {
  const request = ++loadId
  if (!open) {
    closePreview()
    return
  }
  templatesLoading.value = true
  void printingApi
    .templates()
    .then((loaded) => {
      if (request !== loadId || !visible.value) return
      templates.value = loaded
      if (!loaded.some((template) => template.id === templateId.value))
        templateId.value =
          loaded.find((template) => template.id === 'contract')?.id ??
          loaded[0]?.id ??
          ''
    })
    .catch((error) => {
      if (request === loadId) {
        templates.value = []
        MessagePlugin.error(errorMessage(error))
      }
    })
    .finally(() => {
      if (request === loadId) templatesLoading.value = false
    })
})
function current() {
  if (!selected.value || !props.input || !hasContent.value)
    throw new Error('请选择包含打印内容的模板')
  // Vue refs expose proxies; Studio and Bridge receive a detached, serializable snapshot.
  return {
    document: JSON.parse(
      JSON.stringify(selected.value.document),
    ) as TemplateRecord['document'],
    input: JSON.parse(JSON.stringify(props.input)) as Record<string, unknown>,
  }
}
function closePreview() {
  previewStudio?.dispose()
  previewStudio = undefined
}
async function preview() {
  await runBrowserOutput(async () => {
    const { document, input } = current()
    closePreview()
    const studio = createDesigner({ initialDocument: document, storage: false })
    previewStudio = studio
    try {
      const handle = await studio.preview(input, { mode: 'designer' })
      if (previewStudio === studio && handle.warnings.length)
        MessagePlugin.warning(
          `预览有 ${handle.warnings.length} 条提示：${handle.warnings[0]}`,
        )
    } catch (error) {
      if (previewStudio !== studio) return
      closePreview()
      throw error
    }
  })
}
async function browserPrint() {
  await runBrowserOutput(async () => {
    const { document, input } = current()
    browserPrinter ??= createPrinter()
    const result = await browserPrinter.print(document, input, {
      target: 'browser',
    })
    if (result?.warnings?.length)
      MessagePlugin.warning(
        `打印有 ${result.warnings.length} 条提示：${result.warnings[0]}`,
      )
    else MessagePlugin.success('已调起浏览器打印')
  })
}
function manageTemplates() {
  visible.value = false
  void router.push('/templates')
}
onBeforeUnmount(() => {
  ++loadId
  closePreview()
  browserPrinter?.dispose()
})
</script>

<template>
  <t-dialog
    v-model:visible="visible"
    header="打印订单"
    :footer="false"
    width="640px"
  >
    <div class="print-dialog">
      <slot name="input" />
      <t-form label-align="top">
        <t-form-item label="打印模板">
          <t-select
            v-model="templateId"
            :loading="templatesLoading"
            placeholder="请选择模板"
            :options="templates.map((t) => ({ label: t.name, value: t.id }))"
          />
        </t-form-item>
      </t-form>
      <p v-if="!templatesLoading && !templates.length" class="hint">
        暂无模板，
        <t-link theme="primary" @click="manageTemplates">前往模板管理</t-link>
      </p>
      <p v-else-if="selected && !hasContent" class="hint warning">
        模板没有可打印内容，请先在模板管理中设计。
      </p>
      <t-space break-line>
        <t-button variant="outline" :disabled="!canOutput" @click="preview">
          网页预览
        </t-button>
        <t-button
          variant="outline"
          :disabled="!canOutput"
          @click="browserPrint"
        >
          网页打印
        </t-button>
      </t-space>
      <section class="client-section">
        <div class="client-heading">
          <div>
            <strong>桌面客户端</strong>
            <p>连接状态：{{ stateLabel }}</p>
          </div>
          <t-button
            v-if="
              state === 'authorization-required' &&
              connectionHint &&
              !connecting
            "
            size="small"
            variant="outline"
            @click="connect"
          >
            重试授权
          </t-button>
        </div>
        <p v-if="state === 'disconnected'" class="hint">
          {{ connectionHint || '客户端未连接，请检查桌面客户端。' }}
        </p>
        <p v-else-if="state === 'connecting'" class="hint">
          请在桌面客户端确认网页来源并授权。
        </p>
        <p v-else-if="state === 'reconnecting'" class="hint">
          正在尝试连接，请确认桌面客户端已启动；连接前无法打印。
        </p>
        <p v-else-if="state === 'authorization-required'" class="hint">
          {{
            connectionHint ||
            '请在桌面客户端确认授权；启用配对码时，请生成六位码后输入。'
          }}
        </p>
        <p v-else class="hint">已授权，可获取打印机或提交打印任务。</p>
        <div class="pair-row">
          <t-input
            v-model="pairingCode"
            maxlength="6"
            placeholder="六位配对码"
            :disabled="
              state !== 'authorization-required' || connecting || desktopBusy
            "
          />
          <t-button variant="outline" :disabled="!canPair" @click="pair">
            配对
          </t-button>
        </div>
        <div class="pair-row">
          <t-select
            v-model="printerId"
            clearable
            placeholder="客户端默认打印机"
            :disabled="state !== 'ready' || desktopBusy"
            :options="
              printers.map((p) => ({ label: p.displayName, value: p.id }))
            "
          />
          <t-button
            variant="outline"
            :disabled="state !== 'ready' || desktopBusy"
            @click="listPrinters"
          >
            获取打印机
          </t-button>
        </div>
        <p v-if="state !== 'ready'" class="hint">
          客户端打印需要先连接并完成授权。
        </p>
        <t-space break-line>
          <t-button :disabled="!canDesktopPrint" @click="desktop('preview')">
            客户端预览打印
          </t-button>
          <t-button
            variant="outline"
            :disabled="!canDesktopPrint"
            @click="desktop('silent')"
          >
            客户端静默打印
          </t-button>
        </t-space>
        <p v-if="lastJob" class="hint">{{ lastJob }}</p>
      </section>
    </div>
  </t-dialog>
</template>
<style scoped>
.print-dialog {
  display: grid;
  gap: 16px;
}
.client-section {
  border-top: 1px solid #e7e9ed;
  padding-top: 18px;
}
.client-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.client-heading p,
.hint,
.availability {
  color: #697586;
  font-size: 13px;
  margin: 6px 0 0;
}
.availability {
  display: flex;
  justify-content: space-between;
  gap: 12px;
}
.warning {
  color: #ad5e00;
}
.pair-row {
  display: flex;
  gap: 8px;
  margin: 12px 0;
}
.pair-row :deep(.t-input),
.pair-row :deep(.t-select) {
  flex: 1;
}
</style>
