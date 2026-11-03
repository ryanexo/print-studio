/**
 * 线条元素：在元素框的水平中线上绘制，旋转元素即可得到任意方向线条。
 * 元素高度只作为拾取区域，不参与视觉。
 */

import { defineElement } from '@/core/element-registry'
import { dashArrayFor } from '@/core/render/dash'
import type { InspectorSection } from '@/core/types'
import LinePreview from '../previews/line-preview.vue'

interface LineProps {
  color: string
  strokeWidth: number
  dash: string
}

const inspectorSections: InspectorSection[] = [
  {
    title: '线条',
    fields: [
      { key: 'color', label: '颜色', type: 'color' },
      { key: 'strokeWidth', label: '线宽', type: 'number', min: 0.1, max: 10, step: 0.1, unit: 'mm' },
      { key: 'dash', label: '线型', type: 'select', options: [{ label: '实线', value: 'solid' }, { label: '虚线', value: 'dashed' }, { label: '点线', value: 'dotted' }] },
    ],
  },
]

export const lineElement = defineElement({
  type: 'line',
  label: '线条',
  icon: 'line',
  order: 40,
  shortcut: 'l',
  defaultSize: { width: 80, height: 2 },
  createProps: () => ({
    color: '#333333',
    strokeWidth: 0.4,
    dash: 'solid',
  }),
  inspectorSections,
  previewComponent: LinePreview,
  toHtml(ctx) {
    const props = ctx.props as unknown as LineProps
    const dash = dashArrayFor(props.dash)
    const dashAttr = dash.length === 0 ? '' : ` stroke-dasharray="${dash.join(' ')}"`
    return [
      `<svg xmlns="http://www.w3.org/2000/svg" style="width:100%;height:100%;display:block;overflow:visible" viewBox="0 0 ${ctx.node.width} ${ctx.node.height}" preserveAspectRatio="none">`,
      `<line x1="0" y1="${ctx.node.height / 2}" x2="${ctx.node.width}" y2="${ctx.node.height / 2}" stroke="${props.color}" stroke-width="${props.strokeWidth}"${dashAttr} />`,
      '</svg>',
    ].join('')
  },
  toPdf(ctx) {
    const props = ctx.props as unknown as LineProps
    const y = ctx.node.y + ctx.node.height / 2
    ctx.draw.line(ctx.node.x, y, ctx.node.x + ctx.node.width, y, {
      color: props.color,
      widthMm: props.strokeWidth,
      dashMm: dashArrayFor(props.dash),
    })
  },
})
