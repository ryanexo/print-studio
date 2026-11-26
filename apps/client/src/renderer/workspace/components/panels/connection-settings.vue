<script setup lang="ts">
import { v7 as uuidv7 } from 'uuid'
import {
  computed,
  nextTick,
  onBeforeUnmount,
  ref,
  useId,
  watch,
  watchPostEffect,
} from 'vue'

import type { ConnectionConfig } from '@/shared/contracts'

import { trans } from '@/renderer/locales/runtime'
import {
  ClientBadge,
  ClientButton,
  ClientHint,
  SettingsField,
  SettingsRow,
  SettingsSection,
} from '@/renderer/ui'
import { requiresTls } from '@/shared/connection-validation'

import type { useDesktopWorkspace } from '../../composables/use-desktop-workspace'

import {
  createConnectionDraft,
  isAllowedOrigin,
  validateConnectionDraft,
} from '../../connection-draft'
import { useInteraction } from '../../interaction'

/** 编辑连接配置并展示当前生效的监听状态。 */
const props = defineProps<{
  workspace: ReturnType<typeof useDesktopWorkspace>
}>()
const {
  configure,
  configuring,
  info,
  originInput,
  savedConfig,
  selectTlsFile,
  serviceStatus,
  testListener,
} = props.workspace
const { dialog, message } = useInteraction()
const listenerDialogId = uuidv7()
const originDialogId = uuidv7()
const confirming = ref(false)
const testing = ref(false)
let listenerVersion = 0
watch([savedConfig, serviceStatus], () => listenerVersion++, { flush: 'sync' })
onBeforeUnmount(() => {
  listenerVersion++
  dialog.dismiss(listenerDialogId)
  dialog.dismiss(originDialogId)
})

const endpointId = useId()
const endpointControl = ref<HTMLElement>()
watchPostEffect(() => {
  const input = endpointControl.value?.querySelector('input')
  if (input) {
    input.id = endpointId
    input.setAttribute('aria-haspopup', 'dialog')
  }
})
const endpoint = computed(() => {
  if (!savedConfig.value) {
    return ''
  }
  const { host, port } = savedConfig.value
  return host.includes(':') ? `[${host}]:${port}` : `${host}:${port}`
})
const statusLabel = computed(
  () =>
    ({
      loading: 'client.workspace.statusLoading',
      running: 'client.configuration.running',
      unavailable: 'client.overview.unavailable',
    })[serviceStatus.value],
)

type TlsField = 'certificatePath' | 'keyPath'
const tlsPaths = ref({ certificatePath: '', keyPath: '' })
const tlsTouched = ref(false)
const picking = ref<TlsField>()
const pickerFailed = ref(false)
const busy = computed(() => configuring.value || !!picking.value)
const localOnly = computed(
  () => savedConfig.value && !requiresTls(savedConfig.value.host),
)
const tlsValidation = computed(() => {
  const current = savedConfig.value
  if (current) {
    return validateConnectionDraft({
      ...createConnectionDraft(current),
      ...tlsPaths.value,
    })
  }
  return undefined
})
watch(
  [() => savedConfig.value?.certificatePath, () => savedConfig.value?.keyPath],
  ([certificatePath, keyPath]) => {
    tlsPaths.value = {
      certificatePath: certificatePath ?? '',
      keyPath: keyPath ?? '',
    }
    tlsTouched.value = false
  },
  { immediate: true },
)

const originField = ref<InstanceType<typeof SettingsField>>()
const originList = ref<{ $el: HTMLElement }>()
const originTouched = ref(false)
const origins = computed(() => savedConfig.value?.allowedOrigins ?? [])
const pendingOrigin = computed(() => originInput.value.trim())
const originError = computed(() => {
  const origin = pendingOrigin.value
  if (!origin || !originTouched.value) {
    return undefined
  }
  if (!isAllowedOrigin(origin)) {
    return trans('client.configuration.invalidOrigin')
  }
  if (origins.value.includes(origin)) {
    return trans('client.configuration.duplicateOrigin')
  }
  return undefined
})

/** 仅提交本次操作涉及的配置，避免带入其他未完成的编辑。 */
async function applyConfig(
  changes: Partial<ConnectionConfig>,
): Promise<boolean> {
  const current = savedConfig.value
  if (!current || busy.value) {
    return false
  }
  const config = { ...current, ...changes }
  if (
    await configure({ ...config, allowedOrigins: [...config.allowedOrigins] })
  ) {
    return true
  }
  await message.error(trans('client.configuration.saveFailed'))
  return false
}

