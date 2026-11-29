<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import type {
  DesktopJob,
  DesktopJobAttempt,
  DesktopJobEvent,
  JobAction,
  PrinterInfo,
} from '@/shared/contracts'

import { ClientEmptyValue } from '@/renderer/components'
import ClientIcon from '@/renderer/components/client-icon.vue'
import {
  canActOnJob,
  canEditJob,
  isResubmitAction,
  jobActions,
  jobCategory,
  jobState,
  jobStatusTheme,
  printerState,
} from '@/renderer/services/job-console'
import { describePrintSettings } from '@/renderer/utils/print-settings-labels'

import JobExecutionTimeline from './job-execution-timeline.vue'
import { label } from './job-labels'

/** 展示任务状态、详情页签与固定操作区。 */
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
}>()
const emit = defineEmits<{
  action: [
    action: JobAction,
    job: DesktopJob,
    options?: 'configure',
    trigger?: EventTarget | null,
  ]
  close: []
  edit: [job: DesktopJob, trigger: EventTarget | null]
  navigate: [target: 'logs' | 'printers']
  preview: [attempt: DesktopJobAttempt, trigger: EventTarget | null]
}>()
const heading = ref<HTMLElement>()
const tabs = [
  { id: 'task', label: 'jobInfo' },
  { id: 'file', label: 'contentInfo' },
  { id: 'settings', label: 'printSettings' },
  { id: 'history', label: 'timeline' },
] as const
const activeTab = ref<(typeof tabs)[number]['id']>('task')
const tabBody = ref<HTMLElement>()
watch(activeTab, () => {
  if (tabBody.value) {
    tabBody.value.scrollTop = 0
  }
})
const printer = computed(() =>
  props.printers.find(({ name }) => name === props.job?.printerName),
)
const device = computed(() => printerState(printer.value, props.printersReady))
const actions = computed(() => {
  const job = props.job
  return job ? jobActions.filter((action) => canActOnJob(job, action)) : []
})
const mainAction = computed(
  () =>
    actions.value.find(
      (action) => isResubmitAction(action) || action === 'resume',
    ) ?? actions.value.find((action) => action === 'pause'),
)
const diagnosisHint = computed(() => {
  if (props.job?.status === 'unknown') {
    return 'unknownHint'
  }
  if (props.job?.status === 'failed') {
    return 'diagnosisHint'
  }
  return undefined
})
const factsLayout =
  'm-0 grid gap-x-5 gap-y-3 @min-[480px]:grid-cols-2 [&_dd]:m-0 [&_dd]:min-w-0 [&_dd]:[overflow-wrap:anywhere] [&_dd]:text-ink [&_dt]:text-ink-dim [&>div]:grid [&>div]:grid-cols-[5rem_minmax(0,1fr)]'
const warnings = computed(() => [...new Set(props.job?.warnings)])

watch(
  () => props.job?.id,
  () => {
    activeTab.value = 'task'
  },
)
watch(
  heading,
  (element) => {
    if (!element) {
      return
    }
    element.focus({ preventScroll: true })
    if (document.activeElement !== element) {
      element
        .closest<HTMLElement>('.job-details-drawer')
        ?.focus({ preventScroll: true })
    }
  },
  { flush: 'post' },
)

/** 正文动画结束后，将抽屉容器上的初始焦点移至标题。 */
function finishOpening(event: TransitionEvent): void {
  if (
    props.job &&
    event.propertyName === 'transform' &&
    event.target instanceof HTMLElement &&
    event.target.matches('.t-drawer__content-wrapper') &&
    document.activeElement === event.currentTarget
  ) {
    heading.value?.focus({ preventScroll: true })
  }
}

/** 格式化本地时间，供时间元素的人类可读部分使用。 */
function date(value: number): string {
  return new Date(value).toLocaleString()
}

/** 用方向键或首尾键切换页签，同时将焦点移动到选中项。 */
function navigateTabs(event: KeyboardEvent, index: number): void {
  const last = tabs.length - 1
  const next = {
    ArrowLeft: index === 0 ? last : index - 1,
    ArrowRight: index === last ? 0 : index + 1,
    End: last,
    Home: 0,
  }[event.key]
  if (next === undefined || !(event.currentTarget instanceof HTMLElement)) {
    return
  }
  event.preventDefault()
  activeTab.value = tabs[next].id
  event.currentTarget.parentElement?.querySelectorAll('button')[next]?.focus()
}

