<script setup lang="ts">
import { computed } from 'vue'

import type { DesktopJobStatistics } from '@/shared/contracts'

import { label } from './job-labels'

/** 显示任务历史累计统计；尚无已结束尝试时不显示平均耗时。 */
const props = defineProps<{
  statistics: DesktopJobStatistics | undefined
}>()
const metrics = computed(() => {
  const value = props.statistics
  if (!value) {
    return []
  }
  const result = [
    { key: 'total', value: String(value.total) },
    { key: 'submitted', value: String(value.submitted) },
    { key: 'failed', value: String(value.failed) },
    { key: 'unknown', value: String(value.unknown) },
    { key: 'canceled', value: String(value.canceled) },
  ]
  if (value.averageDurationMs !== undefined) {
    const seconds = value.averageDurationMs / 1000
    result.push({
      key: 'averageDuration',
      value: label('statistics.seconds', { value: seconds.toFixed(1) }),
    })
  }
  return result
})
</script>

<template>
  <t-card
    v-if="metrics.length"
    class="min-w-0"
    :body-style="{ padding: '12px 16px' }"
  >
    <dl
      class="m-0 flex flex-wrap gap-x-5 gap-y-1 text-xs text-ink-dim"
      :aria-label="label('statistics.title')"
    >
      <div v-for="metric in metrics" :key="metric.key" class="flex gap-1">
        <dt>{{ label(`statistics.${metric.key}`) }}</dt>
        <dd class="m-0 font-semibold text-ink tabular-nums">
          {{ metric.value }}
        </dd>
      </div>
    </dl>
  </t-card>
</template>
