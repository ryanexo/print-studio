<script setup lang="ts">
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import type { useDesktopWorkspace } from '../../composables/use-desktop-workspace'
import type { DiagnosticFilters } from '../../utils/diagnostic-view'

import { localLogDate, MAX_LOG_VIEW_BYTES } from '../../../shared/diagnostics'
import {
  ButtonGroup,
  ClientCard,
  ClientEmptyValue,
  ClientHeading,
  ClientTableEmpty,
  ClientTooltip,
} from '../../components'
import ClientIcon from '../../components/client-icon.vue'
import { vInputAttributes } from '../../components/control-accessibility'
import { commonTableConfig } from '../../components/table-config'
import { trans } from '../../locales/runtime'
import {
  diagnosticKinds,
  diagnosticRow,
  formatLogSize,
  readDiagnosticFilters,
} from '../../utils/diagnostic-view'

/** 展示当前诊断快照，用路由条件驱动筛选与导出。 */
const props = defineProps<{
  workspace: Pick<
    ReturnType<typeof useDesktopWorkspace>,
    | 'logDate'
    | 'logDates'
    | 'logs'
    | 'logsStatus'
    | 'logUsage'
    | 'refreshLogs'
    | 'run'
  >
}>()
const { logDate, logDates, logs, logsStatus, logUsage, refreshLogs, run } =
  props.workspace
const route = useRoute()
const router = useRouter()
const filters = computed(() => readDiagnosticFilters(route.query))
const rows = computed(() => logs.value.map(diagnosticRow))
const entries = computed(() => {
  const { kind, search } = filters.value
  const query = search?.trim().toLocaleLowerCase()
  return rows.value.filter(
    (row) =>
      (!kind || row.kind === kind) &&
      (!query || row.raw.toLocaleLowerCase().includes(query)),
  )
})
const hasFilters = computed(() =>
  Boolean(filters.value.kind || filters.value.search),
)
const kindOptions = computed(() =>
  ['all', ...diagnosticKinds].map((value) => {
    return { label: trans(`client.logs.${value}`), value }
  }),
)
const availableDates = computed(() => new Set(logDates.value))
/** 日历只允许选中当前目录有记录的本地日期。 */
function disableDate(value: Date | number | string): boolean {
  const date = typeof value === 'string' ? value : localLogDate(new Date(value))
  return !availableDates.value.has(date)
}
const columns = computed(() => [
  { colKey: 'time', title: trans('client.logs.time'), width: 138 },
  { colKey: 'kind', title: trans('client.logs.category'), width: 100 },
  { colKey: 'level', title: trans('client.logs.level'), width: 88 },
  { colKey: 'message', title: trans('client.logs.message') },
])
/** 用文字与语义主题共同区分严重级别。 */
const levelThemes = {
  error: 'danger',
  info: 'default',
  warn: 'warning',
} as const

/** 编辑筛选时替换当前路由，避免逐次输入占用返回历史。 */
function setFilters(next: DiagnosticFilters): void {
  void run(async () => {
    await router.replace({ name: 'logs', query: { ...next } })
  })
}

