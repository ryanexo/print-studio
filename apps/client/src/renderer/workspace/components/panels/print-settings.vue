<script setup lang="ts">
import { onMounted, reactive, ref, useId, watch, watchPostEffect } from 'vue'

import { trans } from '@/renderer/locales/runtime'
import {
  SettingsField,
  SettingsLoadState,
  SettingsRow,
  SettingsSection,
} from '@/renderer/ui'
import { isMilliseconds, isPrintWarningPolicy } from '@/shared/preferences'

import type { useDesktopWorkspace } from '../../composables/use-desktop-workspace'

/** 调整本次运行期间的打印执行偏好。 */
const props = defineProps<{
  workspace: ReturnType<typeof useDesktopWorkspace>
}>()
const { loadPrintSettings, printSettings, run, savePrintSettings } =
  props.workspace
const loading = ref(true)
const id = useId()
const policyControl = ref<HTMLElement>()
watchPostEffect(() => {
  const input = policyControl.value?.querySelector('input')
  if (input) {
    input.id = `${id}-warning`
  }
})
const timeouts = {
  renderTimeoutMs: 'renderTimeout',
  submitTimeoutMs: 'submitTimeout',
} as const
type TimeoutField = keyof typeof timeouts
const draft = reactive<Record<TimeoutField, string>>({
  renderTimeoutMs: '',
  submitTimeoutMs: '',
})
const invalid = reactive<Partial<Record<TimeoutField, boolean>>>({})
const pending = reactive(new Set<'warningPolicy' | TimeoutField>())
watch(
  printSettings,
  (next, previous) => {
    if (!next) {
      return
    }
    for (const field of Object.keys(timeouts) as TimeoutField[]) {
      if (next[field] !== previous?.[field]) {
        draft[field] = String(next[field])
        invalid[field] = false
      }
    }
  },
  { immediate: true },
)

/** 读取已生效的打印参数。 */
async function reload(): Promise<void> {
  loading.value = true
  try {
    await run(loadPrintSettings)
  } finally {
    loading.value = false
  }
}
onMounted(() => void reload())

/** 完成文本编辑时立即应用合法的超时值。 */
async function applyTimeout(field: TimeoutField): Promise<void> {
  const value = Number(draft[field])
  if (!printSettings.value || pending.has(field)) {
    return
  }
  if (!isMilliseconds(value) || !/^\d+$/.test(draft[field].trim())) {
    invalid[field] = true
    return
  }
  invalid[field] = false
  if (value === printSettings.value[field]) {
    draft[field] = String(value)
    return
  }
  pending.add(field)
  try {
    await run(() => savePrintSettings({ [field]: value }))
  } finally {
    pending.delete(field)
  }
}

/** 下拉选择变更后立即应用警告策略。 */
async function applyPolicy(value: unknown): Promise<void> {
  if (!isPrintWarningPolicy(value) || pending.has('warningPolicy')) {
    return
  }
  pending.add('warningPolicy')
  try {
    await run(() => savePrintSettings({ warningPolicy: value }))
  } finally {
    pending.delete('warningPolicy')
  }
}
</script>

<template>
  <settings-section
    :description="trans('client.printSettings.description')"
    :title="trans('client.printSettings.title')"
  >
    <settings-load-state
      :ready="!!printSettings"
      :loading="loading"
      @retry="reload"
    >
      <settings-field
        v-for="(label, field) in timeouts"
        :key="field"
        v-model="draft[field]"
        class="[--settings-control-width:10rem]"
        :label="trans(`client.printSettings.${label}`)"
        :disabled="pending.has(field)"
        :error="
          invalid[field]
            ? trans('client.printSettings.invalidTimeout')
            : undefined
        "
        align="right"
        input-kind="digits"
        @blur="applyTimeout(field)"
        @enter.prevent="applyTimeout(field)"
      >
        <template #append>
          {{ trans('client.printSettings.milliseconds') }}
        </template>
      </settings-field>
      <settings-row
        v-if="printSettings"
        :control-id="`${id}-warning`"
        :label="trans('client.printSettings.warningPolicy')"
      >
        <div ref="policyControl" class="w-60 max-w-full">
          <t-select
            :value="printSettings.warningPolicy"
            :disabled="pending.has('warningPolicy')"
            :options="[
              {
                label: trans('client.printSettings.warningBlock'),
                value: 'block',
              },
              {
                label: trans('client.printSettings.warningAllow'),
                value: 'allow',
              },
            ]"
            @change="applyPolicy"
          />
        </div>
      </settings-row>
    </settings-load-state>
  </settings-section>
</template>
