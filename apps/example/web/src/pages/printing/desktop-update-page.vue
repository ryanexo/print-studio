<script setup lang="ts">
import type {
  DesktopUpdateOffer,
  DesktopUpdateUploadResult,
} from '@printstack/bridge'

import { PrintClientError } from '@printstack/bridge'
import { computed, onBeforeUnmount, ref, shallowRef } from 'vue'

import { extractErrorMessage } from '@/core/errors'
import { trans } from '@/locales'

import { useDesktopConnection } from './composables/use-desktop-connection'

const MAX_OFFER_FILE_BYTES = 16 * 1024
const transfer = shallowRef<AbortController>()
const cancelling = ref(false)

const {
  busy,
  canPair,
  client,
  connect,
  connecting,
  connectionHint,
  pair,
  pairingCode,
  state,
  stateLabel,
} = useDesktopConnection(ref(true), { connectOnOpen: true })
const manifestFile = shallowRef<File>()
const installer = shallowRef<File>()
const progress = ref<number>()
const result = ref<
  'cancelled' | 'failed' | 'unsupported' | DesktopUpdateUploadResult['status']
>()
const failureReason = ref('')
const canUpload = computed(
  () =>
    state.value === 'ready' &&
    !busy.value &&
    !transfer.value &&
    Boolean(manifestFile.value && installer.value),
)

const progressMessage = computed(() => {
  if (cancelling.value) {
    return trans('desktop-update.progress.cancelling')
  }
  if (progress.value === undefined) {
    return trans('desktop-update.progress.approval')
  }
  if (progress.value === 100) {
    return trans('desktop-update.progress.verifying')
  }
  return trans('desktop-update.progress.uploading', { percent: progress.value })
})

/** 读取签名封套，保留签名覆盖的清单原文；内容校验由 Bridge 完成。 */
async function readOffer(file: File): Promise<DesktopUpdateOffer> {
  if (file.size > MAX_OFFER_FILE_BYTES) {
    throw new Error(trans('desktop-update.manifestError.size'))
  }
  let offer: unknown
  try {
    offer = JSON.parse(await file.text())
  } catch {
    throw new Error(trans('desktop-update.manifestError.unreadable'))
  }
  if (
    !offer ||
    typeof offer !== 'object' ||
    !('manifest' in offer) ||
    typeof offer.manifest !== 'string' ||
    !('signature' in offer) ||
    typeof offer.signature !== 'string'
  ) {
    throw new Error(trans('desktop-update.manifestError.invalid'))
  }
  return { manifest: offer.manifest, signature: offer.signature }
}

function selectFile(kind: 'installer' | 'manifest', event: Event) {
  const target = event.currentTarget
  if (!(target instanceof HTMLInputElement)) {
    return
  }
  const file = target.files?.[0]
  if (kind === 'installer') {
    installer.value = file
  } else {
    manifestFile.value = file
  }
  result.value = undefined
}

async function upload() {
  const manifest = manifestFile.value
  const file = installer.value
  if (!canUpload.value || !manifest || !file) {
    return
  }

  const controller = new AbortController()
  const { signal } = controller
  transfer.value = controller
  progress.value = undefined
  result.value = undefined
  try {
    const offer = await readOffer(manifest)
    signal.throwIfAborted()
    const response = await client.updates.upload(offer, file, {
      onProgress: (received, total) => {
        progress.value = Math.floor((received / total) * 100)
      },
      signal,
    })
    result.value = response.status
  } catch (error) {
    if (signal.aborted) {
      result.value = 'cancelled'
    } else if (
      error instanceof PrintClientError &&
      error.code === 'METHOD_NOT_FOUND'
    ) {
      result.value = 'unsupported'
    } else {
      failureReason.value = extractErrorMessage(error)
      result.value = 'failed'
    }
  } finally {
    transfer.value = undefined
    cancelling.value = false
  }
}

function cancelUpload(): void {
  if (transfer.value) {
    cancelling.value = true
    transfer.value.abort()
  }
}

onBeforeUnmount(cancelUpload)
</script>

<template>
  <t-card :title="trans('desktop-update.title')" class="mx-auto max-w-3xl">
    <div class="flex flex-col gap-4">
      <p>{{ trans('desktop-update.description') }}</p>
      <div class="flex flex-wrap items-center gap-2">
        <span>
          {{ trans('desktop-update.connection.label', { state: stateLabel }) }}
        </span>
        <t-button
          v-if="state !== 'ready'"
          variant="outline"
          :disabled="connecting || busy"
          @click="connect"
        >
          {{ trans('desktop-update.connection.retry') }}
        </t-button>
      </div>
      <p v-if="connectionHint && state !== 'ready'">{{ connectionHint }}</p>
      <p v-else-if="state === 'connecting'">
        {{ trans('desktop-update.connection.confirmSource') }}
      </p>
      <p v-else-if="state === 'reconnecting'">
        {{ trans('desktop-update.connection.reconnectHint') }}
      </p>
      <div
        v-if="state === 'authorization-required'"
        class="flex items-center gap-2"
      >
        <t-input
          v-model="pairingCode"
          :aria-label="trans('desktop-update.connection.pairingCode')"
          maxlength="6"
          :placeholder="trans('desktop-update.connection.pairingPlaceholder')"
          :disabled="connecting || busy"
        />
        <t-button :disabled="!canPair" @click="pair">
          {{ trans('desktop-update.connection.pair') }}
        </t-button>
      </div>

      <label class="flex flex-col gap-2">
        <span>{{ trans('desktop-update.manifest') }}</span>
        <input
          type="file"
          accept=".json"
          :disabled="!!transfer"
          @change="selectFile('manifest', $event)"
        />
      </label>
      <label class="flex flex-col gap-2">
        <span>{{ trans('desktop-update.installer') }}</span>
        <input
          type="file"
          accept=".exe"
          :disabled="!!transfer"
          @change="selectFile('installer', $event)"
        />
      </label>

      <div class="flex flex-wrap gap-2">
        <t-button :disabled="!canUpload" @click="upload">
          {{ trans('desktop-update.send') }}
        </t-button>
        <t-button
          v-if="transfer"
          variant="outline"
          :disabled="cancelling"
          @click="cancelUpload"
        >
          {{ trans('desktop-update.cancel') }}
        </t-button>
      </div>
      <p v-if="transfer" role="status">{{ progressMessage }}</p>
      <p v-else-if="result" role="status">
        {{
          trans(`desktop-update.result.${result}`, { reason: failureReason })
        }}
      </p>
    </div>
  </t-card>
</template>
