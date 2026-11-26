<script setup lang="ts">
import type { RadioValue, SelectValue } from 'tdesign-vue-next'

import type { JobAction } from '@/shared/contracts'

import ClientIcon from '@/renderer/ui/client-icon.vue'

import type { JobOverviewState, JobTab } from '../../../job-console'

import { jobOverviewStates, jobTabs as tabs } from '../../../job-console'
import { label } from './job-labels'

/** 提供任务分类、筛选和当前所选任务的批量操作入口。 */
const props = defineProps<{
  actionDisabled: boolean
  batchActions: readonly JobAction[]
  counts: Record<JobOverviewState | JobTab, number>
  printerName: (name: string) => string
  printerNames: string[]
  ready: boolean
  selectedCount: number
  statusFilter: 'all' | JobOverviewState
  tab: JobTab
}>()
const emit = defineEmits<{
  batchAction: [action: JobAction]
  clearSelection: []
  selectState: [state: 'all' | JobOverviewState]
  selectTab: [tab: JobTab]
}>()
const search = defineModel<string>('search', { required: true })
const printerFilter = defineModel<string>('printerFilter', { required: true })

/** 将表单选项转换为任务状态筛选。 */
function selectState(value: SelectValue): void {
  emit(
    'selectState',
    jobOverviewStates.find((state) => state === value) ?? 'all',
  )
}

/** 将分段选择同步到任务分类。 */
function selectTab(value?: RadioValue): void {
  emit('selectTab', tabs.find((item) => item === value) ?? props.tab)
}

/** 补充 TDesign 分段按钮的键盘切换。 */
function handleFilterKeydown(event: KeyboardEvent): void {
  if (!(event.target instanceof HTMLElement)) {
    return
  }
  const group = event.currentTarget
  if (!(group instanceof HTMLElement)) {
    return
  }
  const buttons = Array.from(group.querySelectorAll('label'))
  const index = buttons.indexOf(event.target.closest('label') ?? buttons[0])
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault()
    buttons[index]?.click()
  } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
    event.preventDefault()
    const step = event.key === 'ArrowLeft' ? -1 : 1
    const next = buttons[(index + step + buttons.length) % buttons.length]
    next?.focus()
    next?.click()
  }
}
</script>

<template>
  <div
    class="flex flex-wrap items-center gap-2 border-b border-edge px-3 py-2.5"
  >
    <t-radio-group
      :value="tab"
      :aria-label="label('filters')"
      role="radiogroup"
      allow-uncheck
      variant="primary-filled"
      @keydown="handleFilterKeydown"
      @change="selectTab"
    >
      <t-radio-button v-for="item in tabs" :key="item" :value="item">
        {{ label(`tabs.${item}`) }}
        <span class="ml-1 tabular-nums">
          {{ ready ? counts[item] : '—' }}
        </span>
      </t-radio-button>
    </t-radio-group>
    <t-input
      v-model="search"
      class="min-w-44 flex-1"
      type="search"
      :placeholder="label('search')"
      clearable
    >
      <template #prefix-icon>
        <client-icon name="search" class="size-3.5" />
      </template>
    </t-input>
    <t-select
      v-model="printerFilter"
      class="!w-36"
      :input-props="{ placeholder: label('allPrinters') }"
    >
      <t-option value="" :label="label('allPrinters')" />
      <t-option
        v-for="name in printerNames"
        :key="name"
        :value="name"
        :label="printerName(name)"
      />
    </t-select>
    <t-select
      :model-value="statusFilter"
      data-job-state-filter
      class="!w-32"
      :aria-label="label('state')"
      :input-props="{ placeholder: label('allStates') }"
      @change="selectState"
    >
      <t-option value="all" :label="label('allStates')" />
      <t-option
        v-for="status in jobOverviewStates"
        :key="status"
        :value="status"
        :label="label(`overviewStatus.${status}`)"
      />
    </t-select>
  </div>
  <div
    v-if="selectedCount && ready"
    class="flex flex-wrap items-center gap-2 border-b border-edge bg-accent-soft px-3 py-2 text-xs"
  >
    <strong>
      {{ label('selected', { count: String(selectedCount) }) }}
    </strong>
    <t-button
      v-for="action in batchActions"
      :key="action"
      variant="text"
      :disabled="actionDisabled"
      @click="emit('batchAction', action)"
    >
      {{ label(`actions.${action}`) }}
    </t-button>
    <span v-if="!batchActions.length" class="text-ink-dim">
      {{ label('noCommonActions') }}
    </span>
    <t-button class="ml-auto" variant="text" @click="emit('clearSelection')">
      {{ label('clearSelection') }}
    </t-button>
  </div>
</template>
