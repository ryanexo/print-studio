<script setup lang="ts">
import { trans } from '@/renderer/locales/runtime'
import { ClientButton, ClientCard } from '@/renderer/ui'

import type { useDesktopWorkspace } from '../../composables/use-desktop-workspace'

const props = defineProps<{
  workspace: ReturnType<typeof useDesktopWorkspace>
}>()
const { dispatchMenuAction, logs, run } = props.workspace
</script>

<template>
  <client-card class="p-0">
    <div
      class="flex min-h-14.5 items-center justify-between gap-3 border-b border-edge"
    >
      <h2 class="m-0 text-[14px] font-semibold">
        {{ trans('client.logs.title') }}
      </h2>
      <client-button
        :label="trans('client.logs.refresh')"
        @click="run(() => dispatchMenuAction('logs'))"
      />
    </div>
    <p v-if="!logs.length" class="m-0 px-3 py-8 text-center text-ink-muted">
      {{ trans('client.logs.empty') }}
    </p>
    <p
      v-for="(entry, index) in logs"
      v-else
      :key="index"
      :data-search-value="entry"
      class="m-0 border-b border-edge py-4 [overflow-wrap:anywhere] last:border-b-0 focus:outline focus:outline-1 focus:outline-focus-border focus:-outline-offset-1"
      data-search-kind="log"
      tabindex="-1"
    >
      {{ entry }}
    </p>
  </client-card>
</template>