/** 修改监听端点，确认后立即应用。 */
async function editListener(): Promise<void> {
  const current = savedConfig.value
  if (!current || busy.value || confirming.value) {
    return
  }
  confirming.value = true
  try {
    const result = await dialog.open({
      address: { host: current.host, port: current.port },
      id: listenerDialogId,
      kind: 'listener',
    })
    if (
      !result ||
      typeof result !== 'object' ||
      (result.host === current.host && result.port === current.port)
    ) {
      return
    }
    if (
      requiresTls(result.host) &&
      (!current.certificatePath || !current.keyPath)
    ) {
      await message.error(trans('client.configuration.remoteTlsHint'))
      return
    }
    await applyConfig(result)
  } finally {
    confirming.value = false
  }
}

/** 测试当前端口，切换监听后不再提示旧结果。 */
async function testActiveListener(): Promise<void> {
  if (testing.value) {
    return
  }
  const version = listenerVersion
  testing.value = true
  try {
    const reachable = await testListener().catch(() => false)
    if (version === listenerVersion) {
      await message[reachable ? 'success' : 'error'](
        trans(
          reachable
            ? 'client.configuration.listenerReachable'
            : 'client.configuration.listenerUnreachable',
        ),
      )
    }
  } finally {
    testing.value = false
  }
}

/** 编辑完成后，在证书与私钥路径均有效时应用。 */
async function applyTls(): Promise<void> {
  const current = savedConfig.value
  if (!current || busy.value) {
    return
  }
  tlsTouched.value = true
  const config = tlsValidation.value?.config
  if (!config) {
    return
  }
  const { certificatePath, keyPath } = config
  if (
    (certificatePath === current.certificatePath &&
      keyPath === current.keyPath) ||
    (await applyConfig({ certificatePath, keyPath }))
  ) {
    tlsPaths.value = { certificatePath, keyPath }
    tlsTouched.value = false
  }
}

/** 在尝试应用 TLS 设置后显示路径校验反馈。 */
function tlsError(field: TlsField): string | undefined {
  const error = tlsValidation.value?.errors?.[field]
  return tlsTouched.value && error
    ? trans(`client.configuration.${error}`)
    : undefined
}

/** 选取 TLS 文件；取消时保留输入。 */
async function browse(field: TlsField): Promise<void> {
  if (busy.value) {
    return
  }
  picking.value = field
  pickerFailed.value = false
  let path: null | string = null
  try {
    path = await selectTlsFile()
  } catch {
    pickerFailed.value = true
  } finally {
    picking.value = undefined
  }
  if (path) {
    tlsPaths.value[field] = path
    await applyTls()
  }
}

/** 添加合法来源，失败时保留输入供重试。 */
async function addOrigin(event?: KeyboardEvent): Promise<void> {
  event?.preventDefault()
  const origin = pendingOrigin.value
  if (!origin || busy.value) {
    return
  }
  originTouched.value = true
  if (
    originError.value ||
    !(await applyConfig({ allowedOrigins: [...origins.value, origin] }))
  ) {
    return
  }
  originInput.value = ''
  originTouched.value = false
  await nextTick()
  originField.value?.focus()
  const list = originList.value?.$el
  if (list) {
    list.scrollTop = list.scrollHeight
  }
}

/** 警告并确认删除；应用后将焦点移到相邻项或输入框。 */
async function removeOrigin(origin: string): Promise<void> {
  if (busy.value || confirming.value) {
    return
  }
  confirming.value = true
  try {
    const result = await dialog.open({
      cancelLabel: trans('client.selection.cancel'),
      confirmLabel: trans('client.configuration.removeOrigin'),
      confirmTheme: 'danger',
      id: originDialogId,
      kind: 'notice',
      message: trans(
        origins.value.length === 1
          ? 'client.configuration.removeLastOriginConfirmMessage'
          : 'client.configuration.removeOriginConfirmMessage',
        { origin },
      ),
      title: trans('client.configuration.removeOriginConfirmTitle'),
    })
    const index = origins.value.indexOf(origin)
    if (
      result !== true ||
      index < 0 ||
      !(await applyConfig({
        allowedOrigins: origins.value.filter((item) => item !== origin),
      }))
    ) {
      return
    }
    await nextTick()
    const buttons =
      originList.value?.$el.querySelectorAll<HTMLButtonElement>('button')
    const neighbor = buttons?.[index] ?? buttons?.[index - 1]
    if (neighbor) {
      neighbor.focus()
    } else {
      originField.value?.focus()
    }
  } finally {
    confirming.value = false
  }
}
</script>

