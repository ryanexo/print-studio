<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'

import type { GeneralPreferenceChange } from '@/shared/preferences'

import { trans } from '@/renderer/locales/runtime'
import {
  ClientButton,
  SettingsField,
  SettingsLoadState,
  SettingsRow,
  SettingsSection,
  SettingsSwitch,
} from '@/renderer/ui'
import { isDesktopThemeMode } from '@/shared/preferences'

import type { useDesktopWorkspace } from '../../composables/use-desktop-workspace'

/** 编辑桌面行为、主题及诊断日志。 */
const props = defineProps<{
  workspace: ReturnType<typeof useDesktopWorkspace>
}>()
const {
  generalSettings: settings,
  loadGeneralSettings,
  openLogDirectory,
  run,
  saveGeneralSettings,
  selectLogDirectory,
  setTheme,
  themeMode,
} = props.workspace
const themes = {
  dark: 'themeDark',
  light: 'themeLight',
  system: 'themeSystem',
} as const
const directory = ref('')
const failedDirectory = ref<string>()
let pendingDirectory: string | undefined
let directoryVersion = 0
const loading = ref(true)
const saving = reactive(new Set<GeneralPreferenceChange['kind']>())
const choosing = ref(false)
const opening = ref(false)
const changingTheme = ref(false)
const pathDisabled = computed(
  () => !settings.value?.logging.enabled || choosing.value,
)

watch(
  () => settings.value?.logging.directory,
  (value, previous) => {
    if (previous === undefined || directory.value === previous) {
      directory.value = value ?? ''
    }
  },
  { immediate: true },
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
    await run(() => saveGeneralSettings(change))
  } finally {
    saving.delete(change.kind)
  }
}

/** 手输路径在失焦或回车时应用，选择器返回时直接应用。 */
async function applyDirectory(value: string): Promise<void> {
  if (!settings.value?.logging.enabled || pendingDirectory === value) {
    return
  }
  const unchanged = value.trim() === settings.value.logging.directory
  if (pendingDirectory !== undefined || !unchanged) {
    pendingDirectory = value
    const version = ++directoryVersion
    try {
      await saveGeneralSettings({ kind: 'logDirectory', value })
    } catch {
      if (directoryVersion === version) {
        failedDirectory.value = value
      }
      return
    } finally {
      if (directoryVersion === version) {
        pendingDirectory = undefined
      }
    }
    if (directoryVersion !== version) {
      return
    }
  }
  failedDirectory.value = undefined
  if (directory.value === value) {
    directory.value = settings.value.logging.directory
  }
}

/** 选择日志目录；取消不更改已生效的路径。 */
async function chooseDirectory(): Promise<void> {
  if (pathDisabled.value) {
    return
  }
  choosing.value = true
  try {
    await run(async () => {
      const path = await selectLogDirectory()
      if (path !== null) {
        directory.value = path
        await applyDirectory(path)
      }
    })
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

/** 将主题切换交给主进程，选中态跟随已提交的主题。 */
async function changeTheme(value: unknown): Promise<void> {
  if (!isDesktopThemeMode(value) || changingTheme.value) {
    return
  }
  changingTheme.value = true
  try {
    await run(() => setTheme(value))
  } finally {
    changingTheme.value = false
  }
}
</script>

<template>
  <settings-section :title="trans('client.configuration.desktopBehavior')">
    <settings-load-state :ready="!!settings" :loading="loading" @retry="reload">
      <settings-switch
        v-if="settings"
        :label="trans('client.configuration.tray')"
        :hint="trans('client.configuration.trayHint')"
        :value="settings.trayEnabled"
        :disabled="saving.has('trayEnabled')"
        @change="(value) => apply({ kind: 'trayEnabled', value })"
      />
      <settings-switch
        v-if="settings && settings.launchAtLogin !== null"
        :label="trans('client.configuration.launchAtLogin')"
        :value="settings.launchAtLogin"
        :disabled="saving.has('launchAtLogin')"
        @change="(value) => apply({ kind: 'launchAtLogin', value })"
      />
    </settings-load-state>
  </settings-section>
  <settings-section :title="trans('client.workspace.commandGroups.appearance')">
    <settings-row
      v-slot="{ labelId }"
      :label="trans('client.configuration.theme')"
    >
      <t-radio-group
        :aria-labelledby="labelId"
        :value="themeMode"
        :disabled="changingTheme || !themeMode"
        role="radiogroup"
        variant="primary-filled"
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
    </settings-row>
  </settings-section>
  <settings-section
    v-if="settings"
    :title="trans('client.configuration.logging')"
  >
    <settings-switch
      :label="trans('client.configuration.loggingEnabled')"
      :value="settings.logging.enabled"
      :disabled="saving.has('loggingEnabled') || choosing"
      @change="(value) => apply({ kind: 'loggingEnabled', value })"
    />
    <settings-field
      v-model="directory"
      class="[--settings-control-width:23rem]"
      :disabled="pathDisabled"
      :label="trans('client.configuration.logDirectory')"
      :error="
        directory === failedDirectory
          ? trans('client.configuration.logDirectorySaveFailed')
          : undefined
      "
      :hint="
        trans(
          settings.logging.enabled
            ? 'client.configuration.logDirectoryHint'
            : 'client.configuration.logDirectoryDisabled',
        )
      "
      @blur="!pathDisabled && applyDirectory(directory)"
      @enter.prevent="!pathDisabled && applyDirectory(directory)"
    >
      <client-button
        :disabled="pathDisabled"
        :label="trans('client.configuration.chooseDirectory')"
        @click="chooseDirectory"
      />
    </settings-field>
    <settings-row :label="trans('client.configuration.logFiles')">
      <client-button
        :disabled="pathDisabled || opening || !settings.logging.directory"
        :label="trans('client.configuration.openLogDirectory')"
        @click="openDirectory"
      />
    </settings-row>
  </settings-section>
</template>
