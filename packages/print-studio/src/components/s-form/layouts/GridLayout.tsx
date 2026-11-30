import type { CSSProperties, PropType } from 'vue'

import { useElementSize } from '@vueuse/core'
import {
  cloneVNode,
  computed,
  defineComponent,
  isVNode,
  nextTick,
  ref,
} from 'vue'

import type {
  SFormGridItemLayout,
  SFormGridLayoutProps,
  SFormLayoutItem,
  SFormResponsiveColumns,
} from '../types'

import { useClassPrefix } from '../../../composables/use-class-prefix'
import { normalizeGap, resolveColumns, scrollFieldIntoView } from '../utils'
import CollapseToggle from './CollapseToggle'

interface GridPlacement {
  item: SFormLayoutItem
  /**
   * 0 起始行号（按列游标累计，正确处理 span / offset 换行）
   */
  row: number
  span: number
  /**
   * 0 起始起始列
   */
  start: number
}

/**
 * 内置 grid 布局。元素级 layoutConfig：{ span }（占据列数）、{ offset }（左侧空出列数，不回填）。
 * 定位样式直接合并到元素根节点（不包裹 div），保证 t-form__item 仍是布局根的直接子元素，
 * TDesign 才不会把每个字段误判为最后一项而丢失校验错误的预留空间。
 * 折叠区以 display:none 隐藏（元素保持挂载，校验不遗漏），reveal 时自动展开再滚动定位。
 */
export default defineComponent({
  name: 'SFormGridLayout',
  props: {
    collapsible: { default: true, type: Boolean },
    cols: {
      default: 1,
      type: [Number, Object] as PropType<number | SFormResponsiveColumns>,
    },
    expandText: {
      default: undefined,
      type: Array as unknown as PropType<[string, string] | undefined>,
    },
    gap: {
      default: undefined,
      type: [Number, String, Array] as PropType<SFormGridLayoutProps['gap']>,
    },
    items: { default: () => [], type: Array as PropType<SFormLayoutItem[]> },
    maxRows: { default: undefined, type: Number },
  },
  setup(props, { expose }) {
    const bem = useClassPrefix()
    const rootRef = ref<HTMLDivElement>()
    const { width } = useElementSize(rootRef)
    const expanded = ref(false)

    const cols = computed(() => resolveColumns(width.value, props.cols))

    const placements = computed<GridPlacement[]>(() => {
      const total = cols.value
      let cursor = 0
      let row = 0
      const list: GridPlacement[] = []
      for (const item of props.items) {
        if (!item.visible) {
          continue
        }
        const config = item.layoutConfig as SFormGridItemLayout | undefined
        const span = Math.min(Math.max(1, Math.trunc(config?.span ?? 1)), total)
        const offset = Math.max(0, Math.trunc(config?.offset ?? 0))
        // 当前行放不下 offset+span 时换行，换行后仍从行首计 offset
        if (cursor + offset + span > total) {
          row += 1
          cursor = 0
        }
        const clampedOffset = Math.min(offset, Math.max(0, total - span))
        const start = cursor + clampedOffset
        list.push({ item, row, span, start })
        cursor = start + span
      }
      return list
    })

    const hasMaxRows = computed(
      () => typeof props.maxRows === 'number' && props.maxRows > 0,
    )
    const collapsed = computed(() => hasMaxRows.value && !expanded.value)
    const overflowed = computed(() =>
      hasMaxRows.value
        ? placements.value.some((p) => p.row >= (props.maxRows ?? 0))
        : false,
    )
    // 溢出才显示切换按钮，展开后用于收起
    const showToggle = computed(() => overflowed.value && props.collapsible)

    function isHiddenByCollapse(placement: GridPlacement): boolean {
      return (
        collapsed.value &&
        hasMaxRows.value &&
        placement.row >= (props.maxRows ?? 0)
      )
    }

    function reveal(field: string): boolean {
      const placement = placements.value.find((p) => p.item.field === field)
      if (!placement) {
        return false
      }
      if (isHiddenByCollapse(placement)) {
        expanded.value = true
      }
      void nextTick(() => {
        scrollFieldIntoView(rootRef.value, field)
      })
      return true
    }

    expose({ reveal })

    return () => {
      const { columnGap, rowGap } = normalizeGap(props.gap)
      const containerStyle: CSSProperties = {
        columnGap,
        display: 'grid',
        gridTemplateColumns: `repeat(${cols.value}, minmax(0, 1fr))`,
        rowGap,
      }
      return (
        <div class={bem('s-form-grid')} ref={rootRef} style={containerStyle}>
          {placements.value.map((placement) => {
            const rendered = placement.item.render()
            if (!isVNode(rendered)) {
              return null
            }
            // 定位样式直接合并到字段/分组根节点，不包裹 div：
            // 包裹 div 会让每个 t-form__item 都成为父元素的唯一子项，
            // 被 TDesign 判定为最后一项而清零 margin-bottom，
            // 绝对定位的校验错误信息将失去预留展示空间
            const cellStyle: CSSProperties = {
              // 显式定位与游标计算一致，offset 产生的空位不被回填
              gridColumn: `${placement.start + 1} / span ${placement.span}`,
              gridRow: `${placement.row + 1}`,
            }
            // 仅在隐藏时声明 display；undefined 会覆盖嵌套布局根节点自身的 display
            if (isHiddenByCollapse(placement)) {
              cellStyle.display = 'none'
            }
            return cloneVNode(rendered, {
              key: placement.item.field,
              style: cellStyle,
            })
          })}
          {showToggle.value && (
            <div
              class={bem('s-form-grid__toggle')}
              style={{ gridColumn: '1 / -1' }}
            >
              <CollapseToggle
                collapsed={collapsed.value}
                onToggle={() => {
                  expanded.value = !expanded.value
                }}
                text={props.expandText}
              />
            </div>
          )}
        </div>
      )
    }
  },
})
