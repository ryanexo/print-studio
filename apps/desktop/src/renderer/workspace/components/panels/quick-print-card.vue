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

/** 选择本地模板后打开快速打印弹层，完成数据输入、打印参数与提交。 */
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

/** 打开快速打印弹层；确认后清空草稿，取消时保留输入供继续。 */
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
          <t-button
            size="small"
            theme="primary"
            variant="text"
            @click="showSubmitted"
          >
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
                <client-icon class="size-4" name="document" />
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
      <div v-if="file" class="qp-file">
        <span aria-hidden="true" class="qp-file__badge">
          <client-icon class="size-5" name="document" />
        </span>
        <div class="min-w-0 flex-1">
          <p class="qp-file__name" :title="file.name">{{ file.name }}</p>
          <p class="qp-file__meta">
            {{
              trans('client.quickPrint.templatePages', {
                pages: String(file.document.pages.length),
              })
            }}
          </p>
        </div>
        <div class="qp-file__actions">
          <t-button
            ref="resume"
            :aria-label="`${file.name} · ${trans('client.quickPrint.resume')}`"
            :loading="opening"
            size="small"
            theme="primary"
            @click="openDialog"
          >
            {{ trans('client.quickPrint.resume') }}
          </t-button>
          <t-button
            :disabled="busy"
            size="small"
            variant="outline"
            :title="trans('client.quickPrint.replace')"
            @click="chooseFile"
          >
            {{ trans('client.quickPrint.replaceShort') }}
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
    </div>
  </overview-card>
</template>

<style scoped>
/* 已选模板文件卡：图标块、名称与元信息、显式的继续入口。 */
.qp-file {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--td-comp-margin-m);
  min-inline-size: 0;
  padding: var(--td-comp-paddingTB-m) var(--td-comp-paddingLR-m);
  background: var(--td-bg-color-secondarycontainer);
  border: 1px solid var(--td-border-level-1-color);
  border-radius: var(--td-radius-medium);
  transition: border-color 0.15s ease;
}

.qp-file:hover {
  border-color: var(--td-border-level-2-color);
}

.qp-file__badge {
  display: grid;
  inline-size: 2.25rem;
  flex: none;
  place-items: center;
  block-size: 2.25rem;
  color: var(--td-brand-color);
  background: var(--td-brand-color-light);
  border-radius: var(--td-radius-default);
}

.qp-file__name {
  margin: 0;
  overflow: hidden;
  color: var(--td-text-color-primary);
  font-size: var(--td-font-size-body-large);
  font-weight: 500;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.qp-file__meta {
  margin-block-start: 2px;
  color: var(--td-text-color-secondary);
  font-size: var(--td-font-size-body-small);
}

.qp-file__actions {
  display: flex;
  flex: none;
  align-items: center;
  gap: var(--td-comp-margin-s);
}

@media (prefers-reduced-motion: reduce) {
  .qp-file {
    transition: none;
  }
}
</style>
