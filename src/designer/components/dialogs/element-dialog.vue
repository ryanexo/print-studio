<template>
  <teleport to="body">
    <div
      v-if="store.activeDialog.name === 'element' && node"
      class="fixed inset-0 z-[1050] flex items-center justify-center bg-black/60"
      @pointerdown.self="store.closeDialog()"
    >
      <div
        class="flex max-h-[86vh] w-[460px] flex-col overflow-hidden rounded-[3px] border border-edge bg-panel shadow-2xl"
      >
        <!-- 标题栏：元素图标 + 名称 + 类型 -->
        <div
          class="flex h-10 shrink-0 items-center gap-1.5 border-b border-edge px-3"
        >
          <icon
            :name="definition?.icon ?? 'dots'"
            class="h-4 w-4 text-accent"
          />
          <span
            class="max-w-[220px] truncate text-[12px] text-ink"
            :title="node.name"
          >
            {{ node.name }}
          </span>
          <span class="text-[10px] text-ink-dim/70">
            {{ definition?.label ?? node.type }}
          </span>
          <div class="flex-1"></div>
          <button
            class="text-ink-dim hover:text-ink"
            title="关闭（修改实时生效）"
            @click="store.closeDialog()"
          >
            <icon name="close" class="h-4 w-4" />
          </button>
        </div>

        <!-- 内容区：与侧栏同一套 Schema 驱动字段，修改即时写回文档 -->
        <div class="min-h-0 flex-1 overflow-y-auto">
          <section-title title="名称" />
          <div class="px-3 pb-2 pt-2">
            <input
              :value="node.name"
              type="text"
              class="field-input"
              placeholder="元素名称（图层面板显示）"
              @change="
                store.renameElement(
                  node.id,
                  ($event.target as HTMLInputElement).value,
                )
              "
            />
          </div>

          <section-title title="变换" />
          <div class="px-3 pb-2 pt-1">
            <inspector-field-panel
              :field="xField"
              :node="node"
              @commit="store.pushHistory()"
            />
            <inspector-field-panel
              :field="yField"
              :node="node"
              @commit="store.pushHistory()"
            />
            <inspector-field-panel
              :field="wField"
              :node="node"
              @commit="store.pushHistory()"
            />
            <inspector-field-panel
              :field="hField"
              :node="node"
              @commit="store.pushHistory()"
            />
            <inspector-field-panel
              v-if="!pointBased"
              :field="rotationField"
              :node="node"
              @commit="store.pushHistory()"
            />
            <inspector-field-panel
              :field="opacityField"
              :node="node"
              @commit="store.pushHistory()"
            />
            <p class="mt-1 text-[10px] text-ink-dim/70">
              坐标与尺寸单位：mm（相对页面）
            </p>
          </div>

          <template
            v-for="section in definition?.inspectorSections ?? []"
            :key="section.title"
          >
            <section-title :title="section.title" />
            <div class="px-3 pb-2 pt-1">
              <inspector-field-panel
                v-for="field in section.fields"
                :key="field.key"
                :field="field"
                :node="node"
                @commit="store.pushHistory()"
              />
            </div>
          </template>
        </div>

        <div
          class="flex shrink-0 items-center justify-between border-t border-edge px-4 py-2.5"
        >
          <span class="text-[10px] text-ink-dim/70">
            修改实时生效，可撤销（Ctrl+Z）
          </span>
          <button
            class="dialog-btn dialog-btn-primary"
            @click="store.closeDialog()"
          >
            关闭
          </button>
        </div>
      </div>
    </div>
  </teleport>
</template>

<script setup lang="ts">
import { computed, watch } from 'vue'

import type { ElementNode, InspectorField } from '@/core/types'

import { elementRegistry } from '@/core/element-registry'
import { useEditorStore } from '@/designer/stores/editor-store'

import Icon from '../../ui/icon.vue'
import SectionTitle from '../../ui/section-title.vue'
import InspectorFieldPanel from '../panels/inspector-field.vue'

/**
 * 元素弹窗设置：与右侧属性面板共用同一套 Schema 字段组件，
 * 面向喜欢在独立窗口集中调整单个元素属性 / 样式的场景。
 * 编辑直接写回选中节点（与侧栏一致），每项改动提交一条历史记录。
 */
const store = useEditorStore()

const node = computed<ElementNode | null>(() => {
  if (store.activeDialog.name !== 'element') {
    return null
  }
  return store.selectedNodes[0] ?? null
})

const definition = computed(() => {
  return node.value ? elementRegistry.get(node.value.type) : undefined
})

/** 点驱动元素（线等）方向由顶点表达，无旋转概念 */
const pointBased = computed(() => {
  return Boolean(definition.value?.pointBased)
})

// 选中元素被删除 / 取消选择时自动关闭，避免悬空编辑
watch(node, (value) => {
  if (!value && store.activeDialog.name === 'element') {
    store.closeDialog()
  }
})

/** 变换属性（ElementNode 公共字段）伪装成 InspectorField，复用同一套字段编辑组件 */
function transformField(
  key: keyof ElementNode & string,
  label: string,
  extra: Partial<InspectorField> = {},
): InspectorField {
  return { key, label, type: 'number', ...extra }
}

const xField = transformField('x', 'X', { step: 0.5, unit: 'mm' })
const yField = transformField('y', 'Y', { step: 0.5, unit: 'mm' })
const wField = transformField('width', '宽', { min: 1, step: 0.5, unit: 'mm' })
const hField = transformField('height', '高', { min: 1, step: 0.5, unit: 'mm' })
const rotationField = transformField('rotation', '旋转', { step: 1, unit: '°' })
const opacityField = transformField('opacity', '不透明度', {
  max: 1,
  min: 0,
  step: 0.05,
})
</script>

<style scoped>
.field-input {
  width: 100%;
  border-radius: 3px;
  border: 1px solid var(--color-edge);
  background: var(--color-panel-3);
  padding: 4px 8px;
  font-size: 11px;
  color: var(--color-ink);
  outline: none;
}

.field-input:focus {
  border-color: var(--color-accent);
}

.dialog-btn {
  border-radius: 4px;
  border: 1px solid var(--color-edge);
  background: var(--color-panel-3);
  padding: 4px 14px;
  font-size: 12px;
  color: var(--color-ink);
}

.dialog-btn:hover {
  border-color: var(--color-accent);
}

.dialog-btn-primary {
  background: var(--color-accent);
  border-color: var(--color-accent);
  color: #fff;
}
</style>
