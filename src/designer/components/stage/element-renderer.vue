<script setup lang="ts">
import type { Component } from 'vue'

import { computed, nextTick, ref, watch } from 'vue'

import type { ElementNode, PageNode } from '@/core/types'
import type { ContextMenuItem } from '@/designer/ui/menu-types'
import type { TextProps } from '@/elements/shared/text-style'

import { useKeyboardShortcuts } from '@/composables/use-keyboard-shortcuts'
import { elementRegistry } from '@/core/element-registry'
import { toMenuItem } from '@/designer/commands/menu-adapter'
import { useEditorContext } from '@/designer/context/editor-context'
import { beginMoveDrag } from '@/designer/interactions/move'
import { toolOwnsInlineEdit } from '@/designer/tools'
import { divider } from '@/designer/ui/menu-types'
import {
  buildTextStyle,
  measureTextHeightMm,
} from '@/elements/shared/text-style'
import { trans } from '@/locales/runtime'

const props = defineProps<{
  index: number
  isDraft?: boolean
  node: ElementNode
  page: PageNode
  pxPerMm: number
}>()

const store = useEditorContext().store()
const ctx = useEditorContext()

const definition = computed(function () {
  return elementRegistry.get(props.node.type)
})
const previewComponent = computed<Component | undefined>(function () {
  return definition.value?.previewComponent as Component | undefined
})
const editing = computed(function () {
  return store.selection.editingId === props.node.id
})

/** 点驱动元素（线等）：本体是顶点图形而非包围盒，外壳放行指针，命中由预览的图形描边承接 */
const pointElement = computed(function () {
  return Array.isArray(props.node.points) && props.node.points.length > 0
})

const interactive = computed(function () {
  return (
    !props.node.locked &&
    !props.isDraft &&
    (store.view.activeTool === 'select' ||
      store.selection.has(props.node.id) ||
      toolOwnsInlineEdit(
        store.view.activeTool,
        props.node.type,
        store.view.settings.previewWithData,
      ))
  )
})

const hovered = computed(function () {
  return (
    interactive.value &&
    store.selection.hoverId === props.node.id &&
    store.view.activeTool === 'select'
  )
})
const selected = computed(function () {
  return store.selection.has(props.node.id)
})

const wrapperStyle = computed(function () {
  const style: Record<string, string> = {
    height: `${props.node.height * props.pxPerMm}px`,
    left: `${props.node.x * props.pxPerMm}px`,
    top: `${props.node.y * props.pxPerMm}px`,
    width: `${props.node.width * props.pxPerMm}px`,
    zIndex: props.isDraft
      ? 'var(--z-index-canvas-draft)'
      : String(props.index + 1),
  }
  if (props.node.rotation) {
    style.transform = `rotate(${props.node.rotation}deg)`
  }
  if (props.node.opacity < 1) {
    style.opacity = String(props.node.opacity)
  }
  return style
})

const wrapperClass = computed(function () {
  const classes: string[] = []
  if (props.isDraft && !pointElement.value) {
    // 拖拽创建预览：点驱动元素本体即轮廓（线自身可见），其余元素画虚线定界框，
    // 空内容元素（新建文本）否则在拖动过程中完全不可见
    classes.push('element-draft-frame')
  }
  if (!interactive.value) {
    classes.push('element-interaction-disabled', 'pointer-events-none')
  } else if (pointElement.value) {
    // 点驱动元素：外壳不拦截指针，事件来自图形描边命中区并冒泡回外壳
    classes.push('pointer-events-none')
  } else {
    classes.push(
      store.view.activeTool === 'hand' ? 'cursor-grab' : 'cursor-move',
    )
  }
  if (
    hovered.value &&
    !pointElement.value &&
    !store.selection.has(props.node.id)
  ) {
    // 负偏移让高亮框画在元素边界内侧：线条描边顶满元素框，
    // 外侧 outline 会在右端比线条多出 1px，导致无法对齐选择框调整长度
    classes.push('outline outline-1 outline-accent/60 -outline-offset-1')
  }
  return classes
})

function onPointerDown(event: PointerEvent): void {
  if (!interactive.value || event.button !== 0 || editing.value) {
    return
  }
  // 抓手工具：不拦截移动，事件冒泡到舞台执行平移
  if (store.view.activeTool === 'hand') {
    return
  }
  // 工具在元素定界框上统一是拖动态（含文本工具下的文本元素）；
  // 内联编辑只由双击进入，见 onDblClick
  event.stopPropagation()
  store.page.setActive(props.page.id)
  beginMoveDrag(event, props.node.id, props.page)
}

function onDblClick(): void {
  // 仅双击进入内联编辑：选择工具或同类型创建工具（文本工具）下开放，
  // 其余工具下选区内单击/拖动始终是移动；
  // 数据预览模式下展示的是解析后的副本，禁止内联编辑防止把示例值写回模板
  if (!interactive.value) {
    return
  }
  const toolAllowsEdit =
    store.view.activeTool === 'select' ||
    toolOwnsInlineEdit(
      store.view.activeTool,
      props.node.type,
      store.view.settings.previewWithData,
    )
  if (
    toolAllowsEdit &&
    definition.value?.inlineEditable &&
    !store.view.settings.previewWithData
  ) {
    startEdit()
  }
}

function onContextMenu(event: MouseEvent): void {
  if (!interactive.value) {
    return
  }
  if (!store.selection.has(props.node.id)) {
    store.selection.set([props.node.id])
  }
  store.page.setActive(props.page.id)
  store.ui.openContextMenu(event.clientX, event.clientY, elementMenuItems())
}

function onPointerEnter(): void {
  if (interactive.value && store.view.activeTool === 'select') {
    store.selection.setHoverId(props.node.id)
  }
}

