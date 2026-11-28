<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'

import {
  ButtonGroup,
  ClientCard,
  ClientHeading,
  ClientHint,
} from '@/renderer/components'
import { trans } from '@/renderer/locales/runtime'

import type { useDesktopWorkspace } from '../../composables/use-desktop-workspace'

import { diagnosticKind, diagnosticKinds } from '../../utils/diagnostic-view'

/** 在宿主已提供的诊断文本上搜索、分类和导出。 */
const props = defineProps<{
  workspace: Pick<
    ReturnType<typeof useDesktopWorkspace>,
    'logs' | 'logsStatus' | 'refreshLogs' | 'run'
  >
}>()
const { logs, logsStatus, refreshLogs, run } = props.workspace
const route = useRoute()
const search = ref('')
const kind = ref('all')
watch(
  () => route.query.search,
  (value) => {
    search.value = typeof value === 'string' ? value : ''
    kind.value = 'all'
  },
  { immediate: true },
)
const options = computed(() =>
  ['all', ...diagnosticKinds].map((value) => {
    return { label: trans(`client.logs.${value}`), value }
  }),
)
const entries = computed(() => {
  const query = search.value.trim().toLocaleLowerCase()
  return logs.value.filter(
    (entry) =>
      (kind.value === 'all' || diagnosticKind(entry) === kind.value) &&
      entry.toLocaleLowerCase().includes(query),
  )
})

/** 把当前筛选结果存为 UTF-8 文本。 */
function exportLogs(): void {
  const url = URL.createObjectURL(
    new Blob([entries.value.join('\r\n'), '\r\n'], {
      type: 'text/plain;charset=utf-8',
    }),
  )
  const link = document.createElement('a')
  link.href = url
  link.download = 'print-studio-logs.txt'
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
</script>

<template>
  <client-card class="grid gap-3">
    <client-heading
      :title="trans('client.logs.title')"
      :description="trans('client.logs.scope')"
    >
      <button-group
        :actions="[
          {
            disabled: logsStatus === 'loading',
            id: 'logs-refresh',
            onClick: () => run(refreshLogs),
            text: trans('client.logs.refresh'),
            theme: 'default',
            variant: 'outline',
          },
          {
            disabled: logsStatus !== 'ready' || !entries.length,
            id: 'logs-export',
            onClick: exportLogs,
            text: trans('client.logs.export'),
            theme: 'default',
            variant: 'outline',
          },
        ]"
        size="medium"
      />
    </client-heading>
    <div class="flex flex-wrap items-center gap-2">
      <t-input
        v-model="search"
        class="max-w-80"
        clearable
        :aria-label="trans('client.logs.search')"
        :placeholder="trans('client.logs.search')"
      />
      <t-select
        v-model="kind"
        class="max-w-40"
        :options="options"
        :aria-label="trans('client.logs.category')"
      />
    </div>
    <t-alert
      v-if="logsStatus === 'unavailable'"
      theme="error"
      :message="trans('client.logs.unavailable')"
    />
    <client-hint v-else-if="logsStatus === 'loading'">
      {{ trans('client.logs.loading') }}
    </client-hint>
    <client-hint v-else-if="!entries.length" empty>
      {{
        logs.length ? trans('client.logs.noMatch') : trans('client.logs.empty')
      }}
    </client-hint>
    <ul v-else class="m-0 list-none p-0">
      <li
        v-for="(entry, index) in entries"
        :key="index"
        :data-search-value="entry"
        class="border-b border-edge py-3 [overflow-wrap:anywhere] last:border-b-0"
        data-search-kind="log"
        data-selectable-text
        tabindex="-1"
      >
        {{ entry }}
      </li>
    </ul>
  </client-card>
</template>
