<script setup lang="ts">
import { trans } from '@/renderer/locales/runtime'

import ClientHint from '../client-hint.vue'

/** 有可用数据时显示正文，否则显示加载提示或发出重试请求。 */
defineProps<{ loading: boolean; ready: boolean }>()
const emit = defineEmits<{ retry: [] }>()
</script>

<template>
  <slot v-if="ready" />
  <client-hint v-else-if="loading" class="px-4 py-3" role="status">
    {{ trans('client.workspace.statusLoading') }}
  </client-hint>
  <div v-else class="px-4 py-3">
    <t-button theme="default" variant="outline" @click="emit('retry')">
      {{ trans('client.logs.refresh') }}
    </t-button>
  </div>
</template>
