<template>
  <aside
    class="flex w-full shrink-0 flex-col overflow-y-auto border-l border-edge bg-panel"
  >
    <!-- 未选中：文档信息 -->
    <template v-if="!firstSelected">
      <section-title title="文档" />
      <div class="px-3 pb-3">
        <div class="flex items-center gap-2 py-0.5">
          <label class="w-[68px] shrink-0 text-right text-[11px] text-ink-dim">
            名称
          </label>
          <input
            :value="store.document.name"
            type="text"
            class="w-full rounded-sm border border-edge bg-panel-3 px-1.5 py-1 text-ink outline-none focus:border-accent"
            @change="
              store.renameDocument(($event.target as HTMLInputElement).value)
            "
          />
        </div>
        <div class="flex items-center gap-2 py-0.5 text-[11px]">
          <label class="w-[68px] shrink-0 text-right text-ink-dim">页面</label>
          <span>{{ store.document.pages.length }} 页</span>
        </div>
        <div class="flex items-center gap-2 py-0.5 text-[11px]">
          <label class="w-[68px] shrink-0 text-right text-ink-dim">
            当前页
          </label>
          <span>
            {{ store.activePage?.name }}（{{
              round(store.activePage?.width ?? 0)
            }}
            × {{ round(store.activePage?.height ?? 0) }} mm）
          </span>
        </div>
      </div>
      <section-title title="提示" />
      <div class="px-3 pb-4 text-[11px] leading-5 text-ink-dim">
        <p>· 从左侧工具栏选择元素后在画布拖拽绘制</p>
        <p>· 空格 / 抓手工具 (H) / 中键拖拽平移画布，Ctrl + 滚轮缩放</p>
        <p>· 从标尺拖出参考线，拖出页面即删除</p>
        <p>· 选中元素后此处显示其全部属性，也可用「弹窗设置」打开独立窗口</p>
      </div>
    </template>

    <!-- 多选 -->
    <template v-else-if="store.selectedNodes.length > 1">
      <!-- 选中集恰好构成循环区块：优先显示区块管理 -->
      <template v-if="store.selectionGroup">
        <section-title title="循环区块" />
        <div class="px-3 pb-2">
          <div
            class="mb-1.5 rounded-sm bg-accent/10 px-2 py-1.5 text-[11px] leading-5 text-accent/90"
          >
            <p class="truncate font-medium">{{ store.selectionGroup.name }}</p>
            <p class="truncate font-mono text-[10px] opacity-80">
              ← {{ store.selectionGroup.collection || '未绑定数组' }}（{{
                store.selectionGroup.elementIds.length
              }}
              个成员）
            </p>
          </div>
          <div class="flex gap-1 pb-1">
            <icon-button
              icon="loop"
              label="区块设置"
              @click="
                store.openDialog('repeat', undefined, store.selectionGroup?.id)
              "
            />
            <icon-button
              icon="close"
              label="解除区块"
              @click="store.removeRepeatGroup(store.selectionGroup?.id ?? '')"
            />
          </div>
        </div>
      </template>
      <section-title title="多选" />
      <div class="px-3 pb-2 text-[11px] text-ink-dim">
        已选择 {{ store.selectedNodes.length }} 个元素，可整体移动 / 缩放
      </div>
      <section-title title="对齐（相对选区）" />
      <align-grid />
      <section-title title="分布" />
      <div class="flex gap-1 px-3 pb-3">
        <icon-button
          icon="dist-h"
          label="水平分布"
          @click="store.distributeSelection('h')"
        />
        <icon-button
          icon="dist-v"
          label="垂直分布"
          @click="store.distributeSelection('v')"
        />
      </div>
    </template>

    <!-- 单选：变换 + 类型专属属性（Schema 驱动） -->
    <template v-else>
      <section-title title="变换">
        <button
          type="button"
          class="flex items-center gap-1 rounded-sm px-1 py-0.5 text-[10px] normal-case tracking-normal text-accent hover:bg-panel-3"
          title="在独立弹窗中集中设置该元素的属性与样式"
          @click="store.openDialog('element')"
        >
          <icon name="sliders" class="h-3 w-3" />
          弹窗设置
        </button>
      </section-title>
      <div class="px-3 pb-2">
        <div class="flex flex-col">
          <inspector-field-panel
            :field="xField"
            :node="firstSelected"
            @commit="store.pushHistory()"
          />
          <inspector-field-panel
            :field="yField"
            :node="firstSelected"
            @commit="store.pushHistory()"
          />
          <inspector-field-panel
            :field="wField"
            :node="firstSelected"
            @commit="store.pushHistory()"
          />
          <inspector-field-panel
            :field="hField"
            :node="firstSelected"
            @commit="store.pushHistory()"
          />
          <!-- 点驱动元素（线等）方向由顶点表达，无旋转概念 -->
          <inspector-field-panel
            v-if="!firstPointBased"
            :field="rotationField"
            :node="firstSelected"
            @commit="store.pushHistory()"
          />
          <inspector-field-panel
            :field="opacityField"
            :node="firstSelected"
            @commit="store.pushHistory()"
          />
        </div>
        <p class="mt-1 text-[10px] text-ink-dim/70">
          坐标与尺寸单位：mm（相对页面）
        </p>
      </div>

      <section-title title="对齐（相对页面）" />
      <align-grid class="pb-1" />

      <!-- 选中集构成区块，或单元素属于某区块：显示所属区块入口 -->
      <template v-if="inspectorGroup">
        <section-title title="循环区块" />
        <div class="px-3 pb-2">
          <div
            class="mb-1.5 rounded-sm bg-accent/10 px-2 py-1.5 text-[11px] leading-5 text-accent/90"
          >
            <p class="truncate font-medium">
              {{ inspectorGroup.name }}
              <span
                v-if="!store.selectionGroup"
                class="ml-1 font-normal opacity-70"
              >
                （当前元素为成员之一）
              </span>
            </p>
            <p class="truncate font-mono text-[10px] opacity-80">
              ← {{ inspectorGroup.collection || '未绑定数组' }}
            </p>
          </div>
          <div class="flex gap-1">
            <icon-button
              icon="loop"
              label="区块设置"
              @click="store.openDialog('repeat', undefined, inspectorGroup.id)"
            />
            <icon-button
              icon="close"
              label="解除区块"
              @click="store.removeRepeatGroup(inspectorGroup.id)"
            />
          </div>
        </div>
      </template>

      <template
        v-for="section in definition?.inspectorSections ?? []"
        :key="section.title"
      >
        <section-title :title="section.title" />
        <div class="px-3 pb-2">
          <inspector-field-panel
            v-for="field in section.fields"
            :key="field.key"
            :field="field"
            :node="firstSelected"
            @commit="store.pushHistory()"
          />
        </div>
      </template>
    </template>
  </aside>
