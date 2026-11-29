<script setup lang="ts">
import { DEFAULT_PRINT_LIMITS } from '@printstack/print-client/contracts'
import { computed, ref, watch } from 'vue'

import type {
  DesktopJob,
  DesktopJobAttempt,
  DesktopJobEvent,
  JobAction,
  JobOverrides,
  PrinterInfo,
} from '@/shared/contracts'

import { ClientEmptyValue, ClientTooltip } from '@/renderer/components'
import ClientIcon from '@/renderer/components/client-icon.vue'
import {
  canActOnJob,
  canEditJob,
  isListedPrinter,
  isResubmitAction,
  jobActions,
  jobCategory,
  jobOverviewState,
  jobState,
  jobStatusTheme,
  printerState,
} from '@/renderer/services/job-console'
import { describePrintSettings } from '@/renderer/utils/print-settings-labels'

import { jobSourceLabel, label } from './job-labels'

/** 显示任务快照、执行记录和重新提交表单。 */
const props = defineProps<{
  attempts: DesktopJobAttempt[]
  busy: boolean
  detailStatus: 'idle' | 'loading' | 'ready' | 'unavailable'
  duration?: string
  events: DesktopJobEvent[]
  job: DesktopJob | undefined
  printers: PrinterInfo[]
  printersReady: boolean
  sourceLabel: string
  stale: boolean
  title: string
}>()
const emit = defineEmits<{
  action: [action: JobAction, job: DesktopJob, overrides?: JobOverrides]
  close: []
  edit: [job: DesktopJob]
  navigate: [target: 'logs' | 'printers']
  preview: [attempt: DesktopJobAttempt]
  refreshPrinters: []
}>()
const copies = ref<number | string>('')
const destination = ref('')
const destinationTouched = ref(false)
const heading = ref<HTMLElement>()
const printer = computed(() =>
  props.printers.find(({ name }) => name === props.job?.printerName),
)
const device = computed(() => printerState(printer.value, props.printersReady))
const validDestination = computed(() =>
  isListedPrinter(destination.value, props.printers, props.printersReady),
)
const validCopies = computed(
  () =>
    typeof copies.value === 'number' &&
    Number.isInteger(copies.value) &&
    copies.value >= 1 &&
    copies.value <= DEFAULT_PRINT_LIMITS.maxCopies,
)
const availableActions = computed(() => {
  const job = props.job
  return job ? jobActions.filter((action) => canActOnJob(job, action)) : []
})
const problem = computed(
  () =>
    props.job &&
    (jobCategory(props.job) === 'issues' || props.job.warnings.length > 0),
)
const diagnosisHint = computed(() => {
  if (props.job?.status === 'unknown') {
    return 'unknownHint'
  }
  return device.value === 'missing' ? 'missingPrinterHint' : 'diagnosisHint'
})

watch(
  () => props.job?.id,
  () => {
    const job = props.job
    if (job) {
      copies.value = job.copies ?? 1
      destination.value = ''
      destinationTouched.value = false
    }
  },
  { immediate: true },
)
watch(
  () => props.job?.id,
  (id) => {
    if (id) {
      heading.value?.closest<HTMLElement>('[role="dialog"]')?.focus()
    }
  },
  { flush: 'post' },
)
watch(
  [() => props.job?.id, () => props.printers, () => props.printersReady],
  () => {
    if (!destinationTouched.value && props.job) {
      destination.value = isListedPrinter(
        props.job.printerName,
        props.printers,
        props.printersReady,
      )
        ? props.job.printerName
        : ''
    }
  },
  { immediate: true },
)

/** 格式化完整时间用于详情。 */
function date(value: number): string {
  return new Date(value).toLocaleString()
}

/** 以秒为单位显示单次尝试耗时，不足一秒时显示毫秒。 */
function attemptDuration(ms: number): string {
  return ms < 1000
    ? label('durationMs', { value: String(ms) })
    : label('durationValue', {
        minutes: String(Math.floor(ms / 60_000)),
        seconds: String(Math.floor(ms / 1000) % 60),
      })
}

/** 使用经过校验的参数重新提交，其他操作不带参数。 */
function apply(action: JobAction, job: DesktopJob): void {
  if (isResubmitAction(action)) {
    if (validCopies.value && validDestination.value) {
      emit('action', action, job, {
        copies: Number(copies.value),
        printerName: destination.value,
      })
    }
    return
  }
  emit('action', action, job)
}

