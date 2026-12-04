<script setup lang="ts">
import AppMenu from '@/pages/core/layout/components/app-menu'
import { useLayoutStore } from '@/stores'
import { useClassNs } from '@/utils/bem'

const layoutStore = useLayoutStore()
const classNs = useClassNs('app-sidebar')
</script>

<template>
  <aside
    :class="[
      classNs.b(),
      layoutStore.sidebarCollapsed ? 'is-collapsed' : null,
      'flex h-full flex-col overflow-y-auto transition-all duration-200',
    ]"
  >
    <app-menu />
  </aside>
</template>

<style scoped>
@reference "tailwindcss";

.app-sidebar {
  width: var(--app-sidebar-width);

  &.is-collapsed {
    width: calc(var(--spacing) * 16);
  }
}
</style>
