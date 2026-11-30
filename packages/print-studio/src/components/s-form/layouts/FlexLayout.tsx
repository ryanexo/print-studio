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
  SFormFlexItemLayout,
  SFormFlexLayoutProps,
  SFormLayoutItem,
  SFormResponsiveColumns,
} from '../types'

import { useClassPrefix } from '../../../composables/use-class-prefix'
import {
  gapToPx,
  normalizeGap,
  resolveColumns,
  scrollFieldIntoView,
  toCssSize,
} from '../utils'
import CollapseToggle from './CollapseToggle'

/**
 * 换行判断的浮点容差：span / cols 产生的无限小数（如 1/3）累加后可能略大于 1，
 * 容差避免等宽满行被误判为放不下而额外换行
 */
const ROW_WRAP_EPSILON = 1e-6

/**
 * 与 CSS grid 等价的列宽换算：轨道总宽 = 100% - (cols-1)*gap，
 * span N 列宽 = 轨道总宽 * N/cols + (N-1)*gap。calc 保证 gap 任意单位下都精确对齐列边界。
 * gap 为已归一的 CSS 尺寸字符串（如 '16px'）。
 */
function spanToWidthCalc(span: number, cols: number, gap: string): string {
  if (cols <= 1) {
    return '100%'
  }
  return `calc((100% - ${(cols - 1) * gapNumber(gap)}px) * ${span / cols} + ${(span - 1) * gapNumber(gap)}px)`
}

/**
 * offset N 列的 margin-left：N 个完整列位（含位间 gap）
 */
function offsetToMarginCalc(offset: number, cols: number, gap: string): string {
  if (offset <= 0) {
    return ''
  }
  if (cols <= 1) {
    return '100%'
  }
  return `calc((100% - ${(cols - 1) * gapNumber(gap)}px) * ${offset / cols} + ${offset * gapNumber(gap)}px)`
}

/**
 * calc 表达式直接用数值参与运算，避免字符串乘法歧义
 */
function gapNumber(gap: string): number {
  return Number.parseFloat(gap) || 0
}

/**
 * 把元素宽度归一为「占容器宽度的比例」（仅用于换行模拟估算行数，不影响实际样式）：
 * 数字 → px / 容器宽；'50%' → 0.5；'calc(...)' → -1（按整行保守处理）
 */
function normalizeWidthRatio(
  width: number | string,
  containerWidth: number,
): number {
  if (typeof width === 'number') {
    return containerWidth > 0 ? width / containerWidth : -1
  }
  if (width.endsWith('%')) {
    return Number.parseFloat(width) / 100
  }
  if (width.startsWith('calc')) {
    return -1
  }
  const px = Number.parseFloat(width)
  if (!Number.isNaN(px)) {
    return containerWidth > 0 ? px / containerWidth : -1
  }
  return -1
}

/**
 * 单个元素的布局解析结果
 */
interface FlexPlacement {
  item: SFormLayoutItem
  /**
   * 实际渲染的 margin-left（CSS 值），空串表示无
   */
  marginLeft: string
  /**
   * 左侧空位占比（换行模拟用）
   */
  offsetRatio: number
  /**
   * 占容器宽度比例（换行模拟用）
   */
  ratio: number
  /**
   * 0 起始行号（换行模拟结果）
   */
  row: number
  /**
   * 实际渲染宽度（CSS 值）
   */
  width: string
}

/**
 * 内置 flex 布局：行方向、自动换行、整体左对齐、行内顶对齐（均不可配置）。
 * 元素级 layoutConfig：{ span, offset, width, minWidth, maxWidth }；宽度解析优先级 width > span > itemWidth > 默认 1 列。
 * 宽度样式直接合并到元素根节点（不包裹 div），保证 t-form__item 仍是布局根的直接子元素，
 * TDesign 才不会把每个字段误判为最后一项而丢失校验错误的预留空间。
 * 折叠区以 display:none 隐藏（元素保持挂载，校验不遗漏），reveal 时自动展开再滚动定位。
 */