</template>

<script setup lang="ts">
import { computed } from 'vue'

import type { ElementNode, InspectorField } from '@/core/types'

import { elementRegistry } from '@/core/element-registry'
import { useEditorStore } from '@/designer/stores/editor-store'

import AlignGrid from '../../ui/align-grid.vue'
import IconButton from '../../ui/icon-button.vue'
import Icon from '../../ui/icon.vue'
import SectionTitle from '../../ui/section-title.vue'
import InspectorFieldPanel from './inspector-field.vue'

const store = useEditorStore()

function round(value: number): number {
  return Math.round(value * 100) / 100
}

const firstSelected = computed<ElementNode | null>(
  () => store.selectedNodes[0] ?? null,
)

const definition = computed(() => {
  return firstSelected.value
    ? elementRegistry.get(firstSelected.value.type)
    : undefined
})

/** 首个选中元素是否为点驱动（线等）：决定变换面板是否显示旋转字段 */
const firstPointBased = computed(() => {
  return Boolean(definition.value?.pointBased)
})

/** 单选时的所属区块：选中集恰好构成区块，或该元素是某区块的成员 */
const inspectorGroup = computed(() => {
  if (store.selectionGroup) {
    return store.selectionGroup
  }
  return firstSelected.value
    ? (store.findGroupByElementId(firstSelected.value.id) ?? null)
    : null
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
