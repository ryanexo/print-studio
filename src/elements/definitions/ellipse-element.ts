import type { InspectorSection } from '@/core/types'
/**
 * 椭圆元素：填充 / 描边 / 虚线。
 */

import { defineElement } from '@/core/element-registry'
import { dashArrayFor } from '@/core/render/dash'
import { trans } from '@/locales/runtime'

import type { ShapeProps } from '../shared/shape-props'

import { insetForStroke, shapeColorSections } from '../shared/shape-props'

const inspectorSections: InspectorSection[] = shapeColorSections()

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
    const inset = insetForStroke(props)
    const rx = Math.max(0, ctx.node.width / 2 - inset)
    const ry = Math.max(0, ctx.node.height / 2 - inset)
    const fill =
      props.fill && props.fill !== 'transparent' ? props.fill : 'none'
    const stroke =
      props.stroke && props.stroke !== 'transparent' ? props.stroke : 'none'
    const dash = dashArrayFor(props.dash)
    const dashAttr =
      dash.length === 0 ? '' : ` stroke-dasharray="${dash.join(' ')}"`
    return [
      `<svg xmlns="http://www.w3.org/2000/svg" style="width:100%;height:100%;display:block" viewBox="0 0 ${ctx.node.width} ${ctx.node.height}" preserveAspectRatio="none">`,
      `<ellipse cx="${ctx.node.width / 2}" cy="${ctx.node.height / 2}" rx="${rx}" ry="${ry}" fill="${fill}" stroke="${stroke}" stroke-width="${stroke === 'none' ? 0 : (props.strokeWidth ?? 0)}"${dashAttr} />`,
      '</svg>',
    ].join('')
  },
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
