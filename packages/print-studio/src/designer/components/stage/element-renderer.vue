<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import type { ElementNode, PageNode } from '../../../core/types'
import type { ContextMenuItem } from '../../commands/menu-types'

import { useClassPrefix } from '../../../composables/use-class-prefix'
import { useKeyboardShortcuts } from '../../../composables/use-keyboard-shortcuts'
import { getElementUnrotatedSelectionBox } from '../../../core/layout-bounds'
import { trans } from '../../../locales/runtime'
import { commandMenuItems } from '../../commands/menu-adapter'
import { divider } from '../../commands/menu-types'
import { useEditorContext } from '../../context/editor-context'
import {
  useElementDefinition,
  useElementRegistryQuery,
} from '../../context/use-element-definition'
import { beginMoveDrag } from '../../interactions/move'
import { getElementPreview } from '../../services/element-previews'
import { toolOwnsInlineEdit } from '../../tools'
import InlineTextEditor from './inline-text-editor.vue'
import { nodeBoxStyle } from './node-style'

const bem = useClassPrefix()

const props = defineProps<{
  isDraft?: boolean
  node: ElementNode
  page: PageNode
  pxPerMm: number
  readOnly?: boolean
}>()

const ctx = useEditorContext()
const store = ctx.store()

const definition = useElementDefinition(() => {
  return props.node.type
})
const previewComponent = computed(() => {
  return getElementPreview(ctx.elements, definition.value)
})
const editing = computed(() => {
  return store.selection.editingId === props.node.id
})

/** 点驱动元素（线等）：本体是顶点图形而非包围盒，外壳放行指针，命中由预览的图形描边承接 */
const pointElement = computed(() => {
  return Array.isArray(props.node.points) && props.node.points.length > 0
})

const interactive = computed(() => {
  return (
    !props.node.locked &&
    !props.isDraft &&
    !props.readOnly &&
    (store.view.activeTool === 'select' ||
      store.selection.has(props.node.id) ||
      toolOwnsInlineEdit(
        store.view.activeTool,
        props.node.type,
        store.view.settings.previewWithData,
        ctx.elements,
      ))
  )
})

const hovered = computed(() => {
  return (
    interactive.value &&
    store.selection.hoverId === props.node.id &&
    store.view.activeTool === 'select'
  )
})
const selected = computed(() => {
  return store.selection.has(props.node.id)
})

const hoverBoxStyle = useElementRegistryQuery((elements) => {
  const bounds = getElementUnrotatedSelectionBox(props.node, elements)
  return {
    height: `${bounds.height * props.pxPerMm}px`,
    left: `${(bounds.x - props.node.x) * props.pxPerMm}px`,
    top: `${(bounds.y - props.node.y) * props.pxPerMm}px`,
    width: `${bounds.width * props.pxPerMm}px`,
  }
})

const wrapperStyle = computed(() => {
  const style: Record<string, string> = {
    ...nodeBoxStyle(props.node, props.pxPerMm),
  }
  if (props.node.opacity < 1) {
    style.opacity = String(props.node.opacity)
  }
  return style
})

const wrapperClass = computed(() => {
  const classes: string[] = []
  if (props.isDraft) {
    classes.push('z-canvas-draft')
  } else if (!props.readOnly && editing.value) {
    classes.push('z-canvas-content-editing')
  } else {
    classes.push('z-canvas-content-node')
  }
  if (props.isDraft && !pointElement.value) {
    // 拖拽创建预览：点驱动元素本体即轮廓（线自身可见），其余元素画虚线定界框，
    // 空内容元素（新建文本）否则在拖动过程中完全不可见
    classes.push(bem('element-draft-frame'))
  }
  if (!interactive.value) {
    classes.push(bem('element-interaction-disabled'), 'pointer-events-none')
  } else if (pointElement.value && previewComponent.value) {
    // 点驱动元素：外壳不拦截指针，事件来自图形描边命中区并冒泡回外壳
    classes.push('pointer-events-none')
  } else {
    classes.push(
      store.view.activeTool === 'hand' ? 'cursor-grab' : 'cursor-move',
    )
  }
  return classes
})

