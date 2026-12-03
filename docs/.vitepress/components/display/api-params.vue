<script setup lang="ts">
import type { ApiTableRow } from './api-table.vue'

import ApiTable from './api-table.vue'

const props = withDefaults(
  defineProps<{
    label?: string
    rows: ApiTableRow[]
  }>(),
  { label: '参数' },
)
</script>

<template>
  <section class="ps-api-doc ps-api-params">
    <div class="ps-api-doc__heading">{{ props.label }}</div>
    <ApiTable
      :label="props.label"
      :rows="props.rows"
      :summary="false"
      :required-labels="{ yes: '必填', no: '可选' }"
    />
  </section>
</template>
