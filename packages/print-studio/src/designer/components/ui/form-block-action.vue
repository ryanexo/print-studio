<script setup lang="ts">
import { inject } from 'vue'

import { formBlockActionsKey } from './form-block-actions'

/**
 * 将区块内容里的操作放到最近的 FormBlock 标题栏；独立使用时保留原位。
 *
 * @example
 * ```vue
 * <form-block-action><t-button @click="add">添加</t-button></form-block-action>
 * ```
 */
const target = inject(formBlockActionsKey, null)
</script>

<template>
  <teleport :to="target ?? 'body'" :disabled="!target">
    <slot />
  </teleport>
</template>
