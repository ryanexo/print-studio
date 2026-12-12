<script setup lang="ts">
import { provide, useTemplateRef } from 'vue'

import { useClassPrefix } from '../../../composables/use-class-prefix'
import { formBlockActionsKey } from './form-block-actions'
import HintText from './hint-text.vue'

/**
 * 统一表单区块：父级 sticky 标题条，嵌套子级使用轻量标题与分隔线。
 * 区块标题与内容内边距在此收口，调用方不再手工组合标题条与内边距 div；
 * 头部相对最近的滚动容器吸附；flush 供调用方自管内边距的场景（如整栏布局）。
 */
defineOptions({ inheritAttrs: false })

const bem = useClassPrefix()
const actionsTarget = useTemplateRef<HTMLElement>('actionsTarget')

withDefaults(
  defineProps<{
    /** 属性卡片是否使用强调边框。 */
    emphasize?: boolean
    /** 内容区免内边距，布局交由调用方。 */
    flush?: boolean
    /** 标题下方的区块级说明文字 */
    hint?: string
    title: string
    variant?: 'card' | 'inspector' | 'section' | 'subsection'
  }>(),
  { flush: false, hint: '', variant: 'section' },
)

provide(formBlockActionsKey, actionsTarget)
</script>

<template>
  <div
    v-bind="$attrs"
    data-component="form-block"
    :data-variant="variant"
    :data-emphasize="emphasize || undefined"
    class="flex min-w-0 shrink-0 flex-col"
    :class="bem('form-block')"
  >
    <div
      data-component="form-block__header"
      class="sticky top-0 flex shrink-0 items-center gap-2 border-b border-edge bg-panel-2 text-ink text-xs font-semibold [z-index:var(--z-index-panel-heading)] min-h-7.5 [padding:4px_12px] [border-top:1px_solid_var(--color-edge-2)]"
      :class="bem('form-block__header')"
    >
      <span
        data-test-part="form-block__title"
        class="min-w-0 overflow-hidden whitespace-nowrap text-ellipsis"
        :class="bem('form-block__title')"
        :title="title"
      >
        {{ title }}
      </span>
      <!-- 右侧操作区（可选）：标题行内嵌的小按钮等 -->
      <div
        ref="actionsTarget"
        data-test-part="form-block__actions"
        class="flex shrink-0 items-center gap-2 ml-auto empty:hidden"
        :class="bem('form-block__actions')"
      >
        <slot name="actions" />
      </div>
    </div>
    <div
      v-if="hint"
      data-component="form-block__hint"
      class="px-3 pt-2"
      :class="bem('form-block__hint')"
    >
      <p
        v-if="variant === 'card'"
        class="whitespace-pre-line text-ink-dim [font:var(--td-font-body-medium)]"
      >
        {{ hint }}
      </p>
      <hint-text v-else class="whitespace-pre-line" :text="hint" />
    </div>
    <!-- flush：纵向整栏布局并铺满剩余空间，供内部自带滚动的面板使用 -->
    <div
      data-component="form-block__content"
      class="relative [z-index:0]"
      :class="[
        bem('form-block__content'),
        flush ? 'flex min-h-0 flex-1 flex-col' : 'px-3 py-2',
      ]"
    >
      <slot />
    </div>
  </div>
</template>

<style scoped>
[data-component='form-block'] {
  --form-block-sticky-offset: 30px;
}

/* 层级由嵌套结构决定，跨字段组件、插槽与面板统一生效。 */
[data-component='form-block'] :deep([data-component='form-block']) {
  --form-block-sticky-offset: 0px;
}
[data-component='form-block']
  :deep(
    [data-component='form-block'][data-variant='section']
      > [data-component='form-block__header']
  ) {
  position: static;
  z-index: auto;
  min-height: 26px;
  padding: 4px 0;
  border-top: 0;
  border-bottom: 1px solid var(--color-edge);
  background: transparent;
  color: var(--color-ink);
  font-size: 11px;
  font-weight: 500;
}
[data-component='form-block']
  :deep(
    [data-component='form-block'][data-variant='section']
      > [data-component='form-block__hint']
  ),
[data-component='form-block']
  :deep(
    [data-component='form-block'][data-variant='section']
      > [data-component='form-block__content']
  ) {
  padding-right: 0;
  padding-left: 0;
}
[data-variant='subsection'] > [data-component='form-block__header'] {
  position: static;
  min-height: 0;
  padding: 0 0 8px;
  border: 0;
  background: transparent;
  font: var(--td-font-body-medium);
  font-weight: 600;
}
[data-variant='subsection'] > [data-component='form-block__content'] {
  padding: 0;
}
[data-variant='card'] {
  --form-block-sticky-offset: 0px;
  border: 1px solid var(--color-edge);
  border-radius: var(--td-radius-default);
  background: var(--color-panel);
}
[data-variant='card'] > [data-component='form-block__header'] {
  position: static;
  min-height: 0;
  padding: 8px 16px;
  border-top: 0;
  border-bottom: 1px solid var(--color-edge);
  background: transparent;
  font-size: var(--td-font-size-body-large);
}
[data-variant='card'] > [data-component='form-block__hint'] {
  padding: 10px 16px 0;
}
[data-variant='card'] > [data-component='form-block__content'] {
  padding: 12px 16px 16px;
}
[data-variant='inspector'] {
  --form-block-sticky-offset: 0px;
  border: 1px solid var(--color-edge-2);
  border-radius: var(--td-radius-default);
  background: var(--color-panel);
}
[data-variant='inspector'][data-emphasize] {
  border-color: var(--color-accent);
}
[data-variant='inspector'] > [data-component='form-block__header'] {
  position: static;
  min-height: 24px;
  padding: 5px 8px 0;
  border: 0;
  background: transparent;
}
[data-variant='inspector'] > [data-component='form-block__hint'] {
  padding: 4px 8px 0;
}
[data-variant='inspector'] > [data-component='form-block__content'] {
  padding: 4px 8px 6px;
}
</style>
