<script setup lang="ts">
import { Input as TInput } from 'tdesign-vue-next'
import { computed, onMounted, reactive, ref } from 'vue'

import type { GeneralPreferenceChange } from '../../../shared/preferences'
import type { useDesktopWorkspace } from '../../composables/use-desktop-workspace'

import {
  isCloseBehavior,
  isDesktopThemeMode,
} from '../../../shared/preferences'
import {
  ButtonGroup,
  SettingsItem,
  SettingsLoadState,
  SettingsSection,
} from '../../components'
import {
  activateSwitch,
  switchAttributes,
  vInputAttributes,
} from '../../components/control-accessibility'
import { trans } from '../../locales/runtime'
import { useInteraction } from '../../services/interaction'
import RetentionSetting from './retention-setting.vue'

/** 编辑桌面行为、主题及诊断日志。 */
const props = defineProps<{
  workspace: Pick<
    ReturnType<typeof useDesktopWorkspace>,
    | 'clearLogs'
    | 'generalSettings'
    | 'loadGeneralSettings'
    | 'openLogDirectory'
    | 'run'
    | 'saveGeneralSettings'
    | 'selectLogDirectory'
    | 'setTheme'
    | 'themeMode'
  >
}>()
const {
  clearLogs,
  generalSettings: settings,
  loadGeneralSettings,
  openLogDirectory,
  run,
  saveGeneralSettings,
  selectLogDirectory,
  setTheme,
  themeMode,
} = props.workspace
const { dialog, message } = useInteraction()
const clearing = ref(false)
const themes = {
  dark: 'themeDark',
  light: 'themeLight',
  system: 'themeSystem',
} as const
const loading = ref(true)
const saving = reactive(new Set<GeneralPreferenceChange['kind']>())
const choosing = ref(false)
const opening = ref(false)
const changingTheme = ref(false)
const pathDisabled = computed(
  () => !settings.value?.logging.enabled || choosing.value || clearing.value,
)

/** 读取当前系统及应用设置。 */
async function reload(): Promise<void> {
  loading.value = true
  try {
    await run(loadGeneralSettings)
  } finally {
    loading.value = false
  }
}
onMounted(() => void reload())

/** 提交一个修改，开关跟随实际生效的状态。 */
async function apply(change: GeneralPreferenceChange): Promise<void> {
  if (saving.has(change.kind)) {
    return
  }
  saving.add(change.kind)
  try {
    await saveGeneralSettings(change)
  } catch {
    await message.error(trans('client.configuration.saveGeneralFailed'))
  } finally {
    saving.delete(change.kind)
  }
}

/** 选择并保存日志目录；取消或保存失败时保留已生效的路径。 */
async function chooseDirectory(): Promise<void> {
  if (pathDisabled.value) {
    return
  }
  choosing.value = true
  try {
    const path = await selectLogDirectory()
    if (path !== null && path !== settings.value?.logging.directory) {
      await saveGeneralSettings({ kind: 'logDirectory', value: path })
    }
  } catch {
    await message.error(trans('client.configuration.logDirectorySaveFailed'))
  } finally {
    choosing.value = false
  }
}

/** 在文件管理器中打开当前日志目录。 */
async function openDirectory(): Promise<void> {
  if (pathDisabled.value || opening.value) {
    return
  }
  opening.value = true
  try {
    await run(openLogDirectory)
  } finally {
    opening.value = false
  }
}

/** 确认后清理诊断日志；取消时不触发宿主操作。 */
async function confirmClearLogs(): Promise<void> {
  if (clearing.value || choosing.value || saving.has('loggingEnabled')) {
    return
  }
  clearing.value = true
  try {
    await run(async () => {
      const confirmed = await dialog.confirm({
        confirmLabel: trans('client.configuration.clearLogsConfirm'),
        confirmTheme: 'danger',
        message: trans('client.configuration.clearLogsConfirmMessage'),
        title: trans('client.configuration.clearLogsConfirmTitle'),
      })
      if (!confirmed) {
        return
      }
      try {
        await clearLogs()
      } catch {
        await message.error(trans('client.configuration.clearLogsFailed'))
        return
      }
      await message.success(trans('client.configuration.clearLogsSucceeded'))
    })
  } finally {
    clearing.value = false
  }
}

/** 将主题切换交给主进程，选中态跟随已提交的主题。 */
async function changeTheme(value: unknown): Promise<void> {
  if (!isDesktopThemeMode(value) || changingTheme.value) {
    return
  }
  changingTheme.value = true
  try {
    await setTheme(value)
  } catch {
    await message.error(trans('client.configuration.saveGeneralFailed'))
  } finally {
    changingTheme.value = false
  }
}
</script>

