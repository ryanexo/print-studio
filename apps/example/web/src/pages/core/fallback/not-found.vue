<script setup lang="ts">
import { useRouter } from 'vue-router'

import { trans } from '@/locales'
import { CoreRoutePathEnum } from '@/router/constants/route-enum'

const router = useRouter()

function goHome() {
  void router.replace(CoreRoutePathEnum.Orders)
}
</script>

<template>
  <div class="flex h-full items-center justify-center p-8">
    <t-empty
      type="empty"
      title="404"
      :description="trans('common.fallback.notFound')"
    >
      <template #action>
        <t-button theme="primary" @click="goHome">
          {{ trans('common.fallback.backHome') }}
        </t-button>
      </template>
    </t-empty>
  </div>
</template>
