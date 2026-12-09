<script setup lang="ts">
import { v7 as uuidv7 } from 'uuid'
import { computed, onBeforeUnmount, ref } from 'vue'

import type { ConnectionConfig, ServerInfo } from '../../../shared/contracts'

import { requiresTls } from '../../../shared/connection-validation'
import { ClientTooltip, SettingsItem, SettingsSection } from '../../components'
import ClientIcon from '../../components/client-icon.vue'
import {
  activateSwitch,
  switchAttributes,
  vInputAttributes,
} from '../../components/control-accessibility'
import { trans } from '../../locales/runtime'
import { useInteraction } from '../../services/interaction'

/** 管理连接的 TLS 开关、文件和浏览器信任指南。 */
const props = defineProps<{
  applyConfig: (changes: Partial<ConnectionConfig>) => Promise<boolean>
  config: ConnectionConfig
  configuring: boolean
  generateTlsCertificate: () => Promise<null | ServerInfo>
  selectTlsFile: () => Promise<null | string>
}>()
// 与其他连接设置共用交互锁，避免确认或文件选择时切换配置。
const confirming = defineModel<boolean>('confirming', { required: true })
const { dialog, message } = useInteraction()
const tlsDialogId = uuidv7()
const certificateDialogId = uuidv7()
let disposed = false
let showingGuide = false
onBeforeUnmount(() => {
  disposed = true
  dialog.dismiss(tlsDialogId)
  dialog.dismiss(certificateDialogId)
})

/** 由宿主文件选择器填充的 TLS 路径。 */
type TlsField = 'certificatePath' | 'keyPath'
const tlsError = ref<string>()
const generating = ref(false)
const picking = ref<TlsField>()
const controlsDisabled = computed(() => props.configuring || confirming.value)
const localOnly = computed(() => !requiresTls(props.config.host))
const tlsReady = computed(() =>
  Boolean(props.config.certificatePath && props.config.keyPath),
)
const tlsSetupHint = computed(() => {
  if (!localOnly.value || tlsReady.value) {
    return undefined
  }
  if (props.config.certificatePath) {
    return trans('client.configuration.tlsNeedsKey')
  }
  if (props.config.keyPath) {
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
    updateFailed: 'client.configuration.updateCertificateFailed',
  },
  keyPath: {
    browse: 'client.configuration.browseKey',
    clear: 'client.configuration.clearKey',
    label: 'client.configuration.key',
    placeholder: 'client.configuration.noKey',
    updateFailed: 'client.configuration.updateKeyFailed',
  },
} as const
const tlsSwitchDisabled = computed(
  () =>
    controlsDisabled.value ||
    !localOnly.value ||
    (!props.config.tlsEnabled && !tlsReady.value),
)

/** 生成并应用证书，再引导用户在连接端信任公开根证书。 */
async function generateCertificate(): Promise<void> {
  const current = props.config
  if (controlsDisabled.value || showingGuide) {
    return
  }
  confirming.value = true
  try {
    if (current.certificatePath || current.keyPath) {
      const confirmed = await dialog.open({
        cancelLabel: trans('client.selection.cancel'),
        confirmLabel: trans('client.configuration.generateCertificate'),
        id: certificateDialogId,
        kind: 'notice',
        message: trans('client.configuration.replaceCertificateHint'),
        title: trans('client.configuration.replaceCertificateTitle'),
      })
      if (confirmed !== true || disposed) {
        return
      }
    }
    tlsError.value = undefined
    generating.value = true
    const result = await props.generateTlsCertificate()
    generating.value = false
    if (disposed) {
      return
    }
    if (!result) {
      tlsError.value = trans('client.configuration.generateCertificateFailed')
      return
    }
    await showCertificateGuide(result.config.rootCertificatePath)
  } finally {
    generating.value = false
    confirming.value = false
  }
}

/** 显示信任步骤，并允许复制公开根证书路径。 */
async function showCertificateGuide(path?: string): Promise<void> {
  if (showingGuide || disposed) {
    return
  }
  showingGuide = true
  try {
    const copy = await dialog.open({
      cancelLabel: path
        ? trans('client.configuration.dismissError')
        : undefined,
      confirmLabel: path
        ? trans('client.configuration.copyRootCertificatePath')
        : undefined,
      id: certificateDialogId,
      kind: 'notice',
      message: certificateGuideMessage(path),
      title: trans('client.configuration.trustCertificate'),
    })
    if (copy === true && path && !disposed) {
      await copyRootCertificatePath(path)
    }
  } finally {
    showingGuide = false
  }
}

/** 根据证书来源和 TLS 状态组合信任步骤。 */
function certificateGuideMessage(path?: string): string {
  const steps = [
    path
      ? trans('client.configuration.generatedRootCertificatePath', { path })
      : trans('client.configuration.trustCertificateFile'),
    trans('client.configuration.trustCertificateSteps'),
  ]
  if (!props.config.tlsEnabled) {
    steps.push(trans('client.configuration.enableTlsAfterTrust'))
  }
  return steps.join('\n\n')
}

/** 将公开根证书路径复制到剪贴板，并反馈结果。 */
async function copyRootCertificatePath(path: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(path)
  } catch {
    tlsError.value = trans('client.configuration.copyRootCertificatePathFailed')
    return
  }
  await message.success(trans('client.configuration.rootCertificatePathCopied'))
}

