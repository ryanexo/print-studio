<script setup lang="ts">
import { RouterView } from 'vue-router'

import type { useDesktopWorkspace } from '../composables/use-desktop-workspace'

defineProps<{ workspace: ReturnType<typeof useDesktopWorkspace> }>()
</script>

<template>
  <RouterView v-slot="{ Component, route }">
    <component
      :is="Component"
      v-if="Component"
      :mode="route.meta.mode"
      :workspace="workspace"
    />
  </RouterView>
</template>
