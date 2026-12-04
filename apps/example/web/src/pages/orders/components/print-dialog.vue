<script setup lang="ts">
import { DownloadIcon } from 'tdesign-icons-vue-next'
import { computed } from 'vue'
import { useRouter } from 'vue-router'

import type { TemplateRecord } from '@/api'

import { CoreRouteNameEnum } from '@/router/constants/route-enum'

import { useBrowserPrinting } from '../composables/use-browser-printing'
import { useDesktopPrinting } from '../composables/use-desktop-printing'
import { usePrintTemplates } from '../composables/use-print-templates'
import { hasVisibleElements } from '../utils/order-template'

const DESKTOP_DOWNLOAD_URL = 'https://github.com/ryanexo/print-studio/releases'

const props = defineProps<{ input: Record<string, unknown> | undefined }>()
const visible = defineModel<boolean>('visible', { required: true })
const router = useRouter()
const { selected, templateId, templates, templatesLoading } =
  usePrintTemplates(visible)
const { browserBusy, browserPrint, preview } = useBrowserPrinting(
  visible,
  current,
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
const templateOptions = computed(() =>
  templates.value.map((template) => {
    return { label: template.name, value: template.id }
  }),
)
const printerOptions = computed(() =>
  printers.value.map((printer) => {
    return { label: printer.displayName, value: printer.id }
  }),
)

function current() {
  if (!selected.value || !props.input || !hasContent.value) {
    throw new Error('请选择包含打印内容的模板')
  }
  // Vue refs expose proxies; Studio and Bridge receive a detached, serializable snapshot.
  return {
    document: JSON.parse(
      JSON.stringify(selected.value.document),
    ) as TemplateRecord['document'],
    input: JSON.parse(JSON.stringify(props.input)) as Record<string, unknown>,
  }
}

function openDownloadPage(): void {
  window.open(DESKTOP_DOWNLOAD_URL, '_blank', 'noopener,noreferrer')
}

function manageTemplates(): void {
  visible.value = false
  void router.push({ name: CoreRouteNameEnum.Templates })
}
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

      <section class="print-dialog__block">
        <h4 class="print-dialog__title">网页打印</h4>
        <t-form label-align="top">
          <t-form-item label="打印模板">
            <t-select
              v-model="templateId"
              :loading="templatesLoading"
              placeholder="请选择模板"
              :options="templateOptions"
            />
          </t-form-item>
        </t-form>
        <p v-if="!templatesLoading && !templates.length" class="hint">
          暂无模板，
          <t-link theme="primary" @click="manageTemplates">前往模板管理</t-link>
        </p>
        <p v-else-if="selected && !hasContent" class="hint hint--warning">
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
      </section>

      <t-divider />

      <section class="print-dialog__block">
        <div class="print-dialog__client-heading">
          <h4 class="print-dialog__title">桌面客户端</h4>
          <t-space :size="8">
            <t-button size="small" variant="outline" @click="openDownloadPage">
              <template #icon><download-icon /></template>
              下载客户端
            </t-button>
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
          </t-space>
        </div>
        <p class="print-dialog__status">
          <span
            class="print-dialog__status-dot"
            :class="`print-dialog__status-dot--${state}`"
          ></span>
          <span>连接状态：{{ stateLabel }}</span>
        </p>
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
        <div class="print-dialog__field">
          <span class="print-dialog__field-label">配对码</span>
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
        <div class="print-dialog__field">
          <span class="print-dialog__field-label">打印机</span>
          <t-select
            v-model="printerId"
            clearable
            placeholder="客户端默认打印机"
            :disabled="state !== 'ready' || desktopBusy"
            :options="printerOptions"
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
        <p v-if="lastJob" class="hint hint--job">{{ lastJob }}</p>
      </section>
    </div>
  </t-dialog>
</template>

<style scoped>
.print-dialog {
  display: grid;
  gap: var(--td-comp-margin-s);
}

.print-dialog__block {
  display: grid;
  gap: var(--td-comp-margin-s);
}

.print-dialog__title {
  margin: 0;
  color: var(--td-text-color-primary);
  font-size: var(--td-font-size-title-medium);
  font-weight: 600;
}

.print-dialog__client-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.print-dialog__status {
  display: flex;
  align-items: center;
  gap: var(--td-comp-margin-xs);
  margin: 0;
  color: var(--td-text-color-secondary);
  font-size: var(--td-font-size-body-small);
}

.print-dialog__status-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--td-gray-color-5);
}

.print-dialog__status-dot--ready {
  background: var(--td-success-color);
}

.print-dialog__status-dot--connecting,
.print-dialog__status-dot--reconnecting,
.print-dialog__status-dot--authorization-required {
  background: var(--td-warning-color);
}

.print-dialog__field {
  display: grid;
  grid-template-columns: 56px 1fr auto;
  align-items: center;
  gap: var(--td-comp-margin-s);
}

.print-dialog__field-label {
  color: var(--td-text-color-secondary);
  font-size: var(--td-font-size-body-small);
}

.hint,
.hint--warning,
.hint--job {
  color: var(--td-text-color-secondary);
  font-size: var(--td-font-size-body-small);
  margin: 0;
}

.hint--warning {
  color: var(--td-warning-color);
}

.hint--job {
  color: var(--td-text-color-primary);
}
</style>
