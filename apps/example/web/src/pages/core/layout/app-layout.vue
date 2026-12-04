<script setup lang="ts">
import AppLogo from '@/pages/core/layout/components/app-logo.vue'
import LayoutContent from '@/pages/core/layout/components/layout-content.vue'
import LayoutHeader from '@/pages/core/layout/components/layout-header.vue'
import LayoutSidebar from '@/pages/core/layout/components/layout-sidebar.vue'
import { useClassNs } from '@/utils/bem'

const ns = useClassNs('app-layout')
</script>

<template>
  <div class="flex h-full w-full" :class="[ns.b()]">
    <div
      class="border-r-divider bg-sidebar-bg relative flex h-full shrink-0 flex-col border-r"
    >
      <app-logo class="shrink-0" :class="[ns.e('logo')]" />
      <layout-sidebar class="h-0 grow" :class="[ns.e('sidebar')]" />
    </div>
    <div class="relative flex h-full min-w-0 grow flex-col">
      <layout-header class="shrink-0" :class="ns.e('header')" />
      <div class="relative h-0 grow overflow-y-auto" :class="[ns.e('content')]">
        <layout-content />
      </div>
    </div>
  </div>
</template>
