<script setup lang="ts">
import { Input as TInput } from 'tdesign-vue-next'
import { v7 as uuidv7 } from 'uuid'
import { computed, nextTick, onBeforeUnmount, ref, useId, watch } from 'vue'

import type { useDesktopWorkspace } from '@/renderer/composables/use-desktop-workspace'
import type { ConnectionConfig } from '@/shared/contracts'

import {
  ClientBadge,
  ClientEmptyValue,
  ClientHint,
  SettingsItem,
  SettingsSection,
} from '@/renderer/components'
import ClientIcon from '@/renderer/components/client-icon.vue'
import {
  activateSwitch,
  switchAttributes,
  vInputAttributes,
} from '@/renderer/components/control-accessibility'
import { trans } from '@/renderer/locales/runtime'
import { useInteraction } from '@/renderer/services/interaction'
import { isAllowedOrigin } from '@/renderer/utils/connection-draft'
import { requiresTls } from '@/shared/connection-validation'

/** 编辑连接配置并展示当前生效的监听状态。 */
const props = defineProps<{
  workspace: Pick<
    ReturnType<typeof useDesktopWorkspace>,
    | 'configure'
    | 'configuring'
    | 'info'
    | 'originInput'
    | 'reconnectService'
    | 'run'
    | 'savedConfig'
    | 'selectTlsFile'
    | 'serviceIssue'
    | 'serviceStatus'
    | 'testListener'
  >
}>()
const {
  configure,
  configuring,
  info,
  originInput,
  reconnectService,
  run,
  savedConfig,
  selectTlsFile,
  serviceIssue,
  serviceStatus,
  testListener,
} = props.workspace
const { dialog, message } = useInteraction()
const listenerDialogId = uuidv7()
const originDialogId = uuidv7()
const tlsDialogId = uuidv7()
const confirming = ref(false)
let disposed = false
const testing = ref(false)
let listenerVersion = 0
watch([savedConfig, serviceStatus], () => listenerVersion++, { flush: 'sync' })
onBeforeUnmount(() => {
  disposed = true
  listenerVersion++
  dialog.dismiss(listenerDialogId)
  dialog.dismiss(originDialogId)
  dialog.dismiss(tlsDialogId)
})

const endpointId = useId()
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

/** 由宿主文件选择器填充的 TLS 路径。 */
type TlsField = 'certificatePath' | 'keyPath'
/** 连接配置反馈归属的设置区块。 */
type ConfigSection = 'listener' | 'origins' | 'pairing' | 'tls'
const tlsError = ref<string>()
const picking = ref<TlsField>()
const busy = computed(() => configuring.value || !!picking.value)
const controlsDisabled = computed(() => busy.value || confirming.value)
const localOnly = computed(
  () => savedConfig.value && !requiresTls(savedConfig.value.host),
)
const tlsReady = computed(() =>
  Boolean(savedConfig.value?.certificatePath && savedConfig.value.keyPath),
)
const tlsSetupHint = computed(() => {
  if (!localOnly.value || tlsReady.value) {
    return undefined
  }
  if (savedConfig.value?.certificatePath) {
    return trans('client.configuration.tlsNeedsKey')
  }
  if (savedConfig.value?.keyPath) {
    return trans('client.configuration.tlsNeedsCertificate')
  }
  return trans('client.configuration.tlsNeedsFiles')
})
const tlsFiles = {
  certificatePath: {
    browse: 'client.configuration.browseCertificate',
    clear: 'client.configuration.clearCertificate',
    label: 'client.configuration.certificate',
    placeholder: 'client.configuration.noCertificate',
  },
  keyPath: {
    browse: 'client.configuration.browseKey',
    clear: 'client.configuration.clearKey',
    label: 'client.configuration.key',
    placeholder: 'client.configuration.noKey',
  },
} as const
const tlsSwitchDisabled = computed(
  () =>
    busy.value ||
    !localOnly.value ||
    (!savedConfig.value?.tlsEnabled && !tlsReady.value),
)

