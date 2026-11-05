<script setup lang="ts">
import { computed } from 'vue'

import type { ElementNode } from '@/core/types'

import { elementRegistry } from '@/core/element-registry'
import { useEditorContext } from '@/designer/context/editor-context'

import AlignGrid from '../../ui/align-grid.vue'
import IconButton from '../../ui/icon-button.vue'
import Icon from '../../ui/icon.vue'
import SectionTitle from '../../ui/section-title.vue'
import InspectorFieldPanel from './inspector-field.vue'
import { transformFieldsFor } from './transform-fields'

const store = useEditorContext().store()

function round(value: number): number {
  return Math.round(value * 100) / 100
}

const firstSelected = computed<ElementNode | null>(function () {
  return store.selection.primary
})

const definition = computed(function () {
  return firstSelected.value
    ? elementRegistry.get(firstSelected.value.type)
    : undefined
})

/** 变换字段按元素几何形态选择：常规宽/高/旋转，点驱动长度/旋转 */
const transformFields = computed(function () {
  return transformFieldsFor(definition.value)
})

/** 单选时的所属区块：选中集恰好构成区块，或该元素是某区块的成员 */
const inspectorGroup = computed(function () {
  if (store.repeatGroup.selected) {
    return store.repeatGroup.selected
  }
  return firstSelected.value
    ? (store.repeatGroup.findByElement(firstSelected.value.id) ?? null)
    : null
})
</script>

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
            :value="store.document.data.name"
            type="text"
            class="w-full rounded-sm border border-edge bg-panel-3 px-1.5 py-1 text-ink outline-none focus:border-accent"
            @change="
              store.document.rename(($event.target as HTMLInputElement).value)
            "
          />
        </div>
        <div class="flex items-center gap-2 py-0.5 text-[11px]">
          <label class="w-[68px] shrink-0 text-right text-ink-dim">页面</label>
          <span>{{ store.document.data.pages.length }} 页</span>
        </div>
        <div class="flex items-center gap-2 py-0.5 text-[11px]">
          <label class="w-[68px] shrink-0 text-right text-ink-dim">
            当前页
          </label>
          <span>
            {{ store.page.active?.name }}（{{
              round(store.page.active?.width ?? 0)
            }}
            × {{ round(store.page.active?.height ?? 0) }} mm）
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
    <template v-else-if="store.selection.nodes.length > 1">
      <!-- 选中集恰好构成循环区块：优先显示区块管理 -->
      <template v-if="store.repeatGroup.selected">
        <section-title title="循环区块" />
        <div class="px-3 pb-2">
          <div
            class="mb-1.5 rounded-sm bg-accent/10 px-2 py-1.5 text-[11px] leading-5 text-accent/90"
          >
            <p class="truncate font-medium">
              {{ store.repeatGroup.selected.name }}
            </p>
            <p class="truncate font-mono text-[10px] opacity-80">
              ← {{ store.repeatGroup.selected.collection || '未绑定数组' }}（{{
                store.repeatGroup.selected.elementIds.length
              }}
              个成员）
            </p>
          </div>
          <div class="flex gap-1 pb-1">
            <icon-button
              icon="loop"
              label="区块设置"
              @click="
                store.ui.openDialog(
                  'repeat',
                  undefined,
                  store.repeatGroup.selected?.id,
                )
              "
            />
            <icon-button
              icon="close"
              label="解除区块"
              @click="
                store.repeatGroup.remove(store.repeatGroup.selected?.id ?? '')
              "
            />
          </div>
        </div>
      </template>
      <section-title title="多选" />
      <div class="px-3 pb-2 text-[11px] text-ink-dim">
        已选择 {{ store.selection.nodes.length }} 个元素，可整体移动 / 缩放
      </div>
      <section-title title="对齐（相对选区）" />
      <align-grid />
      <section-title title="分布" />
      <div class="flex gap-1 px-3 pb-3">
        <icon-button
          icon="dist-h"
          label="水平分布"
          @click="store.element.distribute('h')"
        />
        <icon-button
          icon="dist-v"
          label="垂直分布"
          @click="store.element.distribute('v')"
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
          @click="store.ui.openDialog('element')"
        >
          <icon name="sliders" class="h-3 w-3" />
          弹窗设置
        </button>
      </section-title>
      <div class="px-3 pb-2">
        <div class="flex flex-col">
          <inspector-field-panel
            v-for="field in transformFields"
            :key="field.key"
            :field="field"
            :node="firstSelected"
            @commit="store.history.commit()"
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
                v-if="!store.repeatGroup.selected"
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
              @click="
                store.ui.openDialog('repeat', undefined, inspectorGroup.id)
              "
            />
            <icon-button
              icon="close"
              label="解除区块"
              @click="store.repeatGroup.remove(inspectorGroup.id)"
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
            @commit="store.history.commit()"
          />
        </div>
      </template>
    </template>
  </aside>
</template>
