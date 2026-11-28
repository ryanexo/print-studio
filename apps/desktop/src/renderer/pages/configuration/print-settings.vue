<script setup lang="ts">
import { Input as TInput } from 'tdesign-vue-next'
import { onMounted, reactive, ref, useId, watch } from 'vue'

import {
  SettingsItem,
  SettingsLoadState,
  SettingsSection,
} from '@/renderer/components'
import { vInputAttributes } from '@/renderer/components/control-accessibility'
import { trans } from '@/renderer/locales/runtime'
import { isMilliseconds, isPrintWarningPolicy } from '@/shared/preferences'

import type { useDesktopWorkspace } from '../../composables/use-desktop-workspace'

import { useInteraction } from '../../services/interaction'

/** 调整本次运行期间的打印执行偏好。 */
const props = defineProps<{
  workspace: Pick<
    ReturnType<typeof useDesktopWorkspace>,
    'loadPrintSettings' | 'printSettings' | 'run' | 'savePrintSettings'
  >
}>()
const { loadPrintSettings, printSettings, run, savePrintSettings } =
  props.workspace
const { message } = useInteraction()
const loading = ref(true)
const id = useId()
const timeouts = {
  renderTimeoutMs: 'renderTimeout',
  submitTimeoutMs: 'submitTimeout',
} as const
/** 可独立更新的打印超时字段。 */
type TimeoutField = keyof typeof timeouts
const draft = reactive<Record<TimeoutField, string>>({
  renderTimeoutMs: '',
  submitTimeoutMs: '',
})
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
    draft[field] = String(printSettings.value[field])
    await message.error(trans('client.printSettings.invalidTimeout'))
    return
  }
  if (value === printSettings.value[field]) {
    draft[field] = String(value)
    return
  }
  pending.add(field)
  try {
    await savePrintSettings({ [field]: value })
  } catch {
    draft[field] = String(printSettings.value[field])
    await message.error(trans('client.printSettings.saveFailed'))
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
    await savePrintSettings({ warningPolicy: value })
  } catch {
    await message.error(trans('client.printSettings.saveFailed'))
  } finally {
    pending.delete('warningPolicy')
  }
}

/** 回车提交当前超时草稿，不触发外层表单。 */
function applyTimeoutOnEnter(field: TimeoutField, event: KeyboardEvent): void {
  event.preventDefault()
  void applyTimeout(field)
}
</script>

<template>
  <settings-section :title="trans('client.printSettings.title')">
    <settings-load-state
      :ready="!!printSettings"
      :loading="loading"
      @retry="reload"
    >
      <settings-item
        v-for="(label, field) in timeouts"
        :key="field"
        v-slot="{ labelId, descriptionIds }"
        :label="trans(`client.printSettings.${label}`)"
        :description="trans(`client.printSettings.${label}Hint`)"
      >
        <t-input
          v-input-attributes="{
            'aria-labelledby': labelId,
            'aria-describedby': descriptionIds,
            inputmode: 'numeric',
          }"
          class="w-40 max-w-full"
          :model-value="draft[field]"
          :disabled="pending.has(field)"
          align="right"
          autocomplete="off"
          :spell-check="false"
          @update:model-value="draft[field] = String($event)"
          @blur="applyTimeout(field)"
          @enter="(_value, { e }) => applyTimeoutOnEnter(field, e)"
        >
          <template #suffix>
            {{ trans('client.printSettings.milliseconds') }}
          </template>
        </t-input>
      </settings-item>
      <settings-item
        v-if="printSettings"
        :control-id="`${id}-warning`"
        :label="trans('client.printSettings.warningPolicy')"
      >
        <div class="w-60 max-w-full">
          <t-select
            v-input-attributes="{ id: `${id}-warning` }"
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
      </settings-item>
    </settings-load-state>
  </settings-section>
</template>
