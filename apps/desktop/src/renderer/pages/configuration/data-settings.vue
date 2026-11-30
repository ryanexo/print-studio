<script setup lang="ts">
import { ref } from 'vue'

import type { useDesktopWorkspace } from '@/renderer/composables/use-desktop-workspace'

import { SettingsItem, SettingsSection } from '@/renderer/components'
import { trans } from '@/renderer/locales/runtime'
import { useInteraction } from '@/renderer/services/interaction'
import { isJobHistoryRange } from '@/shared/preferences'

import RetentionSetting from './retention-setting.vue'

/** 配置任务保留并提供手动清理及数据重置入口。 */
const props = defineProps<{
  workspace: Pick<
    ReturnType<typeof useDesktopWorkspace>,
    'clearJobHistory' | 'generalSettings' | 'resetData' | 'saveGeneralSettings'
  >
}>()
const { clearJobHistory, generalSettings, resetData, saveGeneralSettings } =
  props.workspace
const { dialog, message } = useInteraction()
const saving = ref(false)
const clearing = ref(false)
const resetting = ref(false)

/** 更新任务历史保留天数，只有主进程保存成功后才更新界面。 */
async function saveRetention(value: number): Promise<void> {
  if (saving.value) {
    return
  }
  saving.value = true
  try {
    await saveGeneralSettings({ kind: 'jobRetentionDays', value })
  } catch {
    await message.error(trans('client.configuration.saveGeneralFailed'))
  } finally {
    saving.value = false
  }
}

/** 确认时间范围后清理，展示实际移除的任务数。 */
async function confirmClear(): Promise<void> {
  if (clearing.value) {
    return
  }
  clearing.value = true
  try {
    const result = await dialog.open({
      id: crypto.randomUUID(),
      kind: 'clear-job-history',
    })
    if (typeof result === 'string' && isJobHistoryRange(result)) {
      const count = await clearJobHistory(result)
      await message.success(
        trans('client.configuration.clearHistoryDone', {
          count: String(count),
        }),
      )
    }
  } catch {
    await message.error(trans('client.configuration.clearHistoryFailed'))
  } finally {
    clearing.value = false
  }
}

/** 取得逐字确认后通知主进程执行重置。 */
async function confirmReset(): Promise<void> {
  if (resetting.value) {
    return
  }
  resetting.value = true
  try {
    const result = await dialog.open({
      id: crypto.randomUUID(),
      kind: 'reset-data',
    })
    if (result && typeof result === 'object' && 'confirmation' in result) {
      if ((await resetData(result)) === 'busy') {
        await message.error(trans('client.configuration.resetBusy'))
      } else {
        return
      }
    }
  } catch {
    await message.error(trans('client.configuration.resetFailed'))
  }
  resetting.value = false
}
</script>

<template>
  <settings-section :title="trans('client.configuration.jobs')">
    <settings-item
      v-if="generalSettings"
      v-slot="{ labelId, descriptionIds }"
      :label="trans('client.configuration.jobRetention')"
      :description="trans('client.configuration.jobRetentionHint')"
    >
      <retention-setting
        :days="generalSettings.jobRetentionDays"
        :description-ids="descriptionIds"
        :disabled="saving || clearing || resetting"
        :label-id="labelId"
        @save="saveRetention"
      />
    </settings-item>
    <settings-item :label="trans('client.configuration.jobHistory')">
      <t-button
        :disabled="saving || clearing || resetting"
        theme="default"
        variant="outline"
        @click="confirmClear"
      >
        {{ trans('client.configuration.clearJobHistory') }}
      </t-button>
    </settings-item>
  </settings-section>
  <settings-section :title="trans('client.configuration.reset')">
    <settings-item
      v-slot="{ descriptionIds }"
      :label="trans('client.configuration.resetData')"
      :description="trans('client.configuration.resetDataHint')"
    >
      <t-button
        :aria-describedby="descriptionIds"
        :disabled="clearing || resetting"
        theme="danger"
        @click="confirmReset"
      >
        {{ trans('client.configuration.resetData') }}
      </t-button>
    </settings-item>
  </settings-section>
</template>