function onPointerLeave(): void {
  if (store.selection.hoverId === props.node.id) {
    store.selection.setHoverId(null)
  }
}

/* ---------------- 内联文本编辑 ---------------- */

const editRef = ref<HTMLTextAreaElement | null>(null)
const editText = ref('')
let originalText = ''
useKeyboardShortcuts(
  [
    { run: cancelEdit, shortcut: 'Escape' },
    { run: commitEdit, shortcut: 'Ctrl+Enter' },
  ],
  {
    enabled: editing,
    isolate: true,
    target: editRef,
  },
)

function startEdit(): void {
  const value = props.node.props.text
  originalText = typeof value === 'string' ? value : ''
  editText.value = originalText
  store.selection.setEditingId(props.node.id)
  void nextTick(function () {
    editRef.value?.focus()
    editRef.value?.select()
  })
}

const editStyle = computed(function () {
  const style = buildTextStyle(
    props.node.props as unknown as TextProps,
    props.pxPerMm,
  )
  style.background = '#ffffff'
  return style
})

watch(editing, function (value) {
  if (value) {
    startEdit()
  }
})

function cancelEdit(): void {
  editText.value = originalText
  store.selection.setEditingId(null)
}

function commitEdit(): void {
  if (!editing.value) {
    return
  }
  const text = editText.value
  store.selection.setEditingId(null)
  if (text === originalText) {
    return
  }
  const textProps = props.node.props as unknown as TextProps
  const patch: Partial<ElementNode> = {
    props: { ...props.node.props, text },
  }
  if (textProps.autoHeight) {
    patch.height = Math.max(
      1,
      measureTextHeightMm(text, textProps, props.node.width),
    )
  }
  // 文本与自动高度并入同一次更新并写入历史，撤销可完整回退本次编辑
  store.element.update(props.node.id, patch)
}

/* ---------------- 右键菜单（条目引用命令注册表，扩展可整体替换命令行为） ---------------- */

function elementMenuItems(): ContextMenuItem[] {
  function execute(id: string, ...args: unknown[]) {
    void ctx.commands.execute(id, ...args)
  }
  function cmd(id: string): ContextMenuItem {
    const command = ctx.commands.get(id)!
    return toMenuItem(command, execute)
  }
  return [
    cmd('element.openSettings'),
    cmd('edit.copy'),
    cmd('edit.cut'),
    cmd('edit.delete'),
    divider(),
    ...dataMenuItems(),
    divider(),
    cmd('element.bringFront'),
    cmd('element.bringForward'),
    cmd('element.sendBackward'),
    cmd('element.sendBack'),
    divider(),
    cmd('element.toggleLock'),
    cmd('element.toggleVisibility'),
    cmd('edit.duplicate'),
  ]
}

/** 数据绑定相关菜单：循环区块的创建 / 设置 / 解除（带参命令） */
function dataMenuItems(): ContextMenuItem[] {
  function execute(id: string, ...args: unknown[]) {
    void ctx.commands.execute(id, ...args)
  }
  const exactGroup = store.repeatGroup.selected
  if (exactGroup) {
    return [
      {
        action: function () {
          return execute('data.editRepeatGroup', exactGroup.id)
        },
        icon: 'loop',
        label: trans('designer.elementRenderer.repeatGroupSettingsLabel', {
          groupName: exactGroup.name,
        }),
        type: 'item',
      },
      {
        action: function () {
          return execute('data.removeRepeatGroup', exactGroup.id)
        },
        icon: 'close',
        label: trans('designer.elementRenderer.ungroupLabel'),
        type: 'item',
      },
    ]
  }
  // 选中了区块的部分成员：直接给出所属区块的设置 / 解除入口，
  // 避免"选中单个成员点组合却没反应"的困惑
  const memberGroup = store.repeatGroup.getByElements(store.selection.ids)[0]
  if (memberGroup) {
    return [
      {
        action: function () {
          return execute('data.editRepeatGroup', memberGroup.id)
        },
        icon: 'loop',
        label: trans('designer.elementRenderer.memberGroupSettingsLabel', {
          groupName: memberGroup.name,
        }),
        type: 'item',
      },
      {
        action: function () {
          return execute('data.removeRepeatGroup', memberGroup.id)
        },
        icon: 'close',
        label: trans('designer.elementRenderer.ungroupLabel'),
        type: 'item',
      },
    ]
  }
  return [
    {
      action: function () {
        return execute('data.createRepeat')
      },
      help: trans('designer.elementRenderer.createRepeatGroupHelp'),
      icon: 'loop',
      label: trans('designer.elementRenderer.createRepeatGroupLabel'),
      type: 'item',
    },
  ]
}
</script>

<template>
  <div
    v-if="node.visible"
    class="absolute"
    :style="wrapperStyle"
    :class="wrapperClass"
    @pointerdown="onPointerDown"
    @dblclick.stop="onDblClick"
    @contextmenu.stop.prevent="onContextMenu"
    @pointerenter="onPointerEnter"
    @pointerleave="onPointerLeave"
  >
    <component
      :is="previewComponent"
      v-if="previewComponent"
      :node="node"
      :px-per-mm="pxPerMm"
      :hovered="hovered"
      :selected="selected"
    />

    <textarea
      v-if="editing"
      ref="editRef"
      v-model="editText"
      class="absolute inset-0 resize-none overflow-hidden border border-dashed border-accent outline-none"
      :style="editStyle"
      spellcheck="false"
      @pointerdown.stop
      @dblclick.stop
      @blur="commitEdit"
    ></textarea>
  </div>
</template>

<style scoped>
.element-interaction-disabled,
.element-interaction-disabled :deep(*) {
  pointer-events: none !important;
}

.element-draft-frame {
  outline: 1px dashed var(--color-accent);
  outline-offset: -1px;
}
</style>
