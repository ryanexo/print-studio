<script setup lang="ts">
import { ref } from 'vue'

import { useWorkspaceContext } from '../composables/workspace-context'
import { trans } from '../locales'

const {
  desktop,
  desktopSubmitting,
  printLoading,
  printWithDesktop,
  selectedTemplateId,
} = useWorkspaceContext()
const { connect, credentialsNotSaved, pair, pairing, pairingError, snapshot } =
  desktop
const code = ref('')

async function submitPairing(): Promise<void> {
  await pair(code.value)
  code.value = ''
}
</script>

<template>
  <section class="ps-example-desktop-print">
    <strong role="status">
      {{ trans('desktop.status.' + snapshot.state) }}
    </strong>

    <template v-if="snapshot.state === 'disconnected'">
      <p>{{ trans('desktop.startClient') }}</p>
      <p v-if="snapshot.lastError">{{ snapshot.lastError }}</p>
      <button type="button" class="ps-example-button w-full" @click="connect">
        {{ trans('desktop.retry') }}
      </button>
    </template>

    <form
      v-if="snapshot.state === 'pairing-required'"
      @submit.prevent="submitPairing"
    >
      <p>{{ trans('desktop.pairingHint') }}</p>
      <label>
        {{ trans('desktop.code') }}
        <input
          v-model.trim="code"
          class="ps-example-desktop-print__code w-full"
          type="text"
          inputmode="numeric"
          autocomplete="off"
          maxlength="6"
          pattern="[0-9]{6}"
          required
          :disabled="pairing"
        />
      </label>
      <button
        class="ps-example-button w-full"
        type="submit"
        :disabled="pairing || !/^[0-9]{6}$/.test(code)"
      >
        {{ trans(pairing ? 'desktop.pairing' : 'desktop.pair') }}
      </button>
      <p v-if="pairingError" role="alert">{{ pairingError }}</p>
    </form>

    <p
      v-if="snapshot.state === 'connected' && credentialsNotSaved"
      role="status"
    >
      {{ trans('desktop.credentialsNotSaved') }}
    </p>
    <button
      type="button"
      class="ps-example-button ps-example-button--primary w-full"
      :disabled="
        printLoading || !selectedTemplateId || snapshot.state !== 'connected'
      "
      @click="printWithDesktop"
    >
      {{ trans(desktopSubmitting ? 'desktop.submitting' : 'desktop.print') }}
    </button>
  </section>
</template>
