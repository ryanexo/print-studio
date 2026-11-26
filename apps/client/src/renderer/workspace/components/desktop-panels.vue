<script setup lang="ts">
import { RouterView } from 'vue-router'

import type { useDesktopWorkspace } from '../composables/use-desktop-workspace'

defineProps<{ workspace: ReturnType<typeof useDesktopWorkspace> }>()
</script>

<template>
  <router-view v-slot="{ Component, route }">
    <component
      :is="Component"
      v-if="Component"
      v-bind="route.meta.mode ? { mode: route.meta.mode } : {}"
      :workspace="workspace"
    />
  </router-view>
</template>
