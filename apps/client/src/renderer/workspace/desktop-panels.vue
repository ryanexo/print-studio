<script setup lang="ts">
import type { useDesktopWorkspace } from './use-desktop-workspace'

import ConfigurationPanel from './panels/configuration-panel.vue'
import ConnectionPanel from './panels/connection-panel.vue'
import JobsPanel from './panels/jobs-panel.vue'
import LogsPanel from './panels/logs-panel.vue'
import OverviewPanel from './panels/overview-panel.vue'
import PrintersPanel from './panels/printers-panel.vue'

const props = defineProps<{
  workspace: ReturnType<typeof useDesktopWorkspace>
}>()
const { section } = props.workspace
</script>

<template>
  <OverviewPanel v-if="section === 'overview'" :workspace="workspace" />
  <ConnectionPanel
    v-else-if="section === 'connection'"
    :workspace="workspace"
  />
  <ConfigurationPanel
    v-else-if="section === 'configuration'"
    :workspace="workspace"
  />
  <PrintersPanel v-else-if="section === 'printers'" :workspace="workspace" />
  <LogsPanel v-else-if="section === 'logs'" :workspace="workspace" />
  <JobsPanel v-else :mode="section" :workspace="workspace" />
</template>
