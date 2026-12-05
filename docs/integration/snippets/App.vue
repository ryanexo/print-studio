<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import {
  actionKeys,
  actions,
  errorMessage,
  mountOrderPrinting,
} from './order-printing'

const container = ref<HTMLDivElement>()
const printing = shallowRef<Awaited<ReturnType<typeof mountOrderPrinting>>>()
const status = ref('正在加载模板…')
const controller = new AbortController()

onMounted(async () => {
  if (!container.value) return
  try {
    printing.value = await mountOrderPrinting(
      container.value,
      controller.signal,
      (message) => {
        status.value = message
      },
    )
  } catch (error) {
    if (!controller.signal.aborted) status.value = errorMessage(error)
  }
})
onBeforeUnmount(() => controller.abort())
</script>

<template>
  <h1>生产订单打印</h1>
  <button
    v-for="action in actionKeys"
    :key="action"
    type="button"
    :disabled="!printing"
    @click="printing?.run(action)"
  >
    {{ actions[action] }}
  </button>
  <p role="status">{{ status }}</p>
  <div ref="container" style="height: 80vh" />
</template>