/** 提交本次 TLS 修改，失败时保留区块内的反馈。 */
async function applyTlsConfig(
  changes: Partial<ConnectionConfig>,
  failureKey: string,
): Promise<void> {
  if (disposed) {
    return
  }
  tlsError.value = undefined
  if (!(await props.applyConfig(changes)) && !disposed) {
    tlsError.value = trans(failureKey)
  }
}

/** 启用 TLS 前校验文件，关闭时保留已选路径。 */
async function toggleTls(enabled: boolean): Promise<void> {
  const current = props.config
  if (
    !localOnly.value ||
    current.tlsEnabled === enabled ||
    controlsDisabled.value
  ) {
    return
  }
  if (!enabled) {
    await disableTls()
    return
  }
  if (tlsReady.value) {
    await applyTlsConfig(
      { tlsEnabled: true },
      'client.configuration.enableTlsFailed',
    )
  }
}

/** 本机监听停用 TLS 前提示连接会断开；可同时清除一个文件路径。 */
async function disableTls(field?: TlsField): Promise<void> {
  const current = props.config
  if (!localOnly.value || controlsDisabled.value) {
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
    await applyTlsConfig(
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
  confirming.value = true
  picking.value = field
  tlsError.value = undefined
  try {
    const path = await props.selectTlsFile().catch(() => {
      if (!disposed) {
        tlsError.value = trans('client.configuration.pickerFailed')
      }
      return null
    })
    if (path && path !== props.config[field]) {
      await applyTlsConfig({ [field]: path }, tlsFiles[field].updateFailed)
    }
  } finally {
    picking.value = undefined
    confirming.value = false
  }
}
</script>

<template>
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
            config.tlsEnabled,
            tlsSwitchDisabled,
            labelId,
            descriptionIds,
          )
        "
        :value="config.tlsEnabled"
        :disabled="tlsSwitchDisabled"
        @update:value="typeof $event === 'boolean' && toggleTls($event)"
        @keydown.space.prevent="activateSwitch"
        @keydown.enter.prevent="activateSwitch"
      />
    </settings-item>
    <settings-item
      v-for="(labels, path) in tlsFiles"
      :key="path"
      :label="trans(labels.label)"
    >
      <template v-if="path === 'certificatePath'" #label-actions>
        <client-tooltip
          inline
          :content="trans('client.configuration.trustCertificate')"
          :disabled="controlsDisabled"
        >
          <t-button
            :aria-label="trans('client.configuration.trustCertificate')"
            aria-haspopup="dialog"
            :disabled="controlsDisabled"
            shape="circle"
            size="small"
            variant="text"
            @click="showCertificateGuide(config.rootCertificatePath)"
          >
            <template #icon>
              <client-icon class="size-4" name="help" />
            </template>
          </t-button>
        </client-tooltip>
      </template>
      <template #default="{ labelId }">
        <div class="flex w-96 max-w-full min-w-0 flex-wrap items-center gap-2">
          <t-input
            v-input-attributes="{
              'aria-labelledby': labelId,
            }"
            class="min-w-[min(100%,10rem)] flex-1"
            :model-value="config[path]"
            :disabled="controlsDisabled"
            :placeholder="trans(labels.placeholder)"
            readonly
            autocomplete="off"
            :spell-check="false"
          >
            <template v-if="localOnly && config[path]" #suffix>
              <t-button
                shape="circle"
                variant="text"
                :aria-label="trans(labels.clear)"
                :title="trans(labels.clear)"
                :disabled="configuring || !!picking"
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
          <t-button
            v-if="path === 'certificatePath'"
            :aria-busy="generating"
            :aria-disabled="controlsDisabled"
            variant="outline"
            @click="generateCertificate"
          >
            {{
              trans(
                generating
                  ? 'client.configuration.generatingCertificate'
                  : 'client.configuration.generateCertificate',
              )
            }}
          </t-button>
        </div>
      </template>
    </settings-item>
  </settings-section>
</template>
