<script setup lang="ts">
import type { SFormValues } from '@printstack/print-studio/ui'

import { computed } from 'vue'

import { trans } from '@/renderer/locales/runtime'
import { ClientButton, ClientCard, ClientForm, ClientHint } from '@/renderer/ui'

import type { useDesktopWorkspace } from '../../composables/use-desktop-workspace'

const props = defineProps<{
  workspace: ReturnType<typeof useDesktopWorkspace>
}>()
const { allowedOrigins, config, configure, run } = props.workspace
const schema = computed(() => [
  {
    field: 'host',
    label: trans('client.configuration.listenAddress'),
    type: 'input' as const,
  },
  {
    field: 'port',
    label: trans('client.configuration.port'),
    type: 'input' as const,
  },
  {
    field: 'certificatePath',
    label: trans('client.configuration.certificate'),
    props: {
      placeholder: trans('client.configuration.certificatePlaceholder'),
    },
    type: 'input' as const,
  },
  {
    field: 'keyPath',
    label: trans('client.configuration.key'),
    props: { placeholder: trans('client.configuration.keyPlaceholder') },
    type: 'input' as const,
  },
  {
    field: 'allowedOrigins',
    label: trans('client.configuration.allowedOrigins'),
    props: {
      autosize: { minRows: 4 },
      placeholder: 'https://print.example.com',
    },
    type: 'textarea' as const,
  },
])

function update(values: SFormValues): void {
  const current = config.value
  if (!current) {
    return
  }
  current.host = String(values.host ?? '')
  current.port = Number(values.port)
  current.certificatePath = String(values.certificatePath ?? '')
  current.keyPath = String(values.keyPath ?? '')
  allowedOrigins.value = String(values.allowedOrigins ?? '')
}
</script>

<template>
  <p v-if="!config" class="m-0 px-3 py-8 text-center text-ink-muted">
    {{ trans('client.configuration.loading') }}
  </p>
  <ClientCard v-else class="grid max-w-[720px] gap-4 p-4.5">
    <ClientForm
      :model-value="{
        allowedOrigins,
        certificatePath: config.certificatePath,
        host: config.host,
        keyPath: config.keyPath,
        port: String(config.port),
      }"
      :schema="schema"
      @update:model-value="update"
    />
    <ClientHint>{{ trans('client.configuration.restartNotice') }}</ClientHint>
    <div class="flex flex-wrap gap-2">
      <ClientButton
        :label="trans('client.configuration.save')"
        primary
        @click="run(configure)"
      />
    </div>
  </ClientCard>
</template>
