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
const connectionDot = computed(() => {
  if (state.value === 'ready') return 'bg-success'
  if (state.value === 'disconnected') return 'bg-t-muted'
  return 'bg-warning'
})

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
    <div class="grid gap-3">
      <slot name="input" />

      <section class="grid gap-3">
        <h4 class="m-0 text-base font-semibold text-t-base">网页打印</h4>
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
        <p
          v-if="!templatesLoading && !templates.length"
          class="m-0 text-xs text-t-secondary"
        >
          暂无模板，
          <t-link theme="primary" @click="manageTemplates">前往模板管理</t-link>
        </p>
        <p v-else-if="selected && !hasContent" class="m-0 text-xs text-warning">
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

      <section class="grid gap-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h4 class="m-0 text-base font-semibold text-t-base">桌面客户端</h4>
          <t-space :size="8" break-line>
            <t-button size="small" variant="outline" @click="openDownloadPage">
              <template #icon><download-icon /></template>
              下载客户端
            </t-button>
            <t-button
              v-if="state === 'disconnected' || state === 'connecting'"
              size="small"
              theme="primary"
              variant="outline"
              :loading="connecting"
              :disabled="desktopBusy"
              @click="connect"
            >
              连接客户端
            </t-button>
            <t-button
              v-else-if="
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
        <p class="m-0 flex items-center gap-2 text-xs text-t-secondary">
          <span
            class="size-2 rounded-full"
            :class="connectionDot"
            aria-hidden="true"
          ></span>
          <span>连接状态：{{ stateLabel }}</span>
        </p>
        <p v-if="state === 'disconnected'" class="m-0 text-xs text-t-secondary">
          {{ connectionHint || '请启动桌面客户端，然后点击「连接客户端」。' }}
        </p>
        <p
          v-else-if="state === 'connecting'"
          class="m-0 text-xs text-t-secondary"
        >
          请在桌面客户端确认网页来源并授权。
        </p>
        <p
          v-else-if="state === 'reconnecting'"
          class="m-0 text-xs text-t-secondary"
        >
          正在重新连接，请确认桌面客户端已启动；连接前无法打印。
        </p>
        <p
          v-else-if="state === 'authorization-required'"
          class="m-0 text-xs text-t-secondary"
        >
          {{
            connectionHint ||
            '请在桌面客户端确认授权；启用配对码时，请生成六位码后输入。'
          }}
        </p>
        <p v-else class="m-0 text-xs text-t-secondary">
          已授权，可获取打印机或提交打印任务。
        </p>
        <div
          class="grid grid-cols-[3.5rem_minmax(0,1fr)_auto] items-center gap-3"
        >
          <span class="text-xs text-t-secondary">配对码</span>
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
        <div
          class="grid grid-cols-[3.5rem_minmax(0,1fr)_auto] items-center gap-3"
        >
          <span class="text-xs text-t-secondary">打印机</span>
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
        <p v-if="state !== 'ready'" class="m-0 text-xs text-t-secondary">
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
        <p v-if="lastJob" class="m-0 text-xs text-t-base">{{ lastJob }}</p>
      </section>
    </div>
  </t-dialog>
</template>
