<script setup lang="ts">
import type { UploadInstanceFunctions } from 'tdesign-vue-next'

import { v7 as uuidv7 } from 'uuid'
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'

import type {
  DesktopDialogResult,
  QuickPrintDialogResult,
} from '@/shared/contracts'

import { trans } from '@/renderer/locales/runtime'
import ClientIcon from '@/renderer/ui/client-icon.vue'
import { useInteraction } from '@/renderer/workspace/interaction'

import type { useDesktopWorkspace } from '../../composables/use-desktop-workspace'
import type { QuickPrintTemplate } from '../../quick-print'

import { isListedPrinter } from '../../job-console'
import {
  quickPrintMaxMiB,
  QuickPrintTemplateError,
  readQuickPrintTemplate,
} from '../../quick-print'
import OverviewCard from './overview-card.vue'

/** 选择本地模板后打开分步引导弹层，完成数据输入、打印参数与确认提交。 */
const props = defineProps<{
  workspace: ReturnType<typeof useDesktopWorkspace>
}>()
const {
  dispatchMenuAction,
  lastQuickPrint,
  printers,
  printersStatus,
  quickPrintDraft,
  refreshPrinters,
  requestedJobId,
  run,
  submitQuickPrint,
} = props.workspace
const picker = ref<{ $el: HTMLButtonElement }>()
const fileInput = ref<UploadInstanceFunctions>()
const uploadKey = ref(0)
const {
  copies,
  file,
  inputSource,
  opening,
  printerName,
  printOptions,
  submittedId,
} = quickPrintDraft
const resume = ref<{ $el: HTMLButtonElement }>()
const reading = ref(false)
const busy = computed(() => reading.value || opening.value)
const error = ref('')
const { dialog } = useInteraction()
let disposed = false

onBeforeUnmount(() => {
  disposed = true
})
watch(
  [printers, printersStatus],
  () => {
    if (
      printersStatus.value !== 'ready' ||
      isListedPrinter(printerName.value, printers.value, true)
    ) {
      return
    }
    const last = lastQuickPrint.value?.printerName
    printerName.value =
      last && printers.value.some(({ name }) => name === last)
        ? last
        : (printers.value.find((printer) => printer.isDefault)?.name ?? '')
  },
  { immediate: true },
)

/** 将焦点还给当前仍可用的模板入口。 */
async function focusTemplateAction(): Promise<void> {
  await nextTick()
  if (!disposed) {
    const action = file.value ? resume.value : picker.value
    action?.$el.focus()
  }
}

/** 读取文件前保留旧草稿；成功后打开引导弹层，失败时原文件仍可继续。 */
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
    uploadKey.value++
  }

  if (disposed) {
    return
  }
  if (!template) {
    await focusTemplateAction()
    return
  }
  file.value = template
  submittedId.value = ''
  await openDialog()
}

/** 保留文件选择器的 accept 提示；拖放混入其他文件时拒绝整批。 */
function handleDrop({ e }: { e: DragEvent }): void {
  const files = Array.from(e.dataTransfer?.files ?? [])
  if (files.length !== 1 || !/\.json$/iu.test(files[0]?.name ?? '')) {
    void selectFiles(files)
  }
}

/** 从键盘或鼠标打开系统文件选择器；取消时不更改草稿。 */
function chooseFile(): void {
  if (!busy.value) {
    fileInput.value?.triggerUpload()
  }
}

/** 判断弹层结果是否为快速打印草稿。 */
function isDraft(
  result: DesktopDialogResult,
): result is QuickPrintDialogResult {
  return result !== null && typeof result === 'object' && 'submitted' in result
}

/** 打开分步引导弹层；确认后清空草稿，取消时保留输入供继续。 */
async function openDialog(): Promise<void> {
  const template = file.value
  if (!template || busy.value) {
    return
  }
  opening.value = true
  try {
    const result = await dialog.open({
      id: uuidv7(),
      kind: 'quick-print',
      request: {
        copies: copies.value,
        inputSource: inputSource.value,
        options: printOptions.value,
        printerName: printerName.value,
        printers: printers.value,
        printersStatus: printersStatus.value,
        refreshPrinters: async () => {
          await run(() => refreshPrinters(true))
          return {
            printers: printers.value,
            printersStatus: printersStatus.value,
          }
        },
        submit: async (request) => {
          const job = await submitQuickPrint(request)
          submittedId.value = job.id
          return job
        },
        template: { document: template.document, name: template.name },
      },
    })
    const draft = isDraft(result) ? result : undefined
    if (!draft) {
      return
    }
    inputSource.value = draft.inputSource
    printOptions.value = draft.options
    printerName.value = draft.printerName
    copies.value = draft.copies
    if (draft.submitted) {
      file.value = undefined
      printOptions.value = undefined
      error.value = ''
    }
  } catch (cause) {
    console.error('Quick print dialog failed', cause)
    error.value = trans('client.quickPrint.openError')
  } finally {
    opening.value = false
    await focusTemplateAction()
  }
}