/** 处理抽屉内的 Escape 和 Tab 焦点循环。 */
function handleDrawerKeyboard(event: KeyboardEvent): void {
  if (event.key === 'Escape' && !event.isComposing && props.job) {
    event.stopPropagation()
    emit('close')
    return
  }
  if (event.key !== 'Tab' || !(event.currentTarget instanceof HTMLElement)) {
    return
  }
  const drawer = event.currentTarget
  const controls = Array.from(
    drawer.querySelectorAll<HTMLElement>(
      'button, input, a[href], [tabindex], summary',
    ),
  ).filter(
    (control) =>
      control.tabIndex >= 0 &&
      !control.matches(':disabled') &&
      control.getClientRects().length > 0,
  )
  const first = controls[0]
  const last = controls.at(-1)
  const active = document.activeElement
  const starting = active === heading.value || active === drawer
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
    :footer="Boolean(job && (canEditJob(job) || actions.length))"
    :close-btn="false"
    size="min(640px, 100vw)"
    role="dialog"
    aria-modal="true"
    aria-labelledby="job-details-title"
    :inert="!job"
    :close-on-esc-keydown="false"
    destroy-on-close
    @close="emit('close')"
    @keydown="handleDrawerKeyboard"
    @transitionend="finishOpening"
  >
    <template #header>
      <div
        v-if="job"
        class="flex w-full min-w-0 items-start justify-between gap-3"
      >
        <div class="min-w-0">
          <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h2
              id="job-details-title"
              ref="heading"
              class="m-0 text-client-title-lg font-semibold"
              tabindex="-1"
            >
              {{ label('detailsTitle') }}
            </h2>
            <t-tag variant="light" :theme="jobStatusTheme(job)">
              {{
                label(
                  job.status === 'submitted'
                    ? 'overviewStatus.submitted'
                    : `status.${jobState(job)}`,
                )
              }}
            </t-tag>
          </div>
          <div
            class="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs font-normal text-ink-dim"
          >
            <span>
              {{ label('created') }}
              <time
                class="tabular-nums"
                :datetime="new Date(job.createdAt).toISOString()"
              >
                {{ date(job.createdAt) }}
              </time>
            </span>
            <span v-if="duration">
              {{ label('clientDuration') }}
              <strong class="font-semibold text-ink tabular-nums">
                {{ duration }}
              </strong>
            </span>
          </div>
        </div>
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

    <div
      v-if="job"
      class="job-details-drawer__content @container flex min-h-0 min-w-0 flex-1 flex-col text-sm"
    >
      <div class="mx-5 mb-3 grid shrink-0 gap-2">
        <div
          class="flex min-w-0 items-start gap-3 rounded-md bg-panel-2 px-3.5 py-3 text-client-body-md"
        >
          <span
            class="mt-0.5 grid size-8 shrink-0 place-items-center rounded-md bg-panel-3 text-brand-ink"
          >
            <client-icon name="print" class="size-4" />
          </span>
          <div class="min-w-0 flex-1 [overflow-wrap:anywhere]">
            <dl class="m-0 grid gap-y-0.5">
              <dt class="text-ink-dim">{{ label('printTarget') }}</dt>
              <dd
                class="m-0 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5"
              >
                <strong
                  class="min-w-0 font-semibold text-ink"
                  data-selectable-text
                >
                  {{ printer?.displayName || job.printerName }}
                </strong>
                <span class="text-ink-dim">
                  {{ label(`device.${device}`) }}
                </span>
              </dd>
            </dl>
            <p v-if="diagnosisHint" class="mt-2 mb-0 text-ink-dim">
              {{ label(diagnosisHint) }}
            </p>
            <div
              v-if="
                diagnosisHint ||
                ['offline', 'paper', 'attention'].includes(device)
              "
              class="mt-1 flex flex-wrap gap-x-2"
            >
              <t-button
                size="small"
                variant="text"
                @click="emit('navigate', 'printers')"
              >
                {{ label('checkPrinters') }}
              </t-button>
              <t-button
                v-if="diagnosisHint"
                size="small"
                variant="text"
                @click="emit('navigate', 'logs')"
              >
                {{ label('openLogs') }}
              </t-button>
            </div>
          </div>
        </div>
        <t-alert v-if="stale" theme="warning" :message="label('stale')" />
      </div>

      <div
        class="flex shrink-0 gap-x-1 border-b border-edge px-3 @min-[440px]:gap-x-3 @min-[440px]:px-5"
        role="tablist"
        :aria-label="label('detailsNavigation')"
      >
        <button
          v-for="(tab, index) in tabs"
          :id="`job-tab-${tab.id}`"
          :key="tab.id"
          class="min-h-client-control-m cursor-pointer border-b-2 border-transparent px-2 py-2 text-xs font-medium whitespace-nowrap text-ink-dim hover:text-brand-ink aria-selected:border-current aria-selected:text-brand-ink @min-[440px]:text-sm"
          type="button"
          role="tab"
          :tabindex="activeTab === tab.id ? 0 : -1"
          :aria-selected="activeTab === tab.id"
          :aria-controls="`job-panel-${tab.id}`"
          @click="activeTab = tab.id"
          @keydown="navigateTabs($event, index)"
        >
          {{ label(tab.label) }}
        </button>
      </div>
      <div ref="tabBody" class="min-h-0 flex-1 overflow-auto p-5">
        <section
          v-show="activeTab === 'task'"
          id="job-panel-task"
          role="tabpanel"
          aria-labelledby="job-tab-task"
          tabindex="0"
        >
          <dl :class="factsLayout">
            <div>
              <dt>{{ label('source') }}</dt>
              <dd>{{ sourceLabel }}</dd>
            </div>
            <div>
              <dt>{{ label('updated') }}</dt>
              <dd class="tabular-nums">{{ date(job.updatedAt) }}</dd>
            </div>
            <div
              v-if="job.status === 'queued' && job.queuePosition !== undefined"
            >
              <dt>{{ label('queuePosition') }}</dt>
              <dd class="tabular-nums">{{ job.queuePosition }}</dd>
            </div>
            <div class="col-span-full">
              <dt>{{ label('id') }}</dt>
              <dd class="font-client-mono text-xs" data-selectable-text>
                {{ job.id }}
              </dd>
            </div>
            <div v-if="job.previousJobId" class="col-span-full">
              <dt>{{ label('previousJob') }}</dt>
              <dd class="font-client-mono text-xs" data-selectable-text>
                {{ job.previousJobId }}
              </dd>
            </div>
          </dl>
          <details
            v-if="job.source || job.error || warnings.length"
            :key="job.id"
            class="group mt-4"
          >
            <summary
              class="flex min-h-client-control-m w-fit cursor-pointer list-none flex-wrap items-center gap-2 rounded-sm text-ink-dim hover:text-brand-ink [&::-webkit-details-marker]:hidden"
            >
              <client-icon name="chevron" class="size-4 group-open:rotate-90" />
              {{ label('technicalDetails') }}
              <t-tag
                v-if="warnings.length"
                size="small"
                variant="light"
                theme="warning"
              >
                {{
                  label('printWarningCount', { count: String(warnings.length) })
                }}
              </t-tag>
            </summary>
            <div
              class="mt-1 grid gap-2 rounded-md bg-panel-2 p-3 text-xs text-ink-dim [overflow-wrap:anywhere]"
            >
              <p v-if="job.source" class="m-0" data-selectable-text>
                {{ label('sourceId', { source: job.source }) }}
              </p>
              <p v-if="job.error" class="m-0" data-selectable-text>
                {{ job.error }}
              </p>
              <div v-if="warnings.length">
                <strong class="font-semibold text-ink">
                  {{ label('printWarnings') }}
                </strong>
                <ul class="mt-1 mb-0 grid gap-1 pl-5" data-selectable-text>
                  <li v-for="warning in warnings" :key="warning">
                    {{ warning }}
                  </li>
                </ul>
              </div>
            </div>
          </details>
        </section>
        <section
          v-show="activeTab === 'file'"
          id="job-panel-file"
          role="tabpanel"
          aria-labelledby="job-tab-file"
          tabindex="0"
        >
          <dl :class="factsLayout">
            <div class="col-span-full">
              <dt>{{ label('contentName') }}</dt>
              <dd>
                <span v-if="job.name" data-selectable-text>{{ job.name }}</span>
                <client-empty-value v-else inline />
              </dd>
            </div>
            <div>
              <dt>{{ label('format') }}</dt>
              <dd>
                <span v-if="job.format">
                  {{ label(`formats.${job.format}`) }}
                </span>
                <client-empty-value v-else inline />
              </dd>
            </div>
            <div>
              <dt>{{ label('pages') }}</dt>
              <dd class="tabular-nums">
                <span v-if="job.pages !== undefined">{{ job.pages }}</span>
                <client-empty-value v-else inline />
              </dd>
            </div>
          </dl>
        </section>
        <section
          v-show="activeTab === 'settings'"
          id="job-panel-settings"
          role="tabpanel"
          aria-labelledby="job-tab-settings"
          tabindex="0"
        >
          <dl :class="factsLayout">
            <div>
              <dt>{{ label('copies') }}</dt>
              <dd class="tabular-nums">
                <span v-if="job.copies !== undefined">{{ job.copies }}</span>
                <client-empty-value v-else inline />
              </dd>
            </div>
            <div
              v-for="parameter in describePrintSettings(job.options)"
              :key="parameter.label"
            >
              <dt>{{ parameter.label }}</dt>
              <dd>{{ parameter.value }}</dd>
            </div>
          </dl>
        </section>
        <section
          v-show="activeTab === 'history'"
          id="job-panel-history"
          role="tabpanel"
          aria-labelledby="job-tab-history"
          tabindex="0"
        >
          <job-execution-timeline
            :key="job.id"
            :attempts="attempts"
            :detail-status="detailStatus"
            :events="events"
            :job="job"
            :source-label="sourceLabel"
            @preview="(attempt, trigger) => emit('preview', attempt, trigger)"
          />
        </section>
      </div>
    </div>

    <template #footer>
      <div v-if="job" class="flex w-full flex-wrap items-center gap-2">
        <t-button
          v-if="actions.includes('remove')"
          theme="danger"
          variant="text"
          :disabled="busy || stale"
          @click="
            emit('action', 'remove', job, undefined, $event.currentTarget)
          "
        >
          <template #icon>
            <client-icon name="delete" class="size-4" />
          </template>
          {{ label('actions.remove') }}
        </t-button>
        <span class="grow"></span>
        <p
          v-if="jobCategory(job) !== 'active' && !job.canReprint"
          class="m-0 min-w-0 text-xs text-ink-dim"
        >
          {{ label('contentUnavailable') }}
        </p>
        <t-button
          v-if="canEditJob(job)"
          theme="default"
          variant="outline"
          :disabled="busy || stale"
          @click="emit('edit', job, $event.currentTarget)"
        >
          {{ label('actions.edit') }}
        </t-button>
        <template v-for="action in actions" :key="action">
          <t-button
            v-if="action !== 'remove' && action !== mainAction"
            theme="default"
            variant="outline"
            :disabled="busy || stale"
            @click="emit('action', action, job)"
          >
            {{ label(`actions.${action}`) }}
          </t-button>
        </template>
        <t-button
          v-if="mainAction"
          :disabled="busy || stale"
          @click="
            emit(
              'action',
              mainAction,
              job,
              isResubmitAction(mainAction) ? 'configure' : undefined,
              $event.currentTarget,
            )
          "
        >
          <template v-if="isResubmitAction(mainAction)" #icon>
            <client-icon name="refresh" class="size-4" />
          </template>
          {{
            label(
              `actions.${isResubmitAction(mainAction) ? 'reprint' : mainAction}`,
            )
          }}
        </t-button>
      </div>
    </template>
  </t-drawer>
</template>

<style>
.job-details-drawer .t-drawer__header {
  min-height: 0;
  padding: 16px 20px 14px;
  border-bottom: 0;
}
.job-details-drawer .t-drawer__body {
  display: flex;
  min-height: 0;
  flex-direction: column;
  padding: 0;
  overflow: hidden;
}
.job-details-drawer .t-drawer__footer {
  display: block;
  padding: 12px 20px;
}
.job-details-drawer .t-drawer__footer .t-button {
  margin: 0;
}
</style>
