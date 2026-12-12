<script setup lang="ts">
import { trans } from '../../../locales/runtime'
/**
 * 对齐面板按钮组（对齐 Adobe Illustrator 的 Align 面板）：
 * align 为对齐对象，distribute 为分布对象，spacing 为分布间距（附固定间距输入）。
 * 全部经命令注册表分发，按钮与菜单共用同一批命令。
 */
import { useEditorContext } from '../../context/editor-context'
import ValidatedNumberField from '../forms/validated-number-field.vue'
import { OBJECT_ALIGN_ICON_COMPONENTS } from './align-icons'
import IconButton from './icon-button.vue'

type AlignGridKind = 'align' | 'distribute' | 'spacing'

interface AlignGridItem {
  commandId: string
  icon: string
  labelKey: string
}

const GRID_ITEMS: Record<AlignGridKind, AlignGridItem[]> = {
  align: [
    ['left', 'alignLeftLabel'],
    ['hcenter', 'alignCenterLabel'],
    ['right', 'alignRightLabel'],
    ['top', 'alignTopLabel'],
    ['vcenter', 'alignMiddleLabel'],
    ['bottom', 'alignBottomLabel'],
  ].map(([mode, label]) => {
    return {
      commandId: `element.align.${mode}`,
      icon: `align-${mode}`,
      labelKey: `designer.alignGrid.${label}`,
    }
  }),
  distribute: [
    ['top', 'distributeTopLabel'],
    ['vcenter', 'distributeMiddleLabel'],
    ['bottom', 'distributeBottomLabel'],
    ['left', 'distributeLeftLabel'],
    ['hcenter', 'distributeCenterLabel'],
    ['right', 'distributeRightLabel'],
  ].map(([mode, label]) => {
    return {
      commandId: `element.distribute.${mode}`,
      icon: `dist-${mode}`,
      labelKey: `designer.alignGrid.${label}`,
    }
  }),
  spacing: [
    ['v', 'distributeSpacingVerticallyLabel'],
    ['h', 'distributeSpacingHorizontallyLabel'],
  ].map(([direction, label]) => {
    return {
      commandId: `element.distributeSpacing.${direction}`,
      icon: `space-${direction}`,
      labelKey: `designer.alignGrid.${label}`,
    }
  }),
}

const props = withDefaults(
  defineProps<{ kind?: AlignGridKind; target?: 'page' | 'panel' }>(),
  {
    kind: 'align',
    target: 'panel',
  },
)

const ctx = useEditorContext()
const { commands } = ctx
const store = ctx.store()

function updateSpacing(value: unknown): void {
  const spacing =
    typeof value === 'number' && Number.isFinite(value) ? value : null

  store.view.updateAlignPanel({ spacing })
}
</script>

<template>
  <!-- 内边距由外层 form-block 内容容器统一提供 -->
  <div class="flex shrink-0 flex-nowrap items-center gap-1">
    <template
      v-for="(item, index) in GRID_ITEMS[props.kind]"
      :key="item.commandId"
    >
      <span v-if="index === 3" class="w-2 shrink-0" aria-hidden="true"></span>
      <icon-button
        :icon="item.icon"
        :label="trans(item.labelKey)"
        class="justify-self-center"
        @click="
          commands.dispatch(
            item.commandId,
            target === 'page' ? { target } : undefined,
          )
        "
      >
        <component
          :is="OBJECT_ALIGN_ICON_COMPONENTS[item.icon]"
          class="size-5"
          aria-hidden="true"
        />
      </icon-button>
    </template>
    <validated-number-field
      v-if="props.kind === 'spacing'"
      class="w-26 min-w-0"
      allow-empty
      compact
      theme="normal"
      size="medium"
      :decimal-places="2"
      :model-value="store.view.alignPanel.spacing ?? undefined"
      :placeholder="trans('designer.alignGrid.spacingAutoPlaceholder')"
      :suffix="trans('designer.optionsBar.distanceUnit')"
      :title="trans('designer.alignGrid.spacingValueLabel')"
      :aria-label="trans('designer.alignGrid.spacingValueLabel')"
      @update:model-value="updateSpacing"
    />
  </div>
</template>