const originField = ref<{ focus: () => void }>()
const originList = ref<{ $el: HTMLElement }>()
const origins = computed(() => savedConfig.value?.allowedOrigins ?? [])
const pendingOrigin = computed(() => originInput.value.trim())
/** 校验待添加来源；无效时清空草稿并通过消息说明原因。 */
function validateOrigin(): boolean {
  const origin = pendingOrigin.value
  if (!origin) {
    originInput.value = ''
    return false
  }
  let errorKey: string | undefined
  if (!isAllowedOrigin(origin)) {
    errorKey = 'client.configuration.invalidOrigin'
  } else if (origins.value.includes(origin)) {
    errorKey = 'client.configuration.duplicateOrigin'
  }
  if (errorKey) {
    originInput.value = ''
    void message.error(trans(errorKey))
    return false
  }
  return true
}

/** 仅提交本次操作涉及的配置，避免带入其他未完成的编辑。 */
async function applyConfig(
  section: ConfigSection,
  changes: Partial<ConnectionConfig>,
  failureKey: string,
): Promise<boolean> {
  const current = savedConfig.value
  if (!current || busy.value || disposed) {
    return false
  }
  if (section === 'tls') {
    tlsError.value = undefined
  }
  const config = { ...current, ...changes }
  if (
    await configure({ ...config, allowedOrigins: [...config.allowedOrigins] })
  ) {
    return true
  }
  if (section === 'tls') {
    tlsError.value = trans(failureKey)
  } else if (!disposed) {
    await message.error(trans(failureKey))
  }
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
      !('host' in result) ||
      (result.host === current.host && result.port === current.port)
    ) {
      return
    }
    if (requiresTls(result.host) && !savedConfig.value?.tlsEnabled) {
      await message.error(trans('client.configuration.remoteTlsRequired'))
      return
    }
    await applyConfig(
      'listener',
      result,
      'client.configuration.updateListenerFailed',
    )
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

/** 切换网页首次连接的授权方式；配置更新会重启监听并断开现有连接。 */
async function changePairingMode(
  mode: boolean | number | string,
): Promise<void> {
  if (
    !savedConfig.value ||
    (mode !== 'approval' && mode !== 'code') ||
    savedConfig.value.pairingMode === mode
  ) {
    return
  }
  await applyConfig(
    'pairing',
    { pairingMode: mode },
    'client.configuration.pairingModeFailed',
  )
}

/** 启用 TLS 前校验文件，关闭时保留已选路径。 */
async function toggleTls(enabled: boolean): Promise<void> {
  const current = savedConfig.value
  if (
    !current ||
    !localOnly.value ||
    current.tlsEnabled === enabled ||
    busy.value ||
    confirming.value
  ) {
    return
  }
  if (!enabled) {
    await disableTls()
    return
  }
  if (tlsReady.value) {
    await applyConfig(
      'tls',
      { tlsEnabled: true },
      'client.configuration.enableTlsFailed',
    )
  }
}

/** 本机监听停用 TLS 前提示连接会断开；可同时清除一个文件路径。 */
async function disableTls(field?: TlsField): Promise<void> {
  const current = savedConfig.value
  if (!current || !localOnly.value || controlsDisabled.value) {
    return
  }
  const changes: Partial<ConnectionConfig> = { tlsEnabled: false }
  if (field) {
    changes[field] = ''
  }
  confirming.value = true
  try {
    if (current.tlsEnabled) {
      const result = await dialog.open({
        cancelLabel: trans('client.selection.cancel'),
        confirmLabel: trans(
          field
            ? 'client.configuration.clearTlsConfirm'
            : 'client.configuration.disableTlsConfirm',
        ),
        confirmTheme: 'danger',
        id: tlsDialogId,
        kind: 'notice',
        message: trans('client.configuration.disableTlsMessage'),
        title: trans(
          field
            ? 'client.configuration.clearTlsTitle'
            : 'client.configuration.disableTlsTitle',
        ),
      })
      if (result !== true || !localOnly.value) {
        return
      }
    }
    await applyConfig(
      'tls',
      changes,
      field
        ? 'client.configuration.clearTlsFailed'
        : 'client.configuration.disableTlsFailed',
    )
  } finally {
    confirming.value = false
  }
}