/** 将 Tab 焦点限制在已打开的任务详情内。 */
function containTabFocus(event: KeyboardEvent): void {
  if (event.key !== 'Tab' || !(event.currentTarget instanceof HTMLElement)) {
    return
  }

  const drawer = event.currentTarget
  const controls = Array.from(
    drawer.querySelectorAll<HTMLElement>('button, input, a[href], [tabindex]'),
  ).filter(
    (control) =>
      control.tabIndex >= 0 &&
      !control.matches(':disabled') &&
      control.getClientRects().length > 0,
  )
  const first = controls[0]
  const last = controls.at(-1)
  const active = document.activeElement
  const starting = active === drawer
  if (event.shiftKey && (active === first || starting)) {
    event.preventDefault()
    last?.focus()
  } else if (!event.shiftKey && (active === last || starting)) {
    event.preventDefault()
    first?.focus()
  }
}
</script>

<template>
  <t-drawer
    drawer-class-name="job-details-drawer"
    :visible="Boolean(job)"
    :footer="availableActions.length > 0"
    :close-btn="false"
    size="min(440px, 100vw)"
    role="dialog"
    aria-modal="true"
    aria-labelledby="job-details-title"
    :inert="!job"
    close-on-esc-keydown
    destroy-on-close
    @close="emit('close')"
    @keydown="containTabFocus"
  >
    <template #header>
      <div class="flex w-full min-w-0 items-start justify-between gap-3">
        <h2
          id="job-details-title"
          ref="heading"
          class="m-0 line-clamp-2 min-w-0 flex-1 [overflow-wrap:anywhere] text-lg font-semibold"
        >
          <client-tooltip :content="title">
            <span class="line-clamp-2" tabindex="0">{{ title }}</span>
          </client-tooltip>
        </h2>
        <t-button
          class="shrink-0"
          shape="square"
          variant="text"
          :aria-label="label('close')"
          @click="emit('close')"
        >
          <client-icon name="close" class="size-4" />
        </t-button>
      </div>
    </template>

    <div v-if="job" class="job-drawer @container grid min-w-0 gap-5 text-sm">
      <t-card>
        <div class="grid gap-2">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <t-tag variant="light" :theme="jobStatusTheme(job)">
              {{ label(`overviewStatus.${jobOverviewState(job)}`) }}
            </t-tag>
            <span
              v-if="job.paused || job.status === 'submitted'"
              class="text-ink-dim"
            >
              {{ label(`status.${jobState(job)}`) }}
            </span>
            <span v-if="job.cancelPending" class="text-ink-dim">
              {{ label('status.cancelPending') }}
            </span>
            <span v-if="duration" class="tabular-nums text-ink-dim">
              {{ label('duration') }} · {{ duration }}
            </span>
          </div>
          <div
            class="flex flex-wrap items-center gap-2 [overflow-wrap:anywhere]"
          >
            <client-icon name="print" class="size-4 shrink-0 text-ink-muted" />
            <strong>{{ printer?.displayName || job.printerName }}</strong>
            <span class="text-ink-dim">{{ label(`device.${device}`) }}</span>
          </div>
          <p v-if="job.status === 'submitted'" class="m-0 text-ink-dim">
            {{ label('submittedNote') }}
          </p>
        </div>
      </t-card>
      <t-alert v-if="stale" theme="warning" :message="label('stale')" />
      <t-alert
        v-if="problem || !['available', 'unverified'].includes(device)"
        :theme="jobCategory(job) === 'issues' ? 'error' : 'warning'"
        :title="label('diagnosis')"
      >
        <template #message>
          <div class="grid gap-1.5 [overflow-wrap:anywhere]">
            <span>
              {{ label(diagnosisHint) }}
            </span>
            <div class="flex flex-wrap gap-1">
              <t-button variant="text" @click="emit('navigate', 'printers')">
                {{ label('checkPrinters') }}
              </t-button>
              <t-button variant="text" @click="emit('navigate', 'logs')">
                {{ label('openLogs') }}
              </t-button>
            </div>
          </div>
        </template>
      </t-alert>
      <t-descriptions
        :title="label('jobInfo')"
        :column="1"
        table-layout="fixed"
      >
        <t-descriptions-item :label="label('id')">
          <span data-selectable-text class="font-mono">{{ job.id }}</span>
        </t-descriptions-item>
        <t-descriptions-item
          v-if="job.status === 'queued' && job.queuePosition !== undefined"
          :label="label('queuePosition')"
        >
          <span class="tabular-nums">{{ job.queuePosition }}</span>
        </t-descriptions-item>
        <t-descriptions-item :label="label('source')">
          {{ sourceLabel }}
        </t-descriptions-item>
        <t-descriptions-item :label="label('created')">
          {{ date(job.createdAt) }}
        </t-descriptions-item>
        <t-descriptions-item :label="label('updated')">
          {{ date(job.updatedAt) }}
        </t-descriptions-item>
        <t-descriptions-item
          v-if="job.previousJobId"
          :label="label('previousJob')"
        >
          <span class="font-mono">{{ job.previousJobId }}</span>
        </t-descriptions-item>
      </t-descriptions>
      <details
        v-if="job.source || job.error || job.warnings.length"
        class="[overflow-wrap:anywhere] text-sm text-ink-dim"
      >
        <summary class="cursor-pointer">
          {{ label('technicalDetails') }}
        </summary>
        <div class="mt-2 grid gap-1">
          <p v-if="job.source" class="m-0">
            {{ label('sourceId', { source: job.source }) }}
          </p>
          <p v-if="job.error" data-selectable-text class="m-0">
            {{ job.error }}
          </p>
          <ul v-if="job.warnings.length" class="m-0 grid gap-1 pl-4">
            <li v-for="(warning, index) in job.warnings" :key="index">
              {{ warning }}
            </li>
          </ul>
        </div>
      </details>
      <t-descriptions
        :title="label('contentInfo')"
        :column="1"
        table-layout="fixed"
      >
        <t-descriptions-item :label="label('contentName')">
          <client-empty-value v-if="!job.name" inline />
          <span v-else data-selectable-text class="font-mono">
            {{ job.name }}
          </span>
        </t-descriptions-item>
        <t-descriptions-item :label="label('format')">
          <client-empty-value v-if="!job.format" inline />
          <span v-else>{{ label(`formats.${job.format}`) }}</span>
        </t-descriptions-item>
        <t-descriptions-item :label="label('pages')">
          <client-empty-value v-if="job.pages === undefined" inline />
          <span v-else class="tabular-nums">{{ job.pages }}</span>
        </t-descriptions-item>
      </t-descriptions>
      <t-descriptions
        :title="label('printSettings')"
        :column="1"
        table-layout="fixed"
      >
        <t-descriptions-item :label="label('printer')">
          {{ job.printerName }}
        </t-descriptions-item>
        <t-descriptions-item :label="label('copies')">
          <client-empty-value v-if="job.copies === undefined" inline />
          <span v-else class="tabular-nums">{{ job.copies }}</span>
        </t-descriptions-item>
        <t-descriptions-item
          v-for="parameter in describePrintSettings(job.options)"
          :key="parameter.label"
          :label="parameter.label"
        >
          {{ parameter.value }}
        </t-descriptions-item>
      </t-descriptions>
      <section
        v-if="jobCategory(job) !== 'active'"
        class="job-drawer__section min-w-0"
      >
        <h3 class="job-drawer__section-title">{{ label('resubmit') }}</h3>
        <div
          v-if="job.canReprint"
          class="job-drawer__resubmit grid min-w-0 grid-cols-[minmax(0,1fr)_minmax(0,104px)] gap-2 @max-[240px]:grid-cols-[minmax(0,1fr)]"
        >
          <label class="grid min-w-0 content-start gap-1">
            {{ label('printer') }}
            <t-select
              v-model="destination"
              :disabled="busy || !printersReady"
              :status="printersReady && !validDestination ? 'error' : 'default'"
              :input-props="{ placeholder: label('choosePrinter') }"
              :aria-describedby="
                !printersReady || !validDestination
                  ? 'job-printer-hint'
                  : undefined
              "
              :aria-invalid="printersReady && !validDestination"
              @change="destinationTouched = true"
            >
              <t-option
                v-if="
                  destination &&
                  !printers.some((entry) => entry.name === destination)
                "
                :value="destination"
                :label="destination"
                disabled
              />
              <t-option
                v-for="entry in printers"
                :key="entry.name"
                :value="entry.name"
                :label="entry.displayName || entry.name"
              />
            </t-select>
          </label>
          <label class="grid min-w-0 content-start gap-1">
            {{ label('copies') }}
            <t-input-number
              v-model="copies"
              class="!w-full"
              theme="normal"
              :input-props="{ name: 'job-copies' }"
              :min="1"
              :max="DEFAULT_PRINT_LIMITS.maxCopies"
              :step="1"
              allow-input-over-limit
              :disabled="busy"
              :status="validCopies ? 'default' : 'error'"
              :aria-invalid="!validCopies"
              :aria-describedby="validCopies ? undefined : 'job-copies-error'"
            />
          </label>
          <p
            v-if="printersReady && !validDestination"
            id="job-printer-hint"
            class="col-span-full m-0 text-danger"
          >
            {{
              label(
                printers.length
                  ? 'chooseAvailablePrinter'
                  : 'noAvailablePrinters',
              )
            }}
          </p>
          <div
            v-else-if="!printersReady"
            id="job-printer-hint"
            class="col-span-full flex flex-wrap items-center gap-2 text-ink-dim"
          >
            <span>{{ label('printersUnverified') }}</span>
            <t-button
              variant="text"
              :disabled="busy"
              @click="emit('refreshPrinters')"
            >
              {{ label('refreshPrinters') }}
            </t-button>
          </div>
          <p
            v-if="!validCopies"
            id="job-copies-error"
            class="col-span-full m-0 text-danger"
          >
            {{
              label('invalidCopies', {
                max: String(DEFAULT_PRINT_LIMITS.maxCopies),
              })
            }}
          </p>
        </div>
        <p v-else class="m-0 text-ink-dim">{{ label('contentUnavailable') }}</p>
      </section>
      <section class="job-drawer__section min-w-0">
        <h3 class="job-drawer__section-title">{{ label('timeline') }}</h3>
        <t-loading v-if="detailStatus === 'loading'" size="small" />
        <t-alert
          v-else-if="detailStatus === 'unavailable'"
          theme="warning"
          :message="label('detailUnavailable')"
        />
        <p v-else-if="!events.length" class="m-0 text-ink-dim">
          {{ label('noEvents') }}
        </p>
        <t-timeline
          v-else
          class="job-drawer__timeline"
          theme="dot"
          mode="same"
          label-align="left"
        >
          <t-timeline-item v-for="event in events" :key="event.id">
            <div class="flex flex-wrap items-start justify-between gap-x-2">
              <span>{{ label(`status.${event.eventType}`) }}</span>
              <time class="tabular-nums text-ink-muted">
                {{ date(event.timestamp) }}
              </time>
            </div>
            <p
              v-if="event.actor !== 'system'"
              class="m-0 text-xs text-ink-dim [overflow-wrap:anywhere]"
            >
              {{
                label('eventActor', {
                  actor:
                    event.actor === job.source
                      ? sourceLabel
                      : jobSourceLabel(event.actor),
                })
              }}
            </p>
          </t-timeline-item>
        </t-timeline>
      </section>
      <section
        v-if="detailStatus === 'ready' && attempts.length"
        class="job-drawer__section min-w-0"
      >
        <h3 class="job-drawer__section-title">{{ label('attempts') }}</h3>
        <ol class="m-0 grid list-none gap-2 p-0">
          <li
            v-for="attempt in attempts"
            :key="attempt.id"
            class="rounded border border-edge p-2"
          >
            <div class="flex flex-wrap items-start justify-between gap-x-2">
              <strong>
                {{
                  label('attemptNumber', {
                    number: String(attempt.attemptNumber),
                  })
                }}
              </strong>
              <span class="flex items-center gap-2">
                <span>{{ label(`attemptStatus.${attempt.status}`) }}</span>
                <t-button
                  v-if="attempt.hasArtifact"
                  variant="text"
                  size="small"
                  @click="emit('preview', attempt)"
                >
                  {{ label('actions.preview') }}
                </t-button>
              </span>
            </div>
            <dl class="job-drawer__attempt m-0 mt-1 text-xs text-ink-dim">
              <dt>{{ label('attemptStarted') }}</dt>
              <dd class="tabular-nums">{{ date(attempt.startedAt) }}</dd>
              <dt>{{ label('printer') }}</dt>
              <dd class="[overflow-wrap:anywhere]">
                {{ attempt.printerName }}
              </dd>
              <dt>{{ label('copies') }}</dt>
              <dd>{{ attempt.copies }}</dd>
              <template v-if="attempt.pages !== undefined">
                <dt>{{ label('pages') }}</dt>
                <dd>{{ attempt.pages }}</dd>
              </template>
              <template v-if="attempt.durationMs !== undefined">
                <dt>{{ label('duration') }}</dt>
                <dd class="tabular-nums">
                  {{ attemptDuration(attempt.durationMs) }}
                </dd>
              </template>
              <dt>{{ label('artifact') }}</dt>
              <dd>
                {{
                  label(
                    attempt.hasArtifact ? 'artifactSaved' : 'artifactMissing',
                  )
                }}
              </dd>
            </dl>
            <details
              v-if="attempt.error || attempt.warnings.length"
              class="mt-1 text-xs text-ink-dim [overflow-wrap:anywhere]"
            >
              <summary class="cursor-pointer">
                {{ label('technicalDetails') }}
              </summary>
              <p v-if="attempt.error" data-selectable-text>
                {{ attempt.error }}
              </p>
              <ul v-if="attempt.warnings.length" class="m-0 pl-4">
                <li v-for="(warning, index) in attempt.warnings" :key="index">
                  {{ warning }}
                </li>
              </ul>
            </details>
          </li>
        </ol>
      </section>
    </div>
    <template #footer>
      <div
        v-if="job"
        class="job-details-drawer__actions flex flex-wrap justify-end gap-2"
      >
        <t-button
          v-if="canEditJob(job)"
          :disabled="busy || stale"
          variant="outline"
          @click="emit('edit', job)"
        >
          {{ label('actions.edit') }}
        </t-button>
        <t-button
          v-for="action in availableActions"
          :key="action"
          :theme="action === 'remove' ? 'danger' : 'primary'"
          :variant="
            ['retry', 'reprint', 'resume'].includes(action) ? 'base' : 'outline'
          "
          :disabled="
            busy ||
            stale ||
            (isResubmitAction(action) && (!validCopies || !validDestination))
          "
          @click="apply(action, job)"
        >
          {{ label(`actions.${action}`) }}
        </t-button>
      </div>
    </template>
  </t-drawer>
