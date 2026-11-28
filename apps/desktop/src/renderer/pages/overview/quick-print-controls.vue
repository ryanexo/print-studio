<script setup lang="ts">
import { v7 as uuidv7 } from 'uuid'
import { computed, nextTick, onBeforeUnmount, ref } from 'vue'

import { trans } from '@/renderer/locales/runtime'
import { useInteraction } from '@/renderer/services/interaction'

import type { useDesktopWorkspace } from '../../composables/use-desktop-workspace'
import type { QuickPrintTemplate } from '../../services/quick-print'

import { jobState } from '../../services/job-console'
import {
  QuickPrintTemplateError,
  readQuickPrintTemplate,
} from '../../services/quick-print'
import OverviewLink from './overview-link.vue'

/** 选择本地模板后打开快速打印弹层，完成数据输入、打印参数与提交。 */
const props = defineProps<{
  workspace: Pick<
    ReturnType<typeof useDesktopWorkspace>,
    | 'discardPrintPreview'
    | 'dispatchMenuAction'
    | 'jobs'
    | 'preparePrint'
    | 'printers'
    | 'printersStatus'
    | 'quickPrintOpening'
    | 'quickPrintSubmittedId'
    | 'refreshPrinters'
    | 'requestedJobId'
    | 'run'
    | 'submitQuickPrint'
  >
}>()
const emit = defineEmits<{ restoreFocus: [] }>()
const {
  discardPrintPreview,
  dispatchMenuAction,
  jobs,
  preparePrint,
  printers,
  printersStatus,
  quickPrintOpening: opening,
  quickPrintSubmittedId: submittedId,
  refreshPrinters,
  requestedJobId,
  run,
  submitQuickPrint,
} = props.workspace
const fileInput = ref<HTMLInputElement>()
const reading = ref(false)
const busy = computed(() => reading.value || opening.value)
const error = ref('')
const submittedJob = computed(() =>
  jobs.value.find(({ id }) => id === submittedId.value),
)
const submittedState = computed(
  () => submittedJob.value && jobState(submittedJob.value),
)
const submittedMessage = computed(() => {
  const state = submittedState.value
  return state && state !== 'queued'
    ? trans(`client.jobs.status.${state}`)
    : trans('client.quickPrint.submitted')
})
const submittedTheme = computed(() => {
  const state = submittedState.value
  if (state === 'failed') {
    return 'error'
  }
  if (state === 'unknown' || state === 'canceled') {
    return 'warning'
  }
  if (state === 'submitted') {
    return 'success'
  }
  return 'info'
})
const { dialog } = useInteraction()
let disposed = false

onBeforeUnmount(() => {
  disposed = true
})
/** 将焦点还给当前仍可用的模板入口。 */
async function focusTemplateAction(): Promise<void> {
  await nextTick()
  if (!disposed) {
    emit('restoreFocus')
  }
}

/** 读取并校验本次选择的文件，成功后打开快速打印。 */
async function selectFiles(files: File[]): Promise<void> {
  if (!files.length || busy.value) {
    return
  }
  reading.value = true
  error.value = ''
  let template: QuickPrintTemplate | undefined
  try {
    template = await readQuickPrintTemplate(files)
  } catch (cause) {
    if (cause instanceof QuickPrintTemplateError) {
      error.value = cause.message
    } else {
      console.error('Quick print template read failed', cause)
      error.value = trans('client.quickPrint.readError')
    }
  } finally {
    reading.value = false
  }

  if (disposed) {
    return
  }
  if (!template) {
    await focusTemplateAction()
    return
  }
  submittedId.value = ''
  await openDialog(template)
}

/** 读取所选文件，并允许再次选择同一文件。 */
function handleSelection(): void {
  const input = fileInput.value
  if (input) {
    const files = Array.from(input.files ?? [])
    input.value = ''
    void selectFiles(files)
  }
}

/** 从最近任务标题栏开始一次新的模板选择。 */
function open(): void {
  if (!busy.value) {
    fileInput.value?.click()
  }
}

/** 使用本次模板和默认打印设置打开弹层，不复用上一次的输入。 */
async function openDialog(template: QuickPrintTemplate): Promise<void> {
  opening.value = true
  try {
    await dialog.open({
      id: uuidv7(),
      kind: 'quick-print',
      request: {
        discardPreview: discardPrintPreview,
        prepare: preparePrint,
        printerName:
          printers.value.find(({ isDefault }) => isDefault)?.name ??
          printers.value[0]?.name ??
          '',
        printers: printers.value,
        printersStatus: printersStatus.value,
        refreshPrinters: async () => {
          await run(() => refreshPrinters(true))
          return {
            printers: printers.value,
            printersStatus: printersStatus.value,
          }
        },
        submit: submitQuickPrint,
        template: { document: template.document, name: template.name },
      },
    })
  } catch (cause) {
    console.error('Quick print dialog failed', cause)
    error.value = trans('client.quickPrint.openError')
  } finally {
    opening.value = false
    await focusTemplateAction()
  }
}

/** 在任务列表中打开最近从快速打印提交的任务。 */
function showSubmitted(): void {
  void run(async () => {
    await dispatchMenuAction('jobs')
    requestedJobId.value = submittedId.value
  })
}

defineExpose({ busy, open, selectFiles })
</script>

<template>
  <input
    ref="fileInput"
    accept=".json,application/json"
    type="file"
    :disabled="busy"
    hidden
    @change="handleSelection"
  />
  <div v-if="error || submittedId" class="grid gap-2 px-4 py-2">
    <t-alert v-if="error" role="alert" theme="error" :message="error" />
    <t-alert
      v-if="submittedId"
      role="status"
      :theme="submittedTheme"
      :message="submittedMessage"
    >
      <template #operation>
        <overview-link @click="showSubmitted">
          {{ trans('client.jobs.details') }}
        </overview-link>
      </template>
    </t-alert>
  </div>
</template>
