<script setup lang="ts">
import { usePopupLayer } from './use-popup-layer'

/**
 * 将工具提示挂载到当前弹层容器，并在显示时参与层级管理。
 * @example <PopupLayerTooltip content="设置说明"><span>设置</span></PopupLayerTooltip>
 */
defineProps<{
  content: string
  delay?: number
  disabled?: boolean
}>()

const { popupProps } = usePopupLayer()
</script>

<template>
  <t-tooltip
    v-bind="popupProps"
    :content="content"
    :delay="delay"
    :disabled="disabled"
  >
    <slot />
  </t-tooltip>
</template>
