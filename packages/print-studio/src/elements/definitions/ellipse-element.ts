import type { InspectorSection } from '../../core/types'
/**
 * 椭圆元素：填充 / 描边 / 虚线。
 */
import type { ShapeProps } from '../shared/shape-props'

import { defineElement } from '../../core/element-registry'
import { dashArrayFor } from '../../core/render/dash'
import { styleToString } from '../../core/render/html'
import { trans } from '../../locales/runtime'
import { rectStyle } from '../shared/rect-style'
import { shapeColorSections } from '../shared/shape-props'

const inspectorSections: InspectorSection[] = shapeColorSections()

/**
 * 椭圆元素定义（type `ellipse`）：填充 / 描边 / 虚线边框。
 * HTML 端输出圆角 div，PDF 端绘制矢量椭圆，两端同参渲染。
 */
export const ellipseElement = defineElement({
  createProps: () => {
    return {
      dash: 'solid',
      fill: 'transparent',
      stroke: '#333333',
      strokeWidth: 0.4,
    }
  },
  defaultSize: { height: 40, width: 40 },
  icon: 'ellipse',
  inspectorSections,
  get label() {
    return trans('elements.ellipseElement.displayName')
  },
  order: 30,
  shortcut: 'e',
  toHtml(ctx) {
    const props = ctx.props as unknown as ShapeProps
    const style = { ...rectStyle(props, 1, 'mm'), borderRadius: '50%' }
    return `<div style="${styleToString(style)}"></div>`
  },
  toolOptions: ['fill', 'stroke', 'strokeWidth', 'dash'],
  toPdf(ctx) {
    const props = ctx.props as unknown as ShapeProps
    ctx.draw.ellipse(ctx.node.x, ctx.node.y, ctx.node.width, ctx.node.height, {
      dashMm: dashArrayFor(props.dash),
      fill: props.fill,
      stroke: props.stroke,
      strokeWidthMm: props.strokeWidth,
    })
  },
  type: 'ellipse',
  worker: { canExpand: () => true, html: true },
})