/** 清除模板和输入草稿，不影响已经入队的任务。 */
function clearDraft(): void {
  file.value = undefined
  inputSource.value = ''
  printOptions.value = undefined
  error.value = ''
  void focusTemplateAction()
}

/** 移除模板文件，保留输入数据草稿。 */
function removeTemplate(): void {
  file.value = undefined
  error.value = ''
  void focusTemplateAction()
}

/** 在任务列表中打开最近从快速打印提交的任务。 */
function showSubmitted(): void {
  void run(async () => {
    await dispatchMenuAction('jobs')
    requestedJobId.value = submittedId.value
  })
}

defineExpose({ chooseFile })
</script>

<template>
  <overview-card
    :title="trans('client.quickPrint.title')"
    title-id="client-quick-print-title"
  >
    <template #actions>
      <t-button
        variant="text"
        :disabled="busy || (!file && !inputSource && !printOptions)"
        @click="clearDraft"
      >
        {{ trans('client.quickPrint.clear') }}
      </t-button>
    </template>
    <div class="grid gap-2">
      <t-alert v-if="error" role="alert" theme="error" :message="error" />
      <t-alert
        v-if="submittedId"
        role="status"
        theme="success"
        :message="trans('client.quickPrint.submitted')"
      >
        <template #operation>
          <t-button theme="primary" variant="text" @click="showSubmitted">
            {{ trans('client.jobs.details') }}
          </t-button>
        </template>
      </t-alert>
      <t-upload
        v-show="!file"
        :key="uploadKey"
        ref="fileInput"
        accept=".json,application/json"
        class="client-quick-upload"
        theme="custom"
        draggable
        :files="[]"
        :disabled="busy"
        :auto-upload="false"
        @drop="handleDrop"
        @select-change="selectFiles"
      >
        <template #drag-content="{ dragActive }">
          <div
            class="grid justify-items-center gap-1 text-center"
            :class="
              dragActive ? 'client-quick-upload-active text-accent' : 'text-ink'
            "
          >
            <t-button
              ref="picker"
              :loading="reading"
              theme="primary"
              variant="text"
              @click.stop="chooseFile"
            >
              <template #icon>
                <client-icon class="size-4" name="print" />
              </template>
              {{ trans('client.quickPrint.browse') }}
            </t-button>
            <small>
              {{
                trans('client.quickPrint.drop', {
                  size: String(quickPrintMaxMiB),
                })
              }}
            </small>
          </div>
        </template>
      </t-upload>
      <div v-if="file" class="flex min-w-0 items-center gap-2">
        <t-button
          ref="resume"
          variant="text"
          class="min-w-0 flex-1 justify-start overflow-hidden [&_.t-button__text]:min-w-0"
          :disabled="busy"
          :title="file.name"
          :aria-label="`${file.name} · ${trans('client.quickPrint.resume')}`"
          @click="openDialog"
        >
          <template #icon>
            <client-icon class="size-4 shrink-0" name="print" />
          </template>
          <span class="block truncate">{{ file.name }}</span>
          <template #suffix>
            <client-icon class="size-4 text-ink-dim" name="chevron" />
          </template>
        </t-button>
        <t-button
          :disabled="busy"
          size="small"
          variant="text"
          @click="chooseFile"
        >
          {{ trans('client.quickPrint.replace') }}
        </t-button>
        <t-button
          :disabled="busy"
          shape="square"
          size="small"
          variant="text"
          :aria-label="trans('client.quickPrint.removeTemplate')"
          :title="trans('client.quickPrint.removeTemplate')"
          @click="removeTemplate"
        >
          <template #icon>
            <client-icon class="size-3.5" name="close" />
          </template>
        </t-button>
      </div>
    </div>
  </overview-card>
</template>
