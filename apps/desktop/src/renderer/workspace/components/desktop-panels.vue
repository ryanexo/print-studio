<script setup lang="ts">
import type { RouteLocationNormalizedLoaded } from 'vue-router'

import { RouterView } from 'vue-router'

import type { useDesktopWorkspace } from '../composables/use-desktop-workspace'

const props = defineProps<{
  version?: string
  workspace: ReturnType<typeof useDesktopWorkspace>
}>()

/** 仅向声明了附加参数的工作区页面传递对应属性。 */
function pageProps(route: RouteLocationNormalizedLoaded): {
  mode?: NonNullable<RouteLocationNormalizedLoaded['meta']['mode']>
  version?: string
} {
  if (route.meta.mode) {
    return { mode: route.meta.mode }
  }
  if (route.name === 'configuration') {
    return { version: props.version ?? '' }
  }
  return {}
}
</script>

<template>
  <router-view v-slot="{ Component, route }">
    <keep-alive include="configuration-panel">
      <component
        :is="Component"
        v-if="Component"
        v-bind="pageProps(route)"
        :workspace="workspace"
      />
    </keep-alive>
  </router-view>
</template>