const editHostRef = ref<HTMLElement>()
const editText = ref('')
const editPoint = ref<Pick<MouseEvent, 'clientX' | 'clientY'>>()
let originalText = ''
let editingNode: ElementNode | undefined

const editStyle = computed(() => {
  return {
    ...definition.value?.inlineEditable?.style?.(props.node, props.pxPerMm),
    background: 'transparent',
  }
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
  store.scope.activate(props.page.id)
  beginMoveDrag(store, event, props.node.id, props.page)
}

function onDblClick(event: MouseEvent): void {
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
      ctx.elements,
    )
  if (
    toolAllowsEdit &&
    definition.value?.inlineEditable &&
    !store.view.settings.previewWithData
  ) {
    startEdit({ clientX: event.clientX, clientY: event.clientY })
  }
}

function onContextMenu(event: MouseEvent): void {
  if (!interactive.value) {
    return
  }
  store.scope.activate(props.page.id)
  if (!store.selection.has(props.node.id)) {
    store.selection.set([props.node.id])
  }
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

function startEdit(point?: Pick<MouseEvent, 'clientX' | 'clientY'>): void {
  const capability = definition.value?.inlineEditable
  const node = store.element.get(props.node.id)
  if (!capability || !node || capability.enabled?.(node) === false) {
    return
  }
  editingNode = node
  editPoint.value = point
  originalText = capability.read(node)
  editText.value = originalText
  store.selection.setEditingId(props.node.id)
}

function cancelEdit(): void {
  editingNode = undefined
  editText.value = originalText
  store.selection.setEditingId(null)
}

function saveEdit(): void {
  const node = editingNode
  editingNode = undefined
  if (!node || store.element.get(node.id) !== node) {
    return
  }
  const text = editText.value
  if (text === originalText) {
    return
  }
  const capability = definition.value?.inlineEditable
  if (capability) {
    store.element.update(node.id, capability.write(node, text))
  }
}

function commitEdit(): void {
  saveEdit()
  if (editing.value) {
    store.selection.setEditingId(null)
  }
}

/* ---------------- 右键菜单（条目引用命令注册表，扩展可整体替换命令行为） ---------------- */

function elementMenuItems(): ContextMenuItem[] {
  function execute(id: string, ...args: unknown[]) {
    void ctx.commands.dispatch(id, ...args)
  }
  const keyItems =
    store.selection.units.length > 1
      ? [
          divider(),
          ...commandMenuItems(
            ctx.commands,
            [
              { args: [props.node.id], id: 'element.setKeyObject' },
              'element.clearKeyObject',
            ],
            execute,
          ),
        ]
      : []

  return [
    ...commandMenuItems(
      ctx.commands,
      ['element.openSettings', 'edit.copy', 'edit.cut', 'edit.delete'],
      execute,
    ),
    ...keyItems,
    divider(),
    ...dataMenuItems(),
    divider(),
    ...commandMenuItems(
      ctx.commands,
      [
        'element.bringFront',
        'element.bringForward',
        'element.sendBackward',
        'element.sendBack',
      ],
      execute,
    ),
    divider(),
    ...commandMenuItems(
      ctx.commands,
      [
        { args: [props.node.id], id: 'elementGroup.toggleIsolation' },
        'element.toggleLock',
        'element.toggleVisibility',
        'edit.duplicate',
      ],
      execute,
    ),
  ]
}

/** 数据绑定相关菜单：循环区块的创建 / 设置 / 解除（带参命令） */
function dataMenuItems(): ContextMenuItem[] {
  function execute(id: string, ...args: unknown[]) {
    void ctx.commands.dispatch(id, ...args)
  }
  const follow = store.followBlock.selected
  if (follow) {
    return commandMenuItems(
      ctx.commands,
      [
        { args: [follow.id], id: 'data.editFollow' },
        { id: 'data.removeFollowMembers' },
      ],
      execute,
    )
  }
  if (store.followBlock.getByElements(store.selection.ids).length > 0) {
    return commandMenuItems(
      ctx.commands,
      ['data.removeFollowMembers', 'data.joinFollow'],
      execute,
    )
  }
  const exactGroup = store.repeatGroup.selected
  if (exactGroup) {
    return commandMenuItems(
      ctx.commands,
      [
        {
          args: [exactGroup.id],
          id: 'data.editRepeatGroup',
          label: trans('designer.elementRenderer.repeatGroupSettingsLabel', {
            groupName: exactGroup.name,
          }),
        },
        {
          args: [exactGroup.id],
          id: 'data.removeRepeatGroup',
        },
      ],
      execute,
    )
  }
  // 选中了区块的部分成员：直接给出所属区块的设置 / 解除入口，
  // 避免"选中单个成员点组合却没反应"的困惑
  const memberGroup = store.repeatGroup.getByElements(store.selection.ids)[0]
  if (memberGroup && store.selection.ids.length === 1) {
    return commandMenuItems(
      ctx.commands,
      [
        {
          args: [memberGroup.id],
          id: 'data.editRepeatGroup',
          label: trans('designer.elementRenderer.memberGroupSettingsLabel', {
            groupName: memberGroup.name,
          }),
        },
        {
          args: [memberGroup.id],
          id: 'data.removeRepeatGroup',
        },
      ],
      execute,
    )
  }
  return commandMenuItems(
    ctx.commands,
    ['data.createRepeat', 'data.createFollow', 'data.joinFollow'],
    execute,
  )
}

useKeyboardShortcuts(
  [
    { run: cancelEdit, shortcut: 'Escape' },
    { run: commitEdit, shortcut: 'Ctrl+Enter' },
  ],
  { enabled: editing, isolate: true, target: editHostRef },
)

watch(editing, (value) => {
  if (value) {
    startEdit()
  } else {
    saveEdit()
  }
})
</script>

<template>
  <div
    v-if="node.visible"
    :data-element-id="node.id"
    data-component="element-renderer"
    :data-draft-frame="isDraft && !pointElement"
    :data-interaction-disabled="!interactive"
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
      v-if="previewComponent && !editing"
      :node="node"
      :page="page"
      :px-per-mm="pxPerMm"
      :hovered="hovered"
      :selected="selected"
    />
    <div
      v-else-if="definition && !editing && (!isDraft || pointElement)"
      data-part="preview-placeholder"
      class="pointer-events-none absolute inset-0 outline outline-1 outline-dashed outline-ink/50 -outline-offset-1"
      aria-hidden="true"
    ></div>

    <div
      v-if="editing"
      ref="editHostRef"
      class="absolute inset-0"
      @pointerdown.stop
      @dblclick.stop
    >
      <inline-text-editor
        v-model="editText"
        :edit-point="editPoint"
        :element-id="node.id"
        :variable-text="definition?.inlineEditable?.variableText"
        :px-per-mm="pxPerMm"
        :style="editStyle"
        @leave="commitEdit"
      />
    </div>
    <div
      v-if="hovered && !pointElement && !selected"
      data-test-part="element-renderer__hover"
      class="pointer-events-none absolute outline outline-1 outline-accent/60 -outline-offset-1"
      :class="bem('element-renderer__hover')"
      :style="hoverBoxStyle"
    ></div>
  </div>
</template>

<style scoped>
[data-component='element-renderer'][data-interaction-disabled='true'],
[data-component='element-renderer'][data-interaction-disabled='true'] :deep(*) {
  pointer-events: none !important;
}

[data-component='element-renderer'][data-draft-frame='true']::after {
  position: absolute;
  z-index: 1;
  inset: 0;
  content: '';
  pointer-events: none;
  outline: 1px dashed var(--color-accent);
  outline-offset: -1px;
}
</style>
