<script setup lang="ts">
import logoUrl from '@/assets/logo.png'
import { trans } from '@/locales/runtime'

import type { StartupStage } from './startup-loading'

defineProps<{
  hasFailed: boolean
  percentage: number
  stage: StartupStage
}>()

function reload(): void {
  window.location.reload()
}
</script>

<template>
  <div class="startup-loading__content">
    <img
      class="startup-loading__mark"
      :src="logoUrl"
      :alt="trans('app.startup.productName')"
    />
    <h1 class="startup-loading__title">
      {{ trans('app.startup.productName') }}
    </h1>
    <div class="startup-loading__status">
      <span role="status" aria-live="polite">
        {{ trans(hasFailed ? 'app.startup.failed' : `app.startup.${stage}`) }}
      </span>
      <span v-if="!hasFailed" class="startup-loading__percentage">
        {{ percentage }}%
      </span>
    </div>
    <t-progress
      v-if="!hasFailed"
      class="startup-loading__progress"
      color="var(--td-brand-color)"
      :percentage="percentage"
      :label="false"
      :stroke-width="4"
      :aria-label="trans('app.startup.productName')"
      role="progressbar"
      :aria-valuenow="percentage"
      :aria-valuemin="0"
      :aria-valuemax="100"
    />
    <div class="startup-loading__hint">{{ trans('app.startup.hint') }}</div>
    <button
      v-if="hasFailed"
      class="startup-loading__retry"
      type="button"
      @click="reload"
    >
      {{ trans('app.app.reloadButton') }}
    </button>
  </div>
</template>