</template>

<style scoped>
.job-drawer > :deep(.t-descriptions),
.job-drawer__section {
  border-top: 1px solid var(--color-edge);
  padding-top: var(--spacing-client-gutter-l);
}
.job-drawer__section-title {
  margin: 0 0 var(--spacing-client-gutter-m);
  color: var(--color-ink);
  font-size: var(--text-client-title-md);
  line-height: var(--text-client-title-md--line-height);
  font-weight: 600;
}
.job-drawer__timeline :deep(.t-timeline-item) {
  --job-timeline-line-height: 24px;
  line-height: var(--job-timeline-line-height);
}
.job-drawer__timeline :deep(.t-timeline-item__content) {
  min-width: 0;
  font-size: var(--text-client-body-md);
  line-height: var(--job-timeline-line-height);
}
.job-drawer__timeline :deep(.t-timeline-item__dot) {
  top: calc((var(--job-timeline-line-height) - 8px) / 2);
}
.job-drawer__timeline :deep(.t-timeline-item__tail) {
  top: calc((var(--job-timeline-line-height) + 8px) / 2 + 8px);
  height: auto;
  padding-bottom: 0;
}
.job-drawer__resubmit :deep(.t-select__wrap),
.job-drawer__resubmit :deep(.t-input-number),
.job-drawer__resubmit :deep(.t-input__wrap),
.job-drawer__resubmit :deep(.t-input) {
  min-width: 0;
  max-width: 100%;
}

.job-drawer :deep(.t-descriptions__body) {
  overflow-wrap: anywhere;
}
.job-drawer :deep(.t-descriptions__label) {
  width: 94px;
}
.job-drawer__attempt {
  display: grid;
  grid-template-columns: max-content minmax(0, 1fr);
  gap: 2px 12px;
}
.job-drawer__attempt dd {
  margin: 0;
}
</style>

<style>
.job-details-drawer .t-drawer__header {
  min-height: 0;
  padding: 16px 20px;
}
.job-details-drawer .t-drawer__body {
  padding: 20px;
}
.job-details-drawer .t-drawer__footer {
  padding: 12px 20px;
}
.job-details-drawer .t-drawer__footer .job-details-drawer__actions .t-button {
  margin: 0;
}
</style>
