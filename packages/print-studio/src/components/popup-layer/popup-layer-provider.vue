<script setup lang="ts">
import { provide } from 'vue'

import { PopupContainerKey } from './container'
import { studioPopupConfig } from './studio-popup-config'

/**
 * 为设计器自有弹层和 TDesign 的默认弹层指定同一个视图容器。
 * @example <PopupLayerProvider :get-container="() => root"><DesignerShell /></PopupLayerProvider>
 */
const props = defineProps<{ getContainer: () => HTMLElement | undefined }>()

provide(PopupContainerKey, () => props.getContainer())
</script>

<template>
  <t-config-provider :global-config="studioPopupConfig">
    <slot />
  </t-config-provider>
</template>
