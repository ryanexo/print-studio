<script setup lang="ts">
import { Input as TInput } from 'tdesign-vue-next'
import { computed, onMounted, reactive, ref, watch } from 'vue'

import type { GeneralPreferenceChange } from '@/shared/preferences'

import { trans } from '@/renderer/locales/runtime'
import {
  ClientButton,
  SettingsItem,
  SettingsLoadState,
  SettingsSection,
} from '@/renderer/ui'
import {
  activateSwitch,
  switchAttributes,
  vInputAttributes,
} from '@/renderer/ui/control-accessibility'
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
const directoryError = computed(() =>
  directory.value === failedDirectory.value
    ? trans('client.configuration.logDirectorySaveFailed')
    : undefined,
)

/** 应用当前目录草稿，不触发页面内可能存在的表单提交。 */
function handleDirectoryEnter(
  _value: number | string,
  { e }: { e: KeyboardEvent },
): void {
  e.preventDefault()
  if (!pathDisabled.value) {
    void applyDirectory(directory.value)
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
    </settings-item>
  </settings-section>
  <settings-section
    v-if="settings"
    :title="trans('client.configuration.logging')"
  >
    <settings-item
      v-slot="{ labelId, descriptionIds }"
      :label="trans('client.configuration.loggingEnabled')"
    >
      <t-switch
        class="shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-border"
        v-bind="
          switchAttributes(
            settings.logging.enabled,
            saving.has('loggingEnabled') || choosing,
            labelId,
            descriptionIds,
          )
        "
        :value="settings.logging.enabled"
        :disabled="saving.has('loggingEnabled') || choosing"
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
      :error="directoryError"
      :description="
        trans(
          settings.logging.enabled
            ? 'client.configuration.logDirectoryHint'
            : 'client.configuration.logDirectoryDisabled',
        )
      "
    >
      <div class="flex w-92 max-w-full min-w-0 flex-wrap items-center gap-2">
        <t-input
          v-input-attributes="{
            'aria-labelledby': labelId,
            'aria-describedby': descriptionIds,
            'aria-invalid': String(!!directoryError),
          }"
          :model-value="directory"
          class="min-w-[min(100%,10rem)] flex-1"
          :disabled="pathDisabled"
          :status="directoryError ? 'error' : 'default'"
          autocomplete="off"
          :spell-check="false"
          @update:model-value="directory = String($event)"
          @blur="!pathDisabled && applyDirectory(directory)"
          @enter="handleDirectoryEnter"
        />
        <client-button
          :disabled="pathDisabled"
          :label="trans('client.configuration.chooseDirectory')"
          @click="chooseDirectory"
        />
      </div>
    </settings-item>
    <settings-item :label="trans('client.configuration.logFiles')">
      <client-button
        :disabled="pathDisabled || opening || !settings.logging.directory"
        :label="trans('client.configuration.openLogDirectory')"
        @click="openDirectory"
      />
    </settings-item>
  </settings-section>
</template>
