<script setup lang="ts">
import { computed, onBeforeUnmount, ref, useId } from 'vue'

import type {
  DesktopDialogRequest,
  GeneratedTlsLocation,
} from '../../shared/contracts'
import type { ButtonAction } from '../components'

import { trans } from '../locales/runtime'
import ClientDialog from './client-dialog.vue'

/** 引导用户在网页所在设备信任公开根证书，不代替用户导入。 */
const props = defineProps<{
  request: Extract<DesktopDialogRequest, { kind: 'tls-certificate-guide' }>
}>()
const emit = defineEmits<{ close: [] }>()
const platforms = [
  {
    label: 'Windows',
    prefix: 'Win',
    steps: 'client.configuration.trustWindows',
    value: 'windows',
  },
  {
    label: 'macOS',
    prefix: 'Mac',
    steps: 'client.configuration.trustMac',
    value: 'mac',
  },
  {
    label: 'Linux',
    prefix: 'Linux',
    steps: 'client.configuration.trustLinux',
    value: 'linux',
  },
] as const
const platform = ref(
  platforms.find(({ prefix }) => navigator.platform.startsWith(prefix))
    ?.value ?? 'windows',
)
const importHeadingId = useId()
const platformSteps = computed(() =>
  trans(
    platforms.find(({ value }) => value === platform.value)?.steps ??
      platforms[0].steps,
  ),
)
const opening = ref<GeneratedTlsLocation>()
const openError = ref<string>()
let disposed = false
onBeforeUnmount(() => {
  disposed = true
})
const actions = computed<ButtonAction[]>(() => {
  const { guide } = props.request
  if (!guide) {
    return []
  }
  const locations = [
    {
      id: 'certificate',
      text: trans('client.configuration.openRootCertificate'),
    },
    {
      id: 'directory',
      text: trans('client.configuration.openCertificateFolder'),
    },
  ] as const
  return locations
    .filter(({ id }) => id === 'directory' || guide === 'root-and-directory')
    .map((location) => {
      return {
        ...location,
        disabled: Boolean(opening.value),
        loading: opening.value === location.id,
        theme: 'default',
        variant: 'outline',
      }
    })
})
const canReadSteps = computed(
  () =>
    props.request.guide === 'root-and-directory' ||
    props.request.source === 'external',
)

/** 交给系统打开目标；失败留在指南中，仍可尝试另一操作。 */
async function openLocation(id: number | string): Promise<void> {
  if (
    disposed ||
    opening.value ||
    (id !== 'certificate' && id !== 'directory')
  ) {
    return
  }
  openError.value = undefined
  opening.value = id
  try {
    const opened = await props.request.openLocation(id).catch(() => false)
    if (!opened && !disposed) {
      openError.value = trans(
        id === 'certificate'
          ? 'client.configuration.openRootCertificateFailed'
          : 'client.configuration.openCertificateFolderFailed',
      )
    }
  } finally {
    opening.value = undefined
  }
}
</script>

<template>
  <client-dialog
    :actions="actions"
    :confirm-label="trans('client.configuration.closeCertificateGuide')"
    :title="trans('client.configuration.trustCertificate')"
    @action="openLocation"
    @cancel="emit('close')"
    @confirm="emit('close')"
  >
    <div class="flex flex-col gap-client-gutter-l">
      <template v-if="canReadSteps">
        <div>
          <h3 class="mb-client-gutter-s font-semibold">
            {{ trans('client.configuration.trustGetRoot') }}
          </h3>
          <p>
            {{
              trans(
                request.source === 'generated'
                  ? 'client.configuration.trustGeneratedFile'
                  : 'client.configuration.trustExternalFile',
              )
            }}
          </p>
        </div>
        <div>
          <h3 :id="importHeadingId" class="mb-client-gutter-s font-semibold">
            {{ trans('client.configuration.trustImport') }}
          </h3>
          <t-radio-group
            v-model="platform"
            :aria-labelledby="importHeadingId"
            role="radiogroup"
            variant="default-filled"
          >
            <t-radio-button
              v-for="system in platforms"
              :key="system.value"
              :value="system.value"
            >
              {{ system.label }}
            </t-radio-button>
          </t-radio-group>
          <p class="mt-client-gutter-s">{{ platformSteps }}</p>
        </div>
        <div>
          <h3 class="mb-client-gutter-s font-semibold">
            {{ trans('client.configuration.trustReconnect') }}
          </h3>
          <p>
            {{
              trans(
                request.tlsEnabled
                  ? 'client.configuration.connectAfterTrust'
                  : 'client.configuration.enableTlsAfterTrust',
              )
            }}
          </p>
        </div>
      </template>
      <p v-else>
        {{
          trans(
            request.source === 'generated'
              ? 'client.configuration.generatedRootUnavailable'
              : 'client.configuration.trustNoCertificate',
          )
        }}
      </p>
      <p
        v-if="request.source === 'generated' && canReadSteps"
        class="text-ink-muted"
      >
        {{ trans('client.configuration.trustRemoveOld') }}
      </p>
      <t-alert v-if="openError" theme="error" :message="openError" />
    </div>
  </client-dialog>
</template>
