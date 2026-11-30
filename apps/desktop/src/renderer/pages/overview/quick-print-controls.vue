<script setup lang="ts">
import { v7 as uuidv7 } from 'uuid'
import { computed, nextTick, onBeforeUnmount, ref } from 'vue'

import type { useDesktopWorkspace } from '@/renderer/composables/use-desktop-workspace'
import type { QuickPrintTemplate } from '@/renderer/services/quick-print'

import { trans } from '@/renderer/locales/runtime'
import { useInteraction } from '@/renderer/services/interaction'
import { jobState } from '@/renderer/services/job-console'
import {
  QuickPrintTemplateError,
  readQuickPrintTemplate,
} from '@/renderer/services/quick-print'

import OverviewLink from './overview-link.vue'

/** 打开快速打印表单，或使用拖入的模板预填表单。 */
const props = defineProps<{
  workspace: Pick<
    ReturnType<typeof useDesktopWorkspace>,
    | 'dispatchMenuAction'
    | 'jobs'
    | 'pathForFile'
    | 'printTemplate'
    | 'quickPrintOpening'
    | 'quickPrintSubmittedId'
    | 'requestedJobId'
    | 'run'
  >
}>()
const emit = defineEmits<{ restoreFocus: [] }>()
const {
  dispatchMenuAction,
  jobs,
  pathForFile,
  printTemplate,
  quickPrintOpening: opening,
  quickPrintSubmittedId: submittedId,
  requestedJobId,
  run,
} = props.workspace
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
  const file = files[0]
  const path = file ? pathForFile(file) : ''
  await openDialog({ ...template, path: path || template.name })
}

/** 从最近任务标题栏打开快速打印表单。 */
function open(): void {
  if (!busy.value) {
    void openDialog()
  }
}

/** 打开本次数据准备表单，不复用上一次的输入。 */
async function openDialog(
  template?: QuickPrintTemplate & { path?: string },
): Promise<void> {
  opening.value = true
  submittedId.value = ''
  try {
    await dialog.open({
      id: uuidv7(),
      kind: 'quick-print',
      request: {
        pathForFile,
        print: printTemplate,
        template,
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