/** 把当前筛选结果存为 UTF-8 原始日志文本。 */
function exportLogs(): void {
  const url = URL.createObjectURL(
    new Blob([entries.value.map((row) => row.raw).join('\r\n'), '\r\n'], {
      type: 'text/plain;charset=utf-8',
    }),
  )
  const link = document.createElement('a')
  link.href = url
  link.download = `print-studio-${logDate.value}.txt`
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
</script>

<template>
  <div class="grid min-w-0 gap-4">
    <client-heading
      :title="trans('client.logs.records')"
      :description="trans('client.logs.scope')"
    >
      <button-group
        size="medium"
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
      />
    </client-heading>
    <client-card variant="panel" class="overflow-hidden">
      <div class="flex flex-wrap items-center gap-2 border-b border-edge p-4">
        <t-input
          v-input-attributes="{ 'aria-label': trans('client.logs.search') }"
          :value="filters.search || ''"
          class="min-w-48 flex-1"
          clearable
          :placeholder="trans('client.logs.search')"
          @change="setFilters({ ...filters, search: $event || undefined })"
        >
          <template #prefix-icon>
            <client-icon name="search" class="size-4 text-ink-muted" />
          </template>
        </t-input>
        <t-select
          v-input-attributes="{ 'aria-label': trans('client.logs.category') }"
          :value="filters.kind || 'all'"
          class="w-32!"
          :options="kindOptions"
          @change="
            setFilters({
              ...filters,
              kind: diagnosticKinds.find((kind) => kind === $event),
            })
          "
        />
        <t-date-picker
          v-input-attributes="{ 'aria-label': trans('client.logs.date') }"
          class="w-40!"
          :value="filters.date || logDate || undefined"
          :disable-date="disableDate"
          :disabled="!logDates.length"
          :clearable="false"
          format="YYYY-MM-DD"
          value-type="YYYY-MM-DD"
          @change="setFilters({ ...filters, date: String($event) })"
        />
        <t-button
          variant="text"
          :disabled="!hasFilters"
          @click="setFilters({ date: filters.date })"
        >
          {{ trans('client.logs.reset') }}
        </t-button>
      </div>
      <t-alert
        v-if="logsStatus === 'unavailable'"
        theme="error"
        :message="trans('client.logs.unavailable')"
      />
      <t-table
        v-else
        :key="route.fullPath"
        v-bind="commonTableConfig"
        class="logs-table"
        :columns="columns"
        :data="entries"
        :loading="logsStatus === 'loading'"
        :loading-props="{ text: trans('client.logs.loading') }"
        :scroll="{ type: 'virtual', threshold: 30, rowHeight: 56 }"
        max-height="max(220px, calc(100dvh - 240px))"
      >
        <template #time="{ row }">
          <time
            v-if="row.date"
            :datetime="row.timestamp"
            data-selectable-text
            class="grid gap-0.5 tabular-nums"
          >
            <span class="font-medium">{{ row.time }}</span>
            <span class="text-client-body-sm text-ink-muted">
              {{ row.date }}
            </span>
          </time>
          <client-empty-value v-else />
        </template>
        <template #kind="{ row }">
          {{ trans(`client.logs.${row.kind}`) }}
        </template>
        <template #level="{ row }">
          <t-tag
            :theme="levelThemes[row.level as keyof typeof levelThemes]"
            variant="light"
          >
            {{ trans(`client.logs.severity.${row.level}`) }}
          </t-tag>
        </template>
        <template #message="{ row }">
          <client-tooltip
            inline
            :content="
              row.technical ? `${row.message} — ${row.technical}` : row.message
            "
          >
            <span
              class="inline-block max-w-full align-middle"
              data-selectable-text
              data-search-kind="log"
              :data-search-value="row.raw"
              tabindex="0"
            >
              <span class="block truncate">{{ row.message }}</span>
              <span
                v-if="row.technical"
                class="block truncate text-client-body-sm text-ink-muted"
              >
                {{ row.technical }}
              </span>
            </span>
          </client-tooltip>
        </template>
        <template #empty>
          <client-table-empty
            v-if="logsStatus === 'ready'"
            :title="
              trans(logs.length ? 'client.logs.noMatch' : 'client.logs.empty')
            "
          />
        </template>
      </t-table>
      <div
        v-if="logsStatus === 'ready'"
        role="status"
        class="grid gap-1 border-t border-edge px-4 py-2 text-client-body-sm tabular-nums text-ink-muted"
      >
        <div class="flex flex-wrap gap-x-4 gap-y-1">
          <span>
            {{
              trans(hasFilters ? 'client.logs.matches' : 'client.logs.count', {
                count: String(entries.length),
                total: String(logs.length),
              })
            }}
          </span>
          <span v-if="logDate">
            {{
              trans('client.logs.daySize', {
                size: formatLogSize(logUsage.dayBytes),
              })
            }}
          </span>
          <span>
            {{
              trans('client.logs.totalSize', {
                size: formatLogSize(logUsage.totalBytes),
              })
            }}
          </span>
        </div>
        <span v-if="logUsage.truncated">
          {{
            trans('client.logs.truncated', {
              size: formatLogSize(MAX_LOG_VIEW_BYTES),
            })
          }}
        </span>
      </div>
    </client-card>
  </div>
</template>

<style scoped>
/* 计数栏负责与表格的分隔线，去掉末行重复的下边框。 */
.logs-table :deep(tbody > tr:last-child > td) {
  border-bottom: 0;
}
</style>
