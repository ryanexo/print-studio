<script setup lang="ts">
import { useLayoutStore } from '@/stores'

const layoutStore = useLayoutStore()
</script>

<template>
  <div
    class="border-b-divider flex h-(--app-status-bar-height) w-full items-center justify-center gap-2 overflow-clip border-b px-4"
  >
    <img src="/favicon.ico" alt="PrintStack" class="h-6 w-6 shrink-0 rounded" />
    <span
      v-if="!layoutStore.sidebarCollapsed"
      class="text-primary truncate text-base font-bold tracking-wide"
    >
      PrintStack
    </span>
  </div>
</template>
