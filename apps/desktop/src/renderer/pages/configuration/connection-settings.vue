<script setup lang="ts">
import { Input as TInput } from 'tdesign-vue-next'
import { v7 as uuidv7 } from 'uuid'
import { computed, onBeforeUnmount, ref, useId, watch } from 'vue'

import type { ConnectionConfig } from '../../../shared/contracts'
import type { useDesktopWorkspace } from '../../composables/use-desktop-workspace'

import { requiresTls } from '../../../shared/connection-validation'
import {
  ClientBadge,
  ClientEmptyValue,
  ClientHint,
  SettingsItem,
  SettingsSection,
} from '../../components'
import { vInputAttributes } from '../../components/control-accessibility'
import { trans } from '../../locales/runtime'
import { useInteraction } from '../../services/interaction'
import ConnectionTlsSettings from './connection-tls-settings.vue'

/** 编辑连接配置并展示当前生效的监听状态。 */
const props = defineProps<{
  workspace: Pick<
    ReturnType<typeof useDesktopWorkspace>,
    | 'configure'
    | 'configuring'
    | 'deleteGeneratedTlsCertificates'
    | 'generatedTls'
    | 'generateTlsCertificate'
    | 'info'
    | 'openGeneratedTlsLocation'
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
  deleteGeneratedTlsCertificates,
  generatedTls,
  generateTlsCertificate,
  info,
  openGeneratedTlsLocation,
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
const confirming = ref(false)
let disposed = false
const testing = ref(false)
let listenerVersion = 0
watch([savedConfig, serviceStatus], () => listenerVersion++, { flush: 'sync' })
onBeforeUnmount(() => {
  disposed = true
  listenerVersion++
  dialog.dismiss(listenerDialogId)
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

const controlsDisabled = computed(() => configuring.value || confirming.value)

/** 提交与当前设置合并的局部变更，不覆盖其他已应用的设置。 */
async function applyConfig(
  changes: Partial<ConnectionConfig>,
): Promise<boolean> {
  const current = savedConfig.value
  if (!current || configuring.value || disposed) {
    return false
  }
  return configure({ ...current, ...changes })
}

/** 即时应用监听或配对设置；失败时通过工作区消息提示。 */
async function applySetting(
  changes: Partial<ConnectionConfig>,
  failureKey: string,
): Promise<boolean> {
  const applied = await applyConfig(changes)
  if (!applied && !disposed) {
    await message.error(trans(failureKey))
  }
  return applied
}

/** 修改监听端点，确认后立即应用。 */
async function editListener(): Promise<void> {
  const current = savedConfig.value
  if (!current || controlsDisabled.value) {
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
    await applySetting(result, 'client.configuration.updateListenerFailed')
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
    controlsDisabled.value ||
    !savedConfig.value ||
    (mode !== 'approval' && mode !== 'code') ||
    savedConfig.value.pairingMode === mode
  ) {
    return
  }
  await applySetting(
    { pairingMode: mode },
    'client.configuration.pairingModeFailed',
  )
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
          :disabled="controlsDisabled || serviceStatus === 'loading'"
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
            :disabled="configuring"
            readonly
          />
        </div>
      </settings-item>
    </settings-section>
    <connection-tls-settings
      v-model:confirming="confirming"
      :apply-config="applyConfig"
      :config="savedConfig"
      :configuring="configuring"
      :delete-generated-tls-certificates="deleteGeneratedTlsCertificates"
      :generate-tls-certificate="generateTlsCertificate"
      :generated-tls="generatedTls"
      :open-generated-tls-location="openGeneratedTlsLocation"
      :select-tls-file="selectTlsFile"
    />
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
