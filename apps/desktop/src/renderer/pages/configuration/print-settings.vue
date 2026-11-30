<script setup lang="ts">
import { Input as TInput } from 'tdesign-vue-next'
import { computed, onMounted, reactive, ref, useId, watch } from 'vue'

import type { useDesktopWorkspace } from '@/renderer/composables/use-desktop-workspace'
import type { SilentPrinterPolicy } from '@/shared/preferences'

import {
  SettingsItem,
  SettingsLoadState,
  SettingsSection,
} from '@/renderer/components'
import { vInputAttributes } from '@/renderer/components/control-accessibility'
import { trans } from '@/renderer/locales/runtime'
import { useInteraction } from '@/renderer/services/interaction'
import { isMilliseconds, isPrintWarningPolicy } from '@/shared/preferences'

/** 调整本次运行期间的打印执行偏好。 */
const props = defineProps<{
  workspace: Pick<
    ReturnType<typeof useDesktopWorkspace>,
    | 'loadPrinterSettings'
    | 'loadPrintSettings'
    | 'printers'
    | 'printerSettings'
    | 'printerSettingsPending'
    | 'printersStatus'
    | 'printSettings'
    | 'run'
    | 'savePrinterSettings'
    | 'savePrintSettings'
  >
}>()
const {
  loadPrinterSettings,
  loadPrintSettings,
  printers,
  printerSettings,
  printerSettingsPending,
  printersStatus,
  printSettings,
  run,
  savePrinterSettings,
  savePrintSettings,
} = props.workspace
const { message } = useInteraction()
const loading = ref(true)
const id = useId()
const choosingDevice = ref(false)
const silentMode = computed(() =>
  choosingDevice.value
    ? 'specified'
    : printerSettings.value?.silentPrinter.mode,
)
const specifiedPrinter = computed(() => {
  const policy = printerSettings.value?.silentPrinter
  return policy?.mode === 'specified' ? policy.printerName : undefined
})
const deviceOptions = computed(() => {
  const available = printers.value.map((printer) => {
    return { label: printer.displayName || printer.name, value: printer.name }
  })
  const name = specifiedPrinter.value
  if (name && !available.some((printer) => printer.value === name)) {
    return [
      {
        disabled: true,
        label: trans('client.printSettings.silentDeviceUnavailable', { name }),
        value: name,
      },
      ...available,
    ]
  }
  return available
})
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
    await Promise.all([run(loadPrintSettings), run(loadPrinterSettings)])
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

/** 保存完整策略，指定模式须等用户选定打印机。 */
async function applySilentPolicy(value: SilentPrinterPolicy): Promise<void> {
  try {
    await savePrinterSettings({ kind: 'silentPrinter', value })
    choosingDevice.value = false
  } catch {
    await message.error(trans('client.printSettings.saveFailed'))
  }
}

/** 选择静默打印模式。 */
function chooseSilentMode(value: unknown): void {
  if (value === 'specified') {
    choosingDevice.value = true
  } else if (value === 'default' || value === 'last') {
    choosingDevice.value = false
    if (value !== printerSettings.value?.silentPrinter.mode) {
      void applySilentPolicy({ mode: value })
    }
  }
}

/** 在列表中选择静默打印的固定设备。 */
function chooseSilentDevice(value: unknown): void {
  if (typeof value === 'string' && value !== specifiedPrinter.value) {
    void applySilentPolicy({ mode: 'specified', printerName: value })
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
      :ready="!!printSettings && !!printerSettings"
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
      <settings-item
        v-slot="{ labelId, descriptionIds }"
        :label="trans('client.printSettings.silentPrinter')"
        :description="trans('client.printSettings.silentPrinterHint')"
      >
        <div class="w-60 max-w-full">
          <t-select
            v-input-attributes="{
              'aria-labelledby': labelId,
              'aria-describedby': descriptionIds,
            }"
            :value="silentMode"
            :disabled="printerSettingsPending"
            :options="[
              {
                label: trans('client.printSettings.silentDefault'),
                value: 'default',
              },
              {
                label: trans('client.printSettings.silentLast'),
                value: 'last',
              },
              {
                label: trans('client.printSettings.silentSpecified'),
                value: 'specified',
              },
            ]"
            @change="chooseSilentMode"
          />
        </div>
      </settings-item>
      <settings-item
        v-if="silentMode === 'specified'"
        :control-id="`${id}-silent-device`"
        :label="trans('client.printSettings.silentDevice')"
      >
        <div class="w-60 max-w-full">
          <t-select
            v-input-attributes="{ id: `${id}-silent-device` }"
            :value="specifiedPrinter"
            :disabled="
              printerSettingsPending ||
              printersStatus !== 'ready' ||
              !printers.length
            "
            :options="deviceOptions"
            :placeholder="
              trans(
                printersStatus === 'ready' && !printers.length
                  ? 'client.selection.empty'
                  : 'client.printers.select',
              )
            "
            @change="chooseSilentDevice"
          />
        </div>
      </settings-item>
    </settings-load-state>
  </settings-section>
</template>
