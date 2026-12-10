<script setup lang="ts">
import { v7 as uuidv7 } from 'uuid'
import { computed, onBeforeUnmount, ref } from 'vue'

import type {
  ConnectionConfig,
  DeleteGeneratedTlsResult,
  GeneratedTlsLocation,
  GeneratedTlsStatus,
  ServerInfo,
} from '../../../shared/contracts'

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
  deleteGeneratedTlsCertificates: () => Promise<DeleteGeneratedTlsResult | null>
  generatedTls?: GeneratedTlsStatus
  generateTlsCertificate: () => Promise<null | ServerInfo>
  openGeneratedTlsLocation: (location: GeneratedTlsLocation) => Promise<boolean>
  selectTlsFile: () => Promise<null | string>
}>()
// 与其他连接设置共用交互锁，避免确认或文件选择时切换配置。
const confirming = defineModel<boolean>('confirming', { required: true })
const { dialog } = useInteraction()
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
const certificateAction = ref<'delete' | 'generate'>()
const picking = ref<TlsField>()
const controlsDisabled = computed(() => props.configuring || confirming.value)
const localOnly = computed(() => !requiresTls(props.config.host))
const tlsReady = computed(() =>
  Boolean(props.config.certificatePath && props.config.keyPath),
)
const tlsSwitchReason = computed(() => {
  if (!localOnly.value) {
    return trans('client.configuration.tlsSwitchRemote')
  }
  if (controlsDisabled.value) {
    return trans('client.configuration.tlsSwitchBusy')
  }
  if (props.config.tlsEnabled || tlsReady.value) {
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
const generatedInUse = computed(
  () => props.generatedTls?.inUse ?? Boolean(props.config.rootCertificatePath),
)
const hasGeneratedFiles = computed(() => Boolean(props.generatedTls?.count))
const certificateActionHint = computed(() => {
  if (!props.generatedTls) {
    return trans('client.configuration.generatedTlsStatusUnavailable')
  }
  if (generatedInUse.value && !localOnly.value) {
    return trans('client.configuration.deleteGeneratedTlsRemote')
  }
  if (hasGeneratedFiles.value) {
    return trans('client.configuration.generatedTlsHint')
  }
  return trans('client.configuration.generateTlsHint')
})
const certificateActionLabel = computed(() => {
  if (certificateAction.value === 'generate') {
    return trans('client.configuration.generatingCertificate')
  }
  if (certificateAction.value === 'delete') {
    return trans('client.configuration.deletingGeneratedTls')
  }
  return trans(
    hasGeneratedFiles.value
      ? 'client.configuration.deleteGeneratedTlsConfirm'
      : 'client.configuration.generateCertificate',
  )
})
const certificateActionDisabled = computed(
  () =>
    controlsDisabled.value ||
    !props.generatedTls ||
    (generatedInUse.value && !localOnly.value),
)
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
/** 生成并应用证书，再引导用户在连接端信任公开根证书。 */
async function generateCertificate(): Promise<void> {
  const current = props.config
  if (
    certificateActionDisabled.value ||
    hasGeneratedFiles.value ||
    showingGuide
  ) {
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
      if (confirmed !== true || disposed || hasGeneratedFiles.value) {
        return
      }
    }
    tlsError.value = undefined
    certificateAction.value = 'generate'
    const result = await props.generateTlsCertificate()
    certificateAction.value = undefined
    if (disposed) {
      return
    }
    if (!result) {
      tlsError.value = trans('client.configuration.generateCertificateFailed')
      return
    }
    await showCertificateGuide(result.config, 'root-and-directory')
  } finally {
    certificateAction.value = undefined
    confirming.value = false
  }
}

/** 确认清理所有生成的证书组，仅在成功后恢复生成入口。 */
async function deleteCertificates(): Promise<void> {
  const status = props.generatedTls
  if (certificateActionDisabled.value || !status?.count || showingGuide) {
    return
  }
  confirming.value = true
  try {
    const confirmed = await dialog.open({
      cancelLabel: trans('client.selection.cancel'),
      confirmLabel: trans('client.configuration.deleteGeneratedTlsConfirm'),
      confirmTheme: 'danger',
      id: certificateDialogId,
      kind: 'notice',
      message: [
        trans('client.configuration.deleteGeneratedTlsScope', {
          count: String(status.count),
        }),
        trans(
          status.inUse
            ? 'client.configuration.deleteGeneratedTlsActive'
            : 'client.configuration.deleteGeneratedTlsUnused',
        ),
        trans('client.configuration.trustRemoveOld'),
      ].join('\n\n'),
      title: trans('client.configuration.deleteGeneratedTlsTitle'),
    })
    if (
      confirmed !== true ||
      disposed ||
      props.generatedTls?.count !== status.count ||
      props.generatedTls.inUse !== status.inUse
    ) {
      return
    }
    tlsError.value = undefined
    certificateAction.value = 'delete'
    const result = await props.deleteGeneratedTlsCertificates()
    if (!disposed && !result?.complete) {
      tlsError.value = trans('client.configuration.deleteGeneratedTlsFailed')
    }
  } finally {
    certificateAction.value = undefined
    confirming.value = false
  }
}

/** 从证书来源、实际文件和 TLS 配置生成指南。 */
async function showCertificateGuide(
  config = props.config,
  guide = props.generatedTls?.guide,
): Promise<void> {
  if (showingGuide || disposed) {
    return
  }
  let source: 'external' | 'generated' | 'none' = 'none'
  if (generatedInUse.value || config.rootCertificatePath) {
    source = 'generated'
  } else if (config.certificatePath && config.keyPath) {
    source = 'external'
  }
  showingGuide = true
  try {
    await dialog.open({
      guide,
      id: certificateDialogId,
      kind: 'tls-certificate-guide',
      openLocation: props.openGeneratedTlsLocation,
      source,
      tlsEnabled: config.tlsEnabled,
    })
  } finally {
    showingGuide = false
  }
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
  if (
    !localOnly.value ||
    controlsDisabled.value ||
    (field && generatedInUse.value)
  ) {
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
  if (controlsDisabled.value || generatedInUse.value) {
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
      :description="tlsSwitchReason"
    >
      <client-tooltip
        inline
        :content="tlsSwitchReason ?? ''"
        :disabled="!tlsSwitchReason"
      >
        <t-switch
          class="shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-border"
          v-bind="{
            ...switchAttributes(
              config.tlsEnabled,
              !!tlsSwitchReason,
              labelId,
              descriptionIds,
            ),
            tabindex: 0,
          }"
          :value="config.tlsEnabled"
          :disabled="!!tlsSwitchReason"
          @update:value="typeof $event === 'boolean' && toggleTls($event)"
          @keydown.space.prevent="activateSwitch"
          @keydown.enter.prevent="activateSwitch"
        />
      </client-tooltip>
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
            theme="default"
            variant="text"
            class="text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-border"
            @click="showCertificateGuide()"
          >
            <template #icon>
              <client-icon class="size-5 shrink-0 text-ink" name="help" />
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
            <template
              v-if="!generatedInUse && localOnly && config[path]"
              #suffix
            >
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
            v-if="!generatedInUse"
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
      </template>
    </settings-item>
    <settings-item
      v-slot="{ descriptionIds }"
      :label="trans('client.configuration.manageGeneratedTls')"
      :description="certificateActionHint"
    >
      <t-button
        :aria-busy="!!certificateAction"
        :aria-describedby="descriptionIds"
        :aria-disabled="certificateActionDisabled"
        :disabled="certificateActionDisabled && !controlsDisabled"
        :theme="hasGeneratedFiles ? 'danger' : 'primary'"
        variant="outline"
        @click="
          hasGeneratedFiles ? deleteCertificates() : generateCertificate()
        "
      >
        {{ certificateActionLabel }}
      </t-button>
    </settings-item>
  </settings-section>
</template>