<template>
  <client-hint v-if="!savedConfig" empty>
    {{
      trans(
        serviceStatus === 'unavailable'
          ? 'client.overview.checkService'
          : 'client.configuration.loading',
      )
    }}
  </client-hint>
  <template v-else>
    <settings-section :title="trans('client.configuration.activeConnection')">
      <settings-row :label="trans('client.configuration.listenerStatus')">
        <client-badge :tone="serviceStatus === 'running' ? 'success' : ''">
          {{ trans(statusLabel) }}
        </client-badge>
      </settings-row>
      <settings-row :label="trans('client.connection.address')">
        <span class="block font-mono text-xs [overflow-wrap:anywhere]">
          {{ serviceStatus === 'running' ? (info?.url ?? '—') : '—' }}
        </span>
      </settings-row>
      <settings-row :label="trans('client.connection.count')">
        <span class="font-medium tabular-nums">
          {{ serviceStatus === 'running' ? (info?.connections ?? '—') : '—' }}
        </span>
      </settings-row>
      <settings-row
        :hint="trans('client.configuration.listenerTestScope')"
        :label="trans('client.configuration.connectivity')"
      >
        <client-button
          :disabled="testing || serviceStatus !== 'running'"
          :label="
            trans(
              testing
                ? 'client.configuration.testingListener'
                : 'client.configuration.testListener',
            )
          "
          @click="testActiveListener"
        />
      </settings-row>
    </settings-section>
    <settings-section
      :title="trans('client.configuration.listener')"
      :description="trans('client.configuration.listenerHint')"
    >
      <settings-row
        :control-id="endpointId"
        :label="trans('client.configuration.listenerEndpoint')"
      >
        <div
          ref="endpointControl"
          class="w-60 max-w-full"
          @click="editListener"
          @keydown.enter.prevent="editListener"
          @keydown.space.prevent="editListener"
        >
          <t-input
            input-class="cursor-pointer"
            :value="endpoint"
            :disabled="busy"
            readonly
          />
        </div>
      </settings-row>
    </settings-section>
    <settings-section
      :title="trans('client.configuration.tls')"
      :description="
        trans(
          localOnly
            ? 'client.configuration.localTlsHint'
            : 'client.configuration.remoteTlsHint',
        )
      "
    >
      <div v-if="pickerFailed" class="px-4 py-3">
        <t-alert role="alert" theme="error">
          {{ trans('client.configuration.pickerFailed') }}
        </t-alert>
      </div>
      <settings-field
        v-model="tlsPaths.certificatePath"
        :disabled="busy"
        :error="tlsError('certificatePath')"
        :label="trans('client.configuration.certificate')"
        @blur="applyTls"
        @enter.prevent="applyTls"
      >
        <client-button
          :disabled="busy"
          :label="
            trans(
              picking === 'certificatePath'
                ? 'client.configuration.picking'
                : 'client.configuration.browseCertificate',
            )
          "
          @mousedown.prevent
          @click="browse('certificatePath')"
        />
      </settings-field>
      <settings-field
        v-model="tlsPaths.keyPath"
        :disabled="busy"
        :error="tlsError('keyPath')"
        :label="trans('client.configuration.key')"
        @blur="applyTls"
        @enter.prevent="applyTls"
      >
        <client-button
          :disabled="busy"
          :label="
            trans(
              picking === 'keyPath'
                ? 'client.configuration.picking'
                : 'client.configuration.browseKey',
            )
          "
          @mousedown.prevent
          @click="browse('keyPath')"
        />
      </settings-field>
    </settings-section>
    <settings-section :title="trans('client.configuration.allowedOrigins')">
      <settings-field
        ref="originField"
        v-model="originInput"
        :disabled="busy"
        :error="originError"
        :hint="trans('client.configuration.originsHint')"
        :label="trans('client.configuration.origin')"
        placeholder="https://print.example.com"
        @blur="originTouched = true"
        @enter="addOrigin"
      >
        <t-button
          variant="outline"
          :disabled="busy || !pendingOrigin"
          @mousedown.prevent
          @click="addOrigin()"
        >
          {{ trans('client.configuration.addOrigin') }}
        </t-button>
      </settings-field>
      <div v-if="origins.length" class="min-w-0 px-4 py-3">
        <t-list
          ref="originList"
          class="max-h-[min(16rem,40dvh)] min-w-0 rounded-desktop border border-edge focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus-border"
          :aria-label="trans('client.configuration.allowedOrigins')"
          role="region"
          tabindex="0"
          split
        >
          <t-list-item v-for="origin in origins" :key="origin">
            <div
              class="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-3 gap-y-1"
            >
              <span class="min-w-0 [overflow-wrap:anywhere]">{{ origin }}</span>
              <t-button
                variant="text"
                :disabled="busy"
                :aria-label="
                  trans('client.configuration.removeOriginLabel', { origin })
                "
                @click="removeOrigin(origin)"
              >
                {{ trans('client.configuration.removeOrigin') }}
              </t-button>
            </div>
          </t-list-item>
        </t-list>
      </div>
    </settings-section>
  </template>
</template>
