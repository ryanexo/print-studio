<script setup lang="ts">
import type { RadioValue, SelectValue } from 'tdesign-vue-next'

import { computed, nextTick, ref } from 'vue'

import type { JobOverviewState, JobTab } from '@/renderer/services/job-console'
import type { JobAction } from '@/shared/contracts'

import { ButtonGroup, ClientEmptyValue } from '@/renderer/components'
import ClientIcon from '@/renderer/components/client-icon.vue'
import {
  jobOverviewStates,
  jobTabs as tabs,
} from '@/renderer/services/job-console'

import { label } from './job-labels'

/** 提供任务分类、筛选和当前所选任务的批量操作入口。 */
const props = defineProps<{
  batchActions: readonly JobAction[]
  busy: boolean
  counts: Record<JobOverviewState | JobTab, number>
  offPageSelectionCount: number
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
const searchField = ref<HTMLElement>()
const batchDisabled = computed(() => props.busy || !props.ready)
const actionGroups = computed(() => {
  const actions = props.batchActions.map((action) => {
    const danger = action === 'remove' || action === 'cancel'
    return {
      id: `job-batch-${action}`,
      onClick: () => emit('batchAction', action),
      text: label(`actions.${action}`),
      theme: danger ? ('danger' as const) : ('default' as const),
      variant: 'outline' as const,
    }
  })
  return {
    danger: actions.filter((action) => action.theme === 'danger'),
    regular: actions.filter((action) => action.theme === 'default'),
  }
})

/** 清除选中后把焦点移回可见控件。 */
async function clearSelection(): Promise<void> {
  emit('clearSelection')
  await nextTick()
  searchField.value?.querySelector('input')?.focus()
}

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
  if (!buttons.length) {
    return
  }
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
      variant="default-filled"
      @keydown="handleFilterKeydown"
      @change="selectTab"
    >
      <t-radio-button v-for="item in tabs" :key="item" :value="item">
        {{ label(`tabs.${item}`) }}
        <span v-if="ready" class="ml-1 tabular-nums">
          {{ counts[item] }}
        </span>
        <client-empty-value v-else class="ml-1" inline />
      </t-radio-button>
    </t-radio-group>
    <label ref="searchField" class="min-w-44 flex-1">
      <span class="sr-only">{{ label('search') }}</span>
      <t-input
        v-model="search"
        type="search"
        :placeholder="label('search')"
        clearable
      >
        <template #prefix-icon>
          <client-icon name="search" class="size-3.5" />
        </template>
      </t-input>
    </label>
    <label class="w-36 min-w-0">
      <span class="sr-only">{{ label('printer') }}</span>
      <t-select
        v-model="printerFilter"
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
    </label>
    <label class="w-32 min-w-0">
      <span class="sr-only">{{ label('state') }}</span>
      <t-select
        :model-value="statusFilter"
        data-job-state-filter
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
    </label>
  </div>
  <section
    v-if="selectedCount"
    :aria-label="label('batchToolbar')"
    class="flex min-w-0 items-center gap-3 border-b border-edge bg-panel-2 px-3 py-2 text-sm whitespace-nowrap text-ink"
    data-job-batch-toolbar
  >
    <div aria-live="polite" class="flex shrink-0 items-baseline gap-2">
      <strong class="font-semibold tabular-nums">
        {{ label('selected', { count: String(selectedCount) }) }}
      </strong>
      <span v-if="offPageSelectionCount" class="text-ink-dim">
        {{ label('selectedOffPage', { count: String(offPageSelectionCount) }) }}
      </span>
    </div>
    <p
      v-if="busy || !ready || !batchActions.length"
      class="m-0 text-ink-dim"
      role="status"
    >
      {{
        label(
          busy ? 'batchBusy' : !ready ? 'batchUnavailable' : 'noCommonActions',
        )
      }}
    </p>
    <button-group
      v-if="actionGroups.regular.length"
      :actions="actionGroups.regular"
      :disabled="batchDisabled"
      :wrap="false"
    />
    <div
      v-if="actionGroups.danger.length"
      class="flex shrink-0 items-center gap-2 border-s border-edge ps-3"
      data-job-batch-danger
    >
      <span v-if="!batchDisabled" class="text-danger">
        {{
          label(
            batchActions.includes('remove')
              ? 'batchRemoveHint'
              : 'batchCancelHint',
          )
        }}
      </span>
      <button-group
        :actions="actionGroups.danger"
        :disabled="batchDisabled"
        :wrap="false"
      />
    </div>
    <div class="ms-auto shrink-0">
      <t-button
        :disabled="busy"
        size="medium"
        theme="default"
        variant="text"
        @click="clearSelection"
      >
        {{ label('clearSelection') }}
      </t-button>
    </div>
  </section>
</template>
