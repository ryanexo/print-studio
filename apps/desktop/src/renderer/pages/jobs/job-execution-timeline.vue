<script setup lang="ts">
import { computed } from 'vue'

import type {
  DesktopJob,
  DesktopJobAttempt,
  DesktopJobEvent,
} from '@/shared/contracts'

import ClientIcon from '@/renderer/components/client-icon.vue'
import { jobState, jobStatusTheme } from '@/renderer/services/job-console'

import { jobSourceLabel, label } from './job-labels'

/** 将尝试挂在最近的关联事件下，保留没有关联事件的历史尝试。 */
const props = defineProps<{
  attempts: DesktopJobAttempt[]
  detailStatus: 'idle' | 'loading' | 'ready' | 'unavailable'
  events: DesktopJobEvent[]
  job: DesktopJob
  sourceLabel: string
}>()
const emit = defineEmits<{
  preview: [attempt: DesktopJobAttempt, trigger: EventTarget | null]
}>()
const statusTheme = computed(() => {
  const theme = jobStatusTheme(props.job)
  return theme === 'danger' ? 'error' : theme
})
const timeline = computed(() => {
  const remaining = new Map(
    props.attempts.map((attempt) => [attempt.id, attempt]),
  )
  const events = [...props.events].sort((a, b) => b.id - a.id)
  const currentId = events.find(
    (event) => event.eventType === jobState(props.job),
  )?.id
  const nodes = events.map((event) => {
    const attempt = event.attemptId ? remaining.get(event.attemptId) : undefined
    if (attempt) {
      remaining.delete(attempt.id)
    }
    return {
      attempt,
      current: event.id === currentId,
      event,
      key: `event-${event.id}`,
      time: event.timestamp,
    }
  })
  const unlinked = [...remaining.values()].map((attempt) => {
    return {
      attempt,
      current: false,
      event: undefined,
      key: `attempt-${attempt.id}`,
      time: attempt.finishedAt ?? attempt.startedAt,
    }
  })
  return [...nodes, ...unlinked].sort((a, b) => b.time - a.time)
})

/** 显示尝试的实际耗时，不足一秒时保留毫秒。 */
function duration(ms: number): string {
  return ms < 1000
    ? label('durationMs', { value: String(ms) })
    : label('durationValue', {
        minutes: String(Math.floor(ms / 60_000)),
        seconds: String(Math.floor(ms / 1000) % 60),
      })
}
</script>

