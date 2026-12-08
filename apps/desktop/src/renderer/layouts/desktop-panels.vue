<script setup lang="ts">
import type { RouteLocationNormalizedLoaded } from 'vue-router'

import { RouterView } from 'vue-router'

import type { useDesktopWorkspace } from '../composables/use-desktop-workspace'

const props = defineProps<{
  update?: () => void
  version?: string
  workspace: ReturnType<typeof useDesktopWorkspace>
}>()

/** 仅向声明了附加参数的工作区页面传递对应属性。 */
function pageProps(route: RouteLocationNormalizedLoaded): {
  onUpdate?: () => void
  version?: string
} {
  if (route.name === 'configuration') {
    return { onUpdate: props.update, version: props.version ?? '' }
  }
  return {}
}
</script>

<template>
  <router-view v-slot="{ Component, route }">
    <keep-alive include="ConfigurationPanel">
      <component
        :is="Component"
        v-if="Component"
        v-bind="pageProps(route)"
        :workspace="workspace"
      />
    </keep-alive>
  </router-view>
</template>
