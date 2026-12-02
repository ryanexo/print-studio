<script setup lang="ts">
import { ref } from 'vue'

/** 将工作区的默认浮层留在背景交互范围内。 */
defineProps<{ blocked: boolean }>()

const background = ref<HTMLElement>()
const popupHost = ref<HTMLElement>()

/** 仅接管背景触发器；传送到工作区外的对话框仍挂载到 body。 */
function attachPopup(trigger?: HTMLElement): HTMLElement {
  if (trigger && background.value?.contains(trigger) && popupHost.value) {
    return popupHost.value
  }
  return document.body
}

const popupConfig = { attach: { popup: attachPopup } }
</script>

<template>
  <t-config-provider :global-config="popupConfig">
    <div ref="background" :inert="blocked" class="flex min-h-0 flex-1">
      <slot />
      <div
        ref="popupHost"
        :hidden="blocked"
        class="absolute inset-x-0 top-0"
      ></div>
    </div>
  </t-config-provider>
</template>
