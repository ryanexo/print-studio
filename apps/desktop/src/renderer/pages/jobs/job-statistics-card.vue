<script setup lang="ts">
import { computed } from 'vue'

import type { DesktopJobStatistics } from '../../../shared/contracts'

import { label } from './job-labels'

/** 汇总保留的任务记录，并按已得出的执行结果绘制分布条。 */
const props = defineProps<{
  statistics: DesktopJobStatistics | undefined
}>()
const resultStyles = [
  { key: 'submitted', tone: 'bg-success' },
  { key: 'failed', tone: 'bg-danger' },
  { key: 'canceled', tone: 'bg-ink-muted' },
  { key: 'unknown', tone: 'bg-warning' },
] as const
const results = computed(() => {
  const statistics = props.statistics
  if (!statistics) {
    return []
  }
  return resultStyles.map((result) => {
    return { ...result, count: statistics[result.key] }
  })
})
const segments = computed(() => results.value.filter(({ count }) => count > 0))
</script>

<template>
  <t-card
    v-if="statistics"
    :aria-label="label('statistics.title')"
    :body-style="{ padding: '0' }"
    class="min-w-0"
    role="region"
  >
    <div class="grid gap-3 px-client-inset-x-l py-3">
      <dl
        class="m-0 flex flex-wrap items-center justify-between gap-x-5 gap-y-2"
      >
        <div class="flex flex-wrap items-center gap-x-2">
          <dt class="font-medium text-ink">{{ label('statistics.total') }}</dt>
          <dd
            class="m-0 text-client-title-lg font-semibold text-ink tabular-nums"
          >
            {{ statistics.total.toLocaleString() }}
          </dd>
        </div>
        <div
          v-if="statistics.averageDurationMs !== undefined"
          class="flex flex-wrap items-center gap-x-2"
        >
          <dt class="text-client-body-sm text-ink-muted">
            {{ label('statistics.averageDuration') }}
          </dt>
          <dd class="m-0 font-medium text-ink tabular-nums">
            {{
              label('statistics.seconds', {
                value: (statistics.averageDurationMs / 1000).toFixed(1),
              })
            }}
          </dd>
        </div>
      </dl>
      <div class="grid gap-2.5">
        <div
          class="flex h-2 overflow-hidden rounded-full bg-panel-3"
          aria-hidden="true"
        >
          <span
            v-for="segment in segments"
            :key="segment.key"
            :data-job-result-segment="segment.key"
            :class="segment.tone"
            :style="{ flexGrow: segment.count }"
            class="basis-0"
          ></span>
        </div>
        <dl
          :aria-label="label('statistics.distribution')"
          class="m-0 grid grid-cols-[repeat(auto-fit,minmax(min(100%,7.5rem),1fr))] gap-x-4 gap-y-1.5 text-client-body-sm"
        >
          <div
            v-for="result in results"
            :key="result.key"
            class="flex flex-wrap items-center gap-x-2"
          >
            <dt class="flex items-center gap-1.5 text-ink-dim">
              <span
                aria-hidden="true"
                class="size-1.5 shrink-0 rounded-full"
                :class="result.tone"
              ></span>
              {{ label(`statistics.${result.key}`) }}
            </dt>
            <dd class="m-0 font-semibold text-ink tabular-nums">
              {{ result.count.toLocaleString() }}
            </dd>
          </div>
        </dl>
      </div>
    </div>
  </t-card>
</template>
