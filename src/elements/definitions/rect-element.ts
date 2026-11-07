import type { InspectorSection } from '@/core/types'
/**
 * 矩形元素：填充 / 描边 / 圆角 / 虚线。
 */

import { defineElement } from '@/core/element-registry'
import { dashArrayFor } from '@/core/render/dash'
import { trans } from '@/locales/runtime'

import type { ShapeProps } from '../shared/shape-props'

import { insetForStroke, shapeColorSections } from '../shared/shape-props'

interface RectProps extends ShapeProps {
  radius: number
}

const inspectorSections: InspectorSection[] = shapeColorSections([
  {
    key: 'radius',
    get label() {
      return trans('elements.rectElement.borderRadiusLabel')
    },
    max: 50,
    min: 0,
    step: 0.5,
    type: 'number',
    get unit() {
      return trans('elements.rectElement.distanceUnit')
    },
  },
])

export const rectElement = defineElement({
  createProps: () => {
    return {
      dash: 'solid',
      fill: 'transparent',
      radius: 0,
      stroke: '#333333',
      strokeWidth: 0.4,
    }
  },
  defaultSize: { height: 40, width: 60 },
  icon: 'rect',
  inspectorSections,
  get label() {
    return trans('elements.rectElement.displayName')
  },
  order: 20,
  shortcut: 'r',
  toHtml(ctx) {
    const props = ctx.props as unknown as RectProps
    const inset = insetForStroke(props)
    const width = Math.max(0, ctx.node.width - inset * 2)
    const height = Math.max(0, ctx.node.height - inset * 2)
    const fill =
      props.fill && props.fill !== 'transparent' ? props.fill : 'none'
    const stroke =
      props.stroke && props.stroke !== 'transparent' ? props.stroke : 'none'
    const dash = dashArrayFor(props.dash)
    const dashAttr =
      dash.length === 0 ? '' : ` stroke-dasharray="${dash.join(' ')}"`
    return [
      `<svg xmlns="http://www.w3.org/2000/svg" style="width:100%;height:100%;display:block" viewBox="0 0 ${ctx.node.width} ${ctx.node.height}" preserveAspectRatio="none">`,
      `<rect x="${inset}" y="${inset}" width="${width}" height="${height}" rx="${props.radius ?? 0}" fill="${fill}" stroke="${stroke}" stroke-width="${stroke === 'none' ? 0 : (props.strokeWidth ?? 0)}"${dashAttr} />`,
      '</svg>',
    ].join('')
  },
  toPdf(ctx) {
    const props = ctx.props as unknown as RectProps
    ctx.draw.rect(ctx.node.x, ctx.node.y, ctx.node.width, ctx.node.height, {
      dashMm: dashArrayFor(props.dash),
      fill: props.fill,
      radiusMm: props.radius ?? 0,
      stroke: props.stroke,
      strokeWidthMm: props.strokeWidth,
    })
  },
  type: 'rect',
  worker: { canExpand: () => true, html: true },
})