<template>
  <settings-section :title="trans('client.configuration.desktopBehavior')">
    <settings-load-state :ready="!!settings" :loading="loading" @retry="reload">
      <settings-item
        v-if="settings"
        v-slot="{ labelId, descriptionIds }"
        :label="trans('client.configuration.tray')"
        :description="trans('client.configuration.trayHint')"
      >
        <t-switch
          class="shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-border"
          v-bind="
            switchAttributes(
              settings.trayEnabled,
              saving.has('trayEnabled'),
              labelId,
              descriptionIds,
            )
          "
          :value="settings.trayEnabled"
          :disabled="saving.has('trayEnabled')"
          @update:value="
            typeof $event === 'boolean' &&
            apply({ kind: 'trayEnabled', value: $event })
          "
          @keydown.space.prevent="activateSwitch"
          @keydown.enter.prevent="activateSwitch"
        />
      </settings-item>
      <settings-item
        v-if="settings"
        v-slot="{ labelId, descriptionIds }"
        :label="trans('client.configuration.closeBehavior')"
        :description="trans('client.configuration.closeBehaviorHint')"
      >
        <t-radio-group
          :value="settings.closeBehavior"
          :disabled="saving.has('closeBehavior')"
          :aria-labelledby="labelId"
          :aria-describedby="descriptionIds"
          variant="default-filled"
          @change="
            isCloseBehavior($event) &&
            apply({ kind: 'closeBehavior', value: $event })
          "
        >
          <t-radio-button value="direct">
            {{ trans('client.configuration.closeDirect') }}
          </t-radio-button>
          <t-radio-button value="ask">
            {{ trans('client.configuration.closeAsk') }}
          </t-radio-button>
        </t-radio-group>
      </settings-item>
      <settings-item
        v-if="settings && settings.launchAtLogin !== null"
        v-slot="{ labelId, descriptionIds }"
        :label="trans('client.configuration.launchAtLogin')"
      >
        <t-switch
          class="shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-border"
          v-bind="
            switchAttributes(
              settings.launchAtLogin,
              saving.has('launchAtLogin'),
              labelId,
              descriptionIds,
            )
          "
          :value="settings.launchAtLogin"
          :disabled="saving.has('launchAtLogin')"
          @update:value="
            typeof $event === 'boolean' &&
            apply({ kind: 'launchAtLogin', value: $event })
          "
          @keydown.space.prevent="activateSwitch"
          @keydown.enter.prevent="activateSwitch"
        />
      </settings-item>
    </settings-load-state>
  </settings-section>
  <settings-section :title="trans('client.workspace.commandGroups.appearance')">
    <settings-item
      v-slot="{ labelId }"
      :label="trans('client.configuration.theme')"
    >
      <t-radio-group
        :aria-labelledby="labelId"
        :value="themeMode"
        :disabled="changingTheme || !themeMode"
        role="radiogroup"
        variant="default-filled"
        @change="changeTheme"
      >
        <t-radio-button
          v-for="(label, theme) in themes"
          :key="theme"
          :value="theme"
        >
          {{ trans(`client.configuration.${label}`) }}
        </t-radio-button>
      </t-radio-group>
    </settings-item>
  </settings-section>
  <settings-section
    v-if="settings"
    :title="trans('client.configuration.logging')"
  >
    <t-alert
      v-if="settings.loggingWriteFailed"
      class="mb-4"
      theme="warning"
      :message="trans('client.configuration.logWriteFailed')"
    />
    <settings-item
      v-slot="{ labelId, descriptionIds }"
      :label="trans('client.configuration.loggingEnabled')"
    >
      <t-switch
        class="shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-border"
        v-bind="
          switchAttributes(
            settings.logging.enabled,
            saving.has('loggingEnabled') || choosing || clearing,
            labelId,
            descriptionIds,
          )
        "
        :value="settings.logging.enabled"
        :disabled="saving.has('loggingEnabled') || choosing || clearing"
        @update:value="
          typeof $event === 'boolean' &&
          apply({ kind: 'loggingEnabled', value: $event })
        "
        @keydown.space.prevent="activateSwitch"
        @keydown.enter.prevent="activateSwitch"
      />
    </settings-item>
    <settings-item
      v-slot="{ labelId, descriptionIds }"
      :label="trans('client.configuration.logDirectory')"
      :description="
        settings.logging.enabled
          ? undefined
          : trans('client.configuration.logDirectoryDisabled')
      "
    >
      <div class="flex w-92 max-w-full min-w-0 flex-wrap items-center gap-2">
        <t-input
          v-input-attributes="{
            'aria-labelledby': labelId,
            'aria-describedby': descriptionIds,
          }"
          :model-value="settings.logging.directory"
          readonly
          class="min-w-[min(100%,10rem)] flex-1"
          :disabled="pathDisabled"
        />
        <t-button
          :disabled="pathDisabled"
          size="medium"
          theme="default"
          variant="outline"
          @click="chooseDirectory"
        >
          {{ trans('client.configuration.chooseDirectory') }}
        </t-button>
      </div>
    </settings-item>
    <settings-item
      v-slot="{ labelId, descriptionIds }"
      :label="trans('client.configuration.logRetention')"
      :description="trans('client.configuration.logRetentionHint')"
    >
      <retention-setting
        :days="settings.logging.retentionDays"
        :description-ids="descriptionIds"
        :disabled="
          !settings.logging.enabled ||
          saving.has('loggingEnabled') ||
          saving.has('logRetentionDays')
        "
        :label-id="labelId"
        @save="apply({ kind: 'logRetentionDays', value: $event })"
      />
    </settings-item>
    <settings-item :label="trans('client.configuration.logFiles')">
      <button-group
        :actions="[
          {
            disabled: pathDisabled || opening || !settings.logging.directory,
            id: 'logging-open-directory',
            onClick: openDirectory,
            text: trans('client.configuration.openLogDirectory'),
            theme: 'default',
            variant: 'outline',
          },
          {
            disabled: clearing || choosing || saving.has('loggingEnabled'),
            id: 'logging-clear',
            onClick: confirmClearLogs,
            text: trans('client.configuration.clearLogs'),
            theme: 'default',
            variant: 'outline',
          },
        ]"
        size="medium"
      />
    </settings-item>
  </settings-section>
</template>