/** 选取 TLS 文件；取消时保留输入。 */
async function browse(field: TlsField): Promise<void> {
  if (controlsDisabled.value) {
    return
  }
  picking.value = field
  tlsError.value = undefined
  let path: null | string = null
  try {
    path = await selectTlsFile()
  } catch {
    tlsError.value = trans('client.configuration.pickerFailed')
  } finally {
    picking.value = undefined
  }
  if (path && path !== savedConfig.value?.[field]) {
    await applyConfig(
      'tls',
      { [field]: path },
      field === 'certificatePath'
        ? 'client.configuration.updateCertificateFailed'
        : 'client.configuration.updateKeyFailed',
    )
  }
}

/** 添加合法来源，提交失败时恢复空输入。 */
async function addOrigin(event?: KeyboardEvent): Promise<void> {
  event?.preventDefault()
  const origin = pendingOrigin.value
  if (controlsDisabled.value || !validateOrigin()) {
    return
  }
  originInput.value = ''
  if (
    !(await applyConfig(
      'origins',
      { allowedOrigins: [...origins.value, origin] },
      'client.configuration.addOriginFailed',
    )) ||
    disposed
  ) {
    return
  }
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
      !(await applyConfig(
        'origins',
        {
          allowedOrigins: origins.value.filter((item) => item !== origin),
        },
        'client.configuration.removeOriginFailed',
      ))
    ) {
      return
    }
    confirming.value = false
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
          ? 'client.configuration.loadFailed'
          : 'client.configuration.loading',
      )
    }}
  </client-hint>
  <template v-else>
    <settings-section :title="trans('client.configuration.activeConnection')">
      <template #actions>
        <t-button
          v-if="serviceStatus !== 'running'"
          :disabled="serviceStatus === 'loading'"
          variant="outline"
          @click="run(reconnectService)"
        >
          {{ trans('client.menu.reconnect') }}
        </t-button>
      </template>
      <settings-item
        :label="trans('client.configuration.listenerStatus')"
        :error="
          serviceIssue === 'address-in-use'
            ? trans('client.connection.addressInUse', {
                port: String(savedConfig.port),
              })
            : undefined
        "
      >
        <client-badge :tone="serviceStatus === 'running' ? 'success' : ''">
          {{ trans(statusLabel) }}
        </client-badge>
      </settings-item>
      <settings-item :label="trans('client.connection.address')">
        <client-empty-value v-if="serviceStatus !== 'running' || !info?.url" />
        <span v-else class="block font-mono text-xs [overflow-wrap:anywhere]">
          {{ info.url }}
        </span>
      </settings-item>
      <settings-item :label="trans('client.connection.count')">
        <client-empty-value v-if="serviceStatus !== 'running' || !info" />
        <span v-else class="font-medium tabular-nums">
          {{ info.connections }}
        </span>
      </settings-item>
      <settings-item
        :description="trans('client.configuration.listenerTestScope')"
        :label="trans('client.configuration.connectivity')"
      >
        <t-button
          :disabled="testing || serviceStatus !== 'running'"
          size="medium"
          theme="default"
          variant="outline"
          @click="testActiveListener"
        >
          {{
            trans(
              testing
                ? 'client.configuration.testingListener'
                : 'client.configuration.testListener',
            )
          }}
        </t-button>
      </settings-item>
    </settings-section>
    <settings-section
      :title="trans('client.configuration.listener')"
      :description="trans('client.configuration.listenerHint')"
    >
      <settings-item
        :control-id="endpointId"
        :label="trans('client.configuration.listenerEndpoint')"
      >
        <div
          class="w-60 max-w-full"
          @click="editListener"
          @keydown.enter.prevent="editListener"
          @keydown.space.prevent="editListener"
        >
          <t-input
            v-input-attributes="{ id: endpointId, 'aria-haspopup': 'dialog' }"
            input-class="cursor-pointer"
            :value="endpoint"
            :disabled="busy"
            readonly
          />
        </div>
      </settings-item>
    </settings-section>
    <settings-section
      :title="trans('client.configuration.tls')"
      :error="tlsError"
      :description="
        trans(
          localOnly
            ? 'client.configuration.localTlsHint'
            : 'client.configuration.remoteTlsHint',
        )
      "
      @dismiss-error="tlsError = undefined"
    >
      <settings-item
        v-slot="{ labelId, descriptionIds }"
        :label="trans('client.configuration.tlsEnabled')"
        :description="tlsSetupHint"
      >
        <t-switch
          class="shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-border"
          v-bind="
            switchAttributes(
              savedConfig.tlsEnabled,
              tlsSwitchDisabled,
              labelId,
              descriptionIds,
            )
          "
          :value="savedConfig.tlsEnabled"
          :disabled="tlsSwitchDisabled"
          @update:value="typeof $event === 'boolean' && toggleTls($event)"
          @keydown.space.prevent="activateSwitch"
          @keydown.enter.prevent="activateSwitch"
        />
      </settings-item>
      <settings-item
        v-for="(labels, path) in tlsFiles"
        :key="path"
        v-slot="{ labelId }"
        :label="trans(labels.label)"
      >
        <div class="flex w-96 max-w-full min-w-0 flex-wrap items-center gap-2">
          <t-input
            v-input-attributes="{
              'aria-labelledby': labelId,
            }"
            class="min-w-[min(100%,10rem)] flex-1"
            :model-value="savedConfig[path]"
            :disabled="controlsDisabled"
            :placeholder="trans(labels.placeholder)"
            readonly
            autocomplete="off"
            :spell-check="false"
          >
            <template v-if="localOnly && savedConfig[path]" #suffix>
              <t-button
                shape="circle"
                variant="text"
                :aria-label="trans(labels.clear)"
                :title="trans(labels.clear)"
                :disabled="busy"
                @click="disableTls(path)"
              >
                <template #icon>
                  <client-icon class="size-4" name="close" />
                </template>
              </t-button>
            </template>
          </t-input>
          <t-button
            :disabled="controlsDisabled"
            size="medium"
            theme="default"
            variant="outline"
            @click="browse(path)"
          >
            {{
              trans(
                picking === path
                  ? 'client.configuration.picking'
                  : labels.browse,
              )
            }}
          </t-button>
        </div>
      </settings-item>
    </settings-section>
    <settings-section :title="trans('client.configuration.allowedOrigins')">
      <settings-item
        v-slot="{ labelId, descriptionIds }"
        :description="trans('client.configuration.originsHint')"
        :label="trans('client.configuration.origin')"
      >
        <div
          v-input-attributes="{
            'aria-describedby': descriptionIds,
            'aria-labelledby': labelId,
          }"
          class="flex w-96 max-w-full min-w-0 flex-wrap items-center gap-2"
        >
          <t-input
            ref="originField"
            :model-value="originInput"
            class="min-w-[min(100%,10rem)] flex-1"
            :disabled="controlsDisabled"
            placeholder="https://print.example.com"
            autocomplete="off"
            :spell-check="false"
            @update:model-value="originInput = String($event)"
            @blur="validateOrigin"
            @enter="
              (_value: number | string, context: { e: KeyboardEvent }) =>
                addOrigin(context.e)
            "
          />
          <t-button
            variant="outline"
            :disabled="controlsDisabled || !pendingOrigin"
            @click="addOrigin()"
          >
            {{ trans('client.configuration.addOrigin') }}
          </t-button>
        </div>
      </settings-item>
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
    <settings-section
      :title="trans('client.configuration.pairingModeTitle')"
      :description="trans('client.configuration.pairingModeHint')"
    >
      <settings-item
        v-slot="{ labelId }"
        :label="trans('client.configuration.pairingMode')"
      >
        <t-radio-group
          :aria-labelledby="labelId"
          :disabled="controlsDisabled"
          role="radiogroup"
          :value="savedConfig?.pairingMode"
          variant="default-filled"
          @change="changePairingMode"
        >
          <t-radio-button value="approval">
            {{ trans('client.configuration.pairingModeApproval') }}
          </t-radio-button>
          <t-radio-button value="code">
            {{ trans('client.configuration.pairingModeCode') }}
          </t-radio-button>
        </t-radio-group>
      </settings-item>
    </settings-section>
  </template>
</template>
