<script setup lang="ts">
import { reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import type { useDesktopWorkspace } from '../../composables/use-desktop-workspace'

import { ClientCard, ClientHeading } from '../../components'
import { trans } from '../../locales/runtime'
import ConnectionSettings from './connection-settings.vue'
import DataSettings from './data-settings.vue'
import GeneralSettings from './general-settings.vue'
import PrintSettings from './print-settings.vue'

/** 按职责组织现有连接、打印和外观设置。 */
defineOptions({ name: 'ConfigurationPanel' })
const props = defineProps<{
  version: string
  workspace: InstanceType<typeof ConnectionSettings>['$props']['workspace'] &
    InstanceType<typeof DataSettings>['$props']['workspace'] &
    InstanceType<typeof GeneralSettings>['$props']['workspace'] &
    InstanceType<typeof PrintSettings>['$props']['workspace'] &
    Pick<ReturnType<typeof useDesktopWorkspace>, 'run'>
}>()
const emit = defineEmits<{ update: [] }>()
const route = useRoute()
const router = useRouter()
type SettingsTab = 'about' | 'connection' | 'general'
const active = ref<SettingsTab>('general')
const visited = reactive(new Set<SettingsTab>())
watch(
  () => [route.name, route.query.tab],
  ([name, tab]) => {
    if (name !== 'configuration') {
      return
    }
    active.value = tab === 'connection' || tab === 'about' ? tab : 'general'
    visited.add(active.value)
  },
  { immediate: true },
)

/** 切换设置分组，支持从命令面板进入指定分组。 */
function changeTab(value: number | string): void {
  void props.workspace.run(() =>
    router.replace({ name: 'configuration', query: { tab: String(value) } }),
  )
}
</script>

<template>
  <t-tabs
    class="sticky top-0 z-10 min-w-0 bg-panel"
    data-sticky-tabs
    :value="active"
    @change="changeTab"
  >
    <t-tab-panel
      value="general"
      :label="trans('client.configuration.general')"
    />
    <t-tab-panel
      value="connection"
      :label="trans('client.configuration.connectionTitle')"
    />
    <t-tab-panel value="about" :label="trans('client.configuration.about')" />
  </t-tabs>
  <div
    v-if="visited.has('connection')"
    v-show="active === 'connection'"
    class="grid min-w-0 gap-7"
  >
    <connection-settings :workspace="workspace" />
  </div>
  <div
    v-if="visited.has('general')"
    v-show="active === 'general'"
    class="grid min-w-0 gap-7"
  >
    <general-settings :workspace="workspace" />
    <print-settings :workspace="workspace" />
    <data-settings :workspace="workspace" />
  </div>
  <client-card v-if="active === 'about'" class="py-3">
    <client-heading :title="`Print Studio ${version}`">
      <t-button theme="primary" variant="outline" @click="emit('update')">
        {{ trans('client.menu.update') }}
      </t-button>
    </client-heading>
  </client-card>
</template>
