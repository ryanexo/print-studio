<script setup lang="ts">
import type { UploadInstanceFunctions } from 'tdesign-vue-next'

import { computed, ref, shallowRef } from 'vue'

import type {
  DesktopDialogRequest,
  QuickPrintTemplateRef,
} from '../../shared/contracts'

import { vInputAttributes } from '../components/control-accessibility'
import { trans } from '../locales/runtime'
import {
  parseQuickPrintInput,
  quickPrintRequest,
  QuickPrintRequestTooLargeError,
  QuickPrintTemplateError,
  readQuickPrintTemplate,
} from '../services/quick-print'
import ClientDialog from './client-dialog.vue'

/** 准备本地模板和数据，再打开通用打印窗口。 */
const props = defineProps<{
  request: Extract<DesktopDialogRequest, { kind: 'quick-print' }>['request']
}>()
const emit = defineEmits<{ complete: [result: null | true] }>()
const upload = ref<null | (UploadInstanceFunctions & { $el: HTMLElement })>(
  null,
)
const template = shallowRef<QuickPrintTemplateRef | undefined>(
  props.request.template,
)
const inputSource = ref('{}')
const touched = ref(false)
const loading = ref(false)
const error = ref('')
const input = computed(() => {
  try {
    return parseQuickPrintInput(inputSource.value)
  } catch {
    return undefined
  }
})
const inputError = computed(() =>
  touched.value && !input.value ? trans('client.quickPrint.invalidInput') : '',
)

/** 选择并校验模板文件；取消选择保留原值。 */
function browseTemplate(): void {
  const input = upload.value?.$el.querySelector('input[type="file"]')
  if (input instanceof HTMLInputElement) {
    input.value = ''
  }
  upload.value?.triggerUpload()
}

async function selectFile(files: File[]): Promise<void> {
  const file = files[0]
  if (!file) {
    return
  }
  loading.value = true
  error.value = ''
  try {
    const selected = await readQuickPrintTemplate([file])
    template.value = {
      ...selected,
      path: props.request.pathForFile(file) || file.name,
    }
  } catch (cause) {
    if (cause instanceof QuickPrintTemplateError) {
      error.value = cause.message
    } else {
      console.error('Quick print template read failed', cause)
      error.value = trans('client.quickPrint.readError')
    }
  } finally {
    loading.value = false
  }
}

/** 将有效数据整理为可编辑的 JSON。 */
function formatInput(): void {
  touched.value = true
  if (input.value) {
    inputSource.value = JSON.stringify(input.value, null, 2)
  }
}

/** 校验数据后打开通用打印子窗口。 */
async function confirm(): Promise<void> {
  touched.value = true
  if (!template.value || !input.value || loading.value) {
    return
  }
  error.value = ''
  try {
    quickPrintRequest(template.value.document, input.value, 'draft', 1, 'draft')
    loading.value = true
    const job = await props.request.print(template.value.document, input.value)
    if (job) {
      emit('complete', true)
    }
  } catch (cause) {
    if (cause instanceof QuickPrintRequestTooLargeError) {
      error.value = cause.message
    } else {
      console.error('Failed to open print window', cause)
      error.value = trans('client.quickPrint.openError')
    }
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <client-dialog
    :title="trans('client.quickPrint.title')"
    :cancel-label="trans('client.selection.cancel')"
    :confirm-label="trans('client.quickPrint.next')"
    :cancel-disabled="loading"
    :confirm-disabled="loading || !template || !input"
    :confirm-loading="loading"
    @cancel="emit('complete', null)"
    @confirm="confirm"
  >
    <div class="grid gap-4">
      <t-alert v-if="error" role="alert" theme="error" :message="error" />
      <div class="grid gap-2">
        <label for="client-quick-template" class="font-semibold">
          {{ trans('client.quickPrint.template') }}
        </label>
        <div class="flex min-w-0 gap-2">
          <t-input
            v-input-attributes="{ id: 'client-quick-template' }"
            :value="template?.path || template?.name || ''"
            readonly
            :placeholder="trans('client.quickPrint.selectTemplate')"
          />
          <t-button
            variant="outline"
            :disabled="loading"
            @click="browseTemplate"
          >
            {{ trans('client.quickPrint.browse') }}
          </t-button>
          <t-upload
            ref="upload"
            theme="custom"
            accept=".json,application/json"
            :auto-upload="false"
            class="hidden"
            @select-change="selectFile"
          />
        </div>
      </div>
      <div class="grid gap-2">
        <div class="flex items-center justify-between gap-2">
          <label for="client-quick-input" class="font-semibold">
            {{ trans('client.quickPrint.input') }}
          </label>
          <t-button
            variant="text"
            :disabled="!input || loading"
            @click="formatInput"
          >
            {{ trans('client.quickPrint.formatInput') }}
          </t-button>
        </div>
        <t-textarea
          v-model="inputSource"
          v-input-attributes="{
            id: 'client-quick-input',
            'aria-invalid': inputError ? 'true' : undefined,
            'aria-describedby': 'client-quick-input-hint',
            spellcheck: 'false',
          }"
          :autosize="{ minRows: 6, maxRows: 12 }"
          :status="inputError ? 'error' : 'default'"
          :disabled="loading"
          @blur="touched = true"
        />
        <p
          id="client-quick-input-hint"
          class="m-0 text-sm"
          :class="inputError ? 'text-danger' : 'text-ink-dim'"
          aria-live="polite"
        >
          {{
            inputError || trans('client.quickPrint.inputHint', { empty: '{}' })
          }}
        </p>
      </div>
    </div>
  </client-dialog>
</template>
