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
      @keydown.stop="onEditKeyDown"
      @blur="commitEdit"
    ></textarea>
  </div>
</template>

<script setup lang="ts">
import type { Component } from 'vue'

import { computed, nextTick, ref, watch } from 'vue'

import type { ElementNode, PageNode } from '@/core/types'
import type { ContextMenuItem } from '@/designer/ui/menu-types'
import type { TextProps } from '@/elements/shared/text-style'

import { elementRegistry } from '@/core/element-registry'
import { toMenuItem } from '@/designer/commands/menu-adapter'
import { useEditorContext } from '@/designer/context/editor-context'
import { beginMoveDrag } from '@/designer/interactions/move'
import { useEditorStore } from '@/designer/stores/editor-store'
import { divider } from '@/designer/ui/menu-types'
import {
  buildTextStyle,
  measureTextHeightMm,
} from '@/elements/shared/text-style'

const props = defineProps<{
  index: number
  isDraft?: boolean
  node: ElementNode
  page: PageNode
  pxPerMm: number
}>()

const store = useEditorStore()
const ctx = useEditorContext()

const definition = computed(() => elementRegistry.get(props.node.type))
const previewComponent = computed<Component | undefined>(
  () => definition.value?.previewComponent,
)
const editing = computed(() => store.editingId === props.node.id)

/** 点驱动元素（线等）：本体是顶点图形而非包围盒，外壳放行指针，命中由预览的图形描边承接 */
const pointElement = computed(
  () => Array.isArray(props.node.points) && props.node.points.length > 0,
)

const hovered = computed(
  () =>
    store.hoverId === props.node.id &&
    store.activeTool === 'select' &&
    !props.isDraft,
)
const selected = computed(() => store.selectionIds.includes(props.node.id))

const wrapperStyle = computed(() => {
  const style: Record<string, string> = {
    height: `${props.node.height * props.pxPerMm}px`,
    left: `${props.node.x * props.pxPerMm}px`,
    top: `${props.node.y * props.pxPerMm}px`,
    width: `${props.node.width * props.pxPerMm}px`,
    zIndex: String(props.isDraft ? 900 : props.index + 1),
  }
  if (props.node.rotation) {
    style.transform = `rotate(${props.node.rotation}deg)`
  }
  if (props.node.opacity < 1) {
    style.opacity = String(props.node.opacity)
  }
  return style
})

const wrapperClass = computed(() => {
  const classes: string[] = []
  if (props.node.locked) {
    classes.push('pointer-events-none')
  } else if (props.isDraft) {
    // 草稿不响应事件
    classes.push('pointer-events-none')
  } else if (pointElement.value) {
    // 点驱动元素：外壳不拦截指针，事件来自图形描边命中区并冒泡回外壳
    classes.push('pointer-events-none')
  } else if (
    store.activeTool !== 'select' &&
    !store.selectionIds.includes(props.node.id)
  ) {
    // 创建工具下未选中元素让位给"按下即创建"；已选中元素保持可交互（选区操作优先于工具）
    classes.push('pointer-events-none')
  } else {
    classes.push(store.activeTool === 'hand' ? 'cursor-grab' : 'cursor-move')
  }
  if (
    hovered.value &&
    !pointElement.value &&
    !store.selectionIds.includes(props.node.id)
  ) {
    // 负偏移让高亮框画在元素边界内侧：线条描边顶满元素框，
    // 外侧 outline 会在右端比线条多出 1px，导致无法对齐选择框调整长度
    classes.push('outline outline-1 outline-accent/60 -outline-offset-1')
  }
  return classes
})

function onPointerDown(event: PointerEvent): void {
  if (event.button !== 0 || editing.value) {
    return
  }
  // 抓手工具：不拦截移动，事件冒泡到舞台执行平移
  if (store.activeTool === 'hand') {
    return
  }
  event.stopPropagation()
  store.setActivePage(props.page.id)
  beginMoveDrag(event, props.node.id, props.page)
}