<template>
  <t-loading
    v-if="detailStatus === 'loading' && !timeline.length"
    size="small"
  />
  <t-alert
    v-if="detailStatus === 'unavailable'"
    theme="warning"
    :message="label('detailUnavailable')"
  />
  <p
    v-else-if="detailStatus === 'ready' && !timeline.length"
    class="m-0 text-ink-dim"
  >
    {{ label('noEvents') }}
  </p>
  <t-timeline
    v-if="timeline.length"
    class="job-execution-timeline"
    theme="dot"
    mode="same"
    label-align="left"
    :aria-label="label('timelineOrder')"
  >
    <t-timeline-item
      v-for="node in timeline"
      :key="node.key"
      :dot-color="node.current ? statusTheme : 'default'"
    >
      <div
        class="flex flex-wrap items-baseline justify-between gap-x-3 text-ink"
      >
        <span :class="node.current && 'font-semibold'">
          {{
            node.event
              ? label(`status.${node.event.eventType}`)
              : label(`attemptStatus.${node.attempt?.status}`)
          }}
          <span
            v-if="node.current"
            class="ml-1 text-xs font-medium text-ink-dim"
          >
            {{ label('currentStatus') }}
          </span>
        </span>
        <time
          class="text-xs text-ink-dim tabular-nums"
          :datetime="new Date(node.time).toISOString()"
        >
          {{ new Date(node.time).toLocaleString() }}
        </time>
      </div>
      <p
        v-if="node.event && node.event.actor !== 'system'"
        class="m-0 text-xs text-ink-dim [overflow-wrap:anywhere]"
      >
        {{
          label('eventActor', {
            actor:
              node.event.actor === job.source
                ? sourceLabel
                : jobSourceLabel(node.event.actor),
          })
        }}
      </p>
      <details v-if="node.attempt" class="group">
        <summary
          class="flex min-h-7 w-fit cursor-pointer list-none flex-wrap items-center gap-1 rounded-sm text-xs text-ink-dim hover:text-brand-ink [&::-webkit-details-marker]:hidden"
        >
          <client-icon name="chevron" class="size-4 group-open:rotate-90" />
          {{
            attempts.length === 1 && node.attempt.attemptNumber === 1
              ? label('attemptDetails')
              : label('numberedAttemptDetails', {
                  number: String(node.attempt.attemptNumber),
                })
          }}
          <t-tag
            v-if="node.attempt.warnings.length"
            size="small"
            variant="light"
            theme="warning"
          >
            {{
              label('printWarningCount', {
                count: String(new Set(node.attempt.warnings).size),
              })
            }}
          </t-tag>
        </summary>
        <div
          class="mt-1 mb-2 rounded-md bg-panel-2 p-3 text-xs [overflow-wrap:anywhere]"
        >
          <dl
            class="m-0 grid gap-x-4 gap-y-1.5 @min-[480px]:grid-cols-2 [&_dd]:m-0 [&_dd]:text-ink [&_dt]:text-ink-dim [&>div]:grid [&>div]:grid-cols-[4.5rem_minmax(0,1fr)]"
          >
            <div>
              <dt>{{ label('attemptStarted') }}</dt>
              <dd class="tabular-nums">
                {{ new Date(node.attempt.startedAt).toLocaleString() }}
              </dd>
            </div>
            <div v-if="node.attempt.durationMs !== undefined">
              <dt>{{ label('duration') }}</dt>
              <dd class="tabular-nums">
                {{ duration(node.attempt.durationMs) }}
              </dd>
            </div>
            <div>
              <dt>{{ label('copies') }}</dt>
              <dd>{{ node.attempt.copies }}</dd>
            </div>
            <div v-if="node.attempt.pages !== undefined">
              <dt>{{ label('pages') }}</dt>
              <dd>{{ node.attempt.pages }}</dd>
            </div>
            <div class="col-span-full">
              <dt>{{ label('printer') }}</dt>
              <dd>{{ node.attempt.printerName }}</dd>
            </div>
            <div
              v-if="node.event?.eventType !== node.attempt.status"
              class="col-span-full"
            >
              <dt>{{ label('attemptResult') }}</dt>
              <dd>{{ label(`attemptStatus.${node.attempt.status}`) }}</dd>
            </div>
          </dl>
          <p
            v-if="node.attempt.error"
            class="mt-2 mb-0 text-ink-dim"
            data-selectable-text
          >
            {{ node.attempt.error }}
          </p>
          <div v-if="node.attempt.warnings.length" class="mt-2 text-ink-dim">
            <strong class="font-semibold text-ink">
              {{ label('printWarnings') }}
            </strong>
            <ul class="mt-1 mb-0 grid gap-1 pl-5" data-selectable-text>
              <li
                v-for="warning in new Set(node.attempt.warnings)"
                :key="warning"
              >
                {{ warning }}
              </li>
            </ul>
          </div>
          <t-button
            v-if="node.attempt.hasArtifact"
            class="mt-1"
            theme="primary"
            variant="text"
            size="small"
            @click="emit('preview', node.attempt, $event.currentTarget)"
          >
            <template #icon><client-icon name="eye" class="size-4" /></template>
            {{ label('viewArtifact') }}
          </t-button>
          <p v-else class="mt-2 mb-0 text-ink-dim">
            {{ label('artifactMissing') }}
          </p>
        </div>
      </details>
    </t-timeline-item>
  </t-timeline>
</template>

<style scoped>
.job-execution-timeline :deep(.t-timeline-item) {
  line-height: 24px;
}
.job-execution-timeline :deep(.t-timeline-item__content) {
  min-width: 0;
  font-size: var(--text-client-body-md);
  line-height: var(--text-client-body-md--line-height);
}
.job-execution-timeline :deep(.t-timeline-item__dot) {
  top: 7px;
}
.job-execution-timeline :deep(.t-timeline-item__tail) {
  top: 18px;
  height: auto;
  padding-bottom: 0;
}
</style>
