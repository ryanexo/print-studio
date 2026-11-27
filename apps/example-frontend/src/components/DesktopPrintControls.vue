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
const { connect, connectionError, needsCode, state } = desktop
const code = ref('')

async function submitCode() {
  await connect(code.value)
  if (!needsCode.value) code.value = ''
}
</script>

<template>
  <section class="ps-example-desktop-print">
    <strong role="status">
      {{ trans('desktop.status.' + state) }}
    </strong>

    <p v-if="state === 'authorization-required' && !connectionError">
      {{ trans('desktop.approvalHint') }}
    </p>
    <template
      v-if="
        state === 'disconnected' ||
        (state === 'authorization-required' && connectionError)
      "
    >
      <p v-if="connectionError" role="alert">{{ connectionError }}</p>
      <form v-if="needsCode" @submit.prevent="submitCode">
        <label>
          {{ trans('desktop.code') }}
          <input
            v-model.trim="code"
            class="ps-example-desktop-print__code w-full"
            inputmode="numeric"
            autocomplete="one-time-code"
            maxlength="6"
            pattern="[0-9]{6}"
            required
          />
        </label>
        <button
          class="ps-example-button w-full"
          type="submit"
          :disabled="!/^[0-9]{6}$/.test(code)"
        >
          {{ trans('desktop.pair') }}
        </button>
      </form>
      <button
        v-else
        type="button"
        class="ps-example-button w-full"
        @click="connect()"
      >
        {{ trans('desktop.connect') }}
      </button>
    </template>
    <button
      type="button"
      class="ps-example-button ps-example-button--primary w-full"
      :disabled="printLoading || !selectedTemplateId || state !== 'ready'"
      @click="printWithDesktop"
    >
      {{ trans(desktopSubmitting ? 'desktop.submitting' : 'desktop.print') }}
    </button>
  </section>
</template>