function onDblClick(): void {
  // 非选择工具下双击不进入编辑（选区内单击/拖动始终是移动）；
  // 数据预览模式下展示的是解析后的副本，禁止内联编辑防止把示例值写回模板
  if (store.activeTool !== 'select') {
    return
  }
  if (
    definition.value?.inlineEditable &&
    !props.node.locked &&
    !store.settings.previewWithData
  ) {
    startEdit()
  }
}

function onContextMenu(event: MouseEvent): void {
  if (props.isDraft) {
    return
  }
  if (!store.selectionIds.includes(props.node.id)) {
    store.selectIds([props.node.id])
  }
  store.setActivePage(props.page.id)
  store.openContextMenu(event.clientX, event.clientY, elementMenuItems())
}

function onPointerEnter(): void {
  if (store.activeTool === 'select' && !props.isDraft) {
    store.hoverId = props.node.id
  }
}

function onPointerLeave(): void {
  if (store.hoverId === props.node.id) {
    store.hoverId = null
  }
}

/* ---------------- 内联文本编辑 ---------------- */

const editRef = ref<HTMLTextAreaElement | null>(null)
const editText = ref('')
let originalText = ''

function startEdit(): void {
  const value = props.node.props.text
  originalText = typeof value === 'string' ? value : ''
  editText.value = originalText
  store.editingId = props.node.id
  void nextTick(() => {
    editRef.value?.focus()
    editRef.value?.select()
  })
}

const editStyle = computed(() => {
  const style = buildTextStyle(
    props.node.props as unknown as TextProps,
    props.pxPerMm,
  )
  style.background = '#ffffff'
  return style
})

watch(editing, (value) => {
  if (value) {
    startEdit()
  }
})

function onEditKeyDown(event: KeyboardEvent): void {
  if (event.key === 'Escape') {
    editText.value = originalText
    store.editingId = null
  } else if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
    commitEdit()
  }
}

function commitEdit(): void {
  if (!editing.value) {
    return
  }
  const text = editText.value
  store.editingId = null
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
  store.updateNode(props.node.id, patch, { history: true })
}

/* ---------------- 右键菜单（条目引用命令注册表，扩展可整体替换命令行为） ---------------- */

function elementMenuItems(): ContextMenuItem[] {
  const execute = (id: string, ...args: unknown[]) => {
    void ctx.commands.execute(id, ...args)
  }
  const cmd = (id: string): ContextMenuItem => {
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
  const execute = (id: string, ...args: unknown[]) => {
    void ctx.commands.execute(id, ...args)
  }
  const exactGroup = store.selectionGroup
  if (exactGroup) {
    return [
      {
        action: () => execute('data.editRepeatGroup', exactGroup.id),
        icon: 'loop',
        label: `循环区块设置…（${exactGroup.name}）`,
        type: 'item',
      },
      {
        action: () => execute('data.removeRepeatGroup', exactGroup.id),
        icon: 'close',
        label: '解除循环区块',
        type: 'item',
      },
    ]
  }
  // 选中了区块的部分成员：直接给出所属区块的设置 / 解除入口，
  // 避免"选中单个成员点组合却没反应"的困惑
  const memberGroup = store.selectionIds
    .map((id) => store.findGroupByElementId(id))
    .find((group) => group != null)
  if (memberGroup) {
    return [
      {
        action: () => execute('data.editRepeatGroup', memberGroup.id),
        icon: 'loop',
        label: `所属循环区块设置…（${memberGroup.name}）`,
        type: 'item',
      },
      {
        action: () => execute('data.removeRepeatGroup', memberGroup.id),
        icon: 'close',
        label: '解除循环区块',
        type: 'item',
      },
    ]
  }
  return [
    {
      action: () => execute('data.createRepeat'),
      help: '把选中元素定义为循环区块：打印时按绑定的数组逐项生成副本，可自动分页',
      icon: 'loop',
      label: '组合为循环区块…',
      type: 'item',
    },
  ]
}
</script>