export default defineComponent({
  name: 'SFormFlexLayout',
  props: {
    collapsible: { default: true, type: Boolean },
    /**
     * 逻辑列数（span / offset 的换算基准），固定值或按容器宽度断点响应，默认 1
     */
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
      type: [Number, String, Array] as PropType<SFormFlexLayoutProps['gap']>,
    },
    items: { default: () => [], type: Array as PropType<SFormLayoutItem[]> },
    /**
     * 元素默认宽度（元素未声明 width / span 时使用）
     */
    itemWidth: {
      default: undefined,
      type: [Number, String] as PropType<number | string | undefined>,
    },
    maxRows: { default: undefined, type: Number },
  },
  setup(props, { expose }) {
    const bem = useClassPrefix()
    const rootRef = ref<HTMLDivElement>()
    const { width } = useElementSize(rootRef)
    const expanded = ref(false)

    const cols = computed(() => resolveColumns(width.value, props.cols))

    const placements = computed<FlexPlacement[]>(() => {
      const total = cols.value
      const containerWidth = width.value
      const gapPx = gapToPx(props.gap)
      // calc 换算用的水平 gap 字符串（统一归一为 px 参与 grid 等价公式）
      const gapStr = `${gapPx}px`
      let cursor = 0
      let row = 0
      const list: FlexPlacement[] = []
      for (const item of props.items) {
        if (!item.visible) {
          continue
        }
        const config = item.layoutConfig as SFormFlexItemLayout | undefined
        const span = Math.max(1, Math.trunc(config?.span ?? 1))
        const offset = Math.max(0, Math.trunc(config?.offset ?? 0))

        // 宽度解析优先级：width > span 换算 > itemWidth > 默认 1 列
        let widthValue: string
        let ratio: number
        if (config?.width != null) {
          widthValue = toCssSize(config.width)
          ratio = normalizeWidthRatio(config.width, containerWidth)
        } else if (config?.span != null) {
          widthValue = spanToWidthCalc(span, total, gapStr)
          ratio = span / total
        } else if (props.itemWidth != null) {
          widthValue = toCssSize(props.itemWidth)
          ratio = normalizeWidthRatio(props.itemWidth, containerWidth)
        } else {
          widthValue = spanToWidthCalc(1, total, gapStr)
          ratio = 1 / total
        }
        if (ratio <= 0 || ratio > 1) {
          ratio = 1
        }
        const offsetRatio = offset / total

        // 当前行放不下（含 offset）则换行，换行后从行首重计 offset
        if (cursor + offsetRatio + ratio > 1 + ROW_WRAP_EPSILON) {
          row += 1
          cursor = 0
        }
        list.push({
          item,
          marginLeft:
            offset > 0 ? offsetToMarginCalc(offset, total, gapStr) : '',
          offsetRatio,
          ratio,
          row,
          width: widthValue,
        })
        cursor += offsetRatio + ratio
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

    function isHiddenByCollapse(placement: FlexPlacement): boolean {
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
        alignItems: 'flex-start',
        columnGap,
        display: 'flex',
        flexWrap: 'wrap',
        justifyContent: 'flex-start',
        rowGap,
      }
      return (
        <div class={bem('s-form-flex')} ref={rootRef} style={containerStyle}>
          {placements.value.map((placement) => {
            const config = placement.item.layoutConfig as
              SFormFlexItemLayout | undefined
            const rendered = placement.item.render()
            if (!isVNode(rendered)) {
              return null
            }
            // 宽度样式直接合并到字段/分组根节点，不包裹 div（理由同 GridLayout）
            // 未生效的样式不声明键位，避免 undefined 覆盖字段自带样式
            const cellStyle: CSSProperties = { width: placement.width }
            if (placement.marginLeft) {
              cellStyle.marginLeft = placement.marginLeft
            }
            if (config?.minWidth != null) {
              cellStyle.minWidth = toCssSize(config.minWidth)
            }
            if (config?.maxWidth != null) {
              cellStyle.maxWidth = toCssSize(config.maxWidth)
            }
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
              class={bem('s-form-flex__toggle')}
              style={{ flexBasis: '100%' }}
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
