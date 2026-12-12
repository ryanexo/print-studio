import type { ElementDefinition } from '../../core/element-registry'

import { isNoColor } from '../../core/render/color'
import { escapeHtml } from '../../core/render/html'
import { trans } from '../../locales/runtime'
import {
  getPenLayoutBounds,
  penPathData,
  penStrokeWidth,
  readPenPath,
} from '../pen/geometry'

/** 钢笔路径元素类型标识（type `pen-path`）。 */
export const PEN_ELEMENT_TYPE = 'pen-path'

/**
 * 创建钢笔路径元素定义：点驱动的贝塞尔曲线图形，几何真身是锚点序列
 * （props.anchors，路径局部视口坐标），支持闭合与填充；
 * 排版边界按曲线实际极值与描边计算（getLayoutBounds）。
 * 每次调用返回全新定义实例，供需要独立副本的装配场景使用。
 */
export function createPenElement(): ElementDefinition {
  return {
    createProps() {
      return {
        anchors: [],
        closed: false,
        fill: 'none',
        stroke: '#333333',
        strokeWidth: 0.4,
        viewHeight: 1,
        viewWidth: 1,
      }
    },
    defaultSize: { height: 20, width: 40 },
    getLayoutBounds: getPenLayoutBounds,
    getMinSize: () => {
      return { height: 0.1, width: 0.1 }
    },
    icon: 'rename',
    inspectorSections: [
      {
        fields: [
          {
            key: 'stroke',
            get label() {
              return trans('elements.penElement.stroke')
            },
            type: 'color',
          },
          {
            key: 'strokeWidth',
            get label() {
              return trans('elements.penElement.strokeWidth')
            },
            min: 0.1,
            step: 0.1,
            type: 'number',
            unit: 'mm',
          },
          {
            key: 'closed',
            get label() {
              return trans('elements.penElement.closed')
            },
            type: 'boolean',
          },
          {
            key: 'fill',
            get label() {
              return trans('elements.penElement.fill')
            },
            showIf: (props) => props.closed === true,
            type: 'color',
          },
        ],
        panel: { primary: ['stroke', 'strokeWidth'] },
        get title() {
          return trans('elements.penElement.path')
        },
      },
    ],
    get label() {
      return trans('elements.penElement.tool')
    },
    order: 45,
    shortcut: 'p',
    toHtml({ props }) {
      const path = readPenPath(props)
      const fill = path.closed ? String(props.fill ?? 'none') : 'none'
      return `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" viewBox="0 0 ${path.viewWidth} ${path.viewHeight}" preserveAspectRatio="none" style="overflow:visible"><path d="${penPathData(path.anchors, path.closed)}" fill="${escapeHtml(fill)}" stroke="${escapeHtml(props.stroke ?? '#333333')}" stroke-width="${penStrokeWidth(props)}" stroke-linecap="round" stroke-linejoin="round" /></svg>`
    },
    toolHints: {
      get create() {
        return trans('elements.penElement.help')
      },
      get edit() {
        return trans('elements.penElement.editHelp')
      },
    },
    toolOptions: ['stroke', 'strokeWidth'],
    toPdf({ draw, node, props }) {
      const path = readPenPath(props)
      const hasFill = path.closed && !isNoColor(props.fill)
      const hasStroke = !isNoColor(props.stroke)
      if (!path.anchors.length || (!hasFill && !hasStroke)) {
        return
      }
      const scaleX = node.width / path.viewWidth
      const scaleY = node.height / path.viewHeight
      const anchors = path.anchors.map((anchor) => {
        return {
          incoming: {
            x: node.x + anchor.incoming.x * scaleX,
            y: node.y + anchor.incoming.y * scaleY,
          },
          outgoing: {
            x: node.x + anchor.outgoing.x * scaleX,
            y: node.y + anchor.outgoing.y * scaleY,
          },
          point: {
            x: node.x + anchor.point.x * scaleX,
            y: node.y + anchor.point.y * scaleY,
          },
        }
      })
      draw.path(penPathData(anchors, path.closed), {
        fill: hasFill ? String(props.fill) : undefined,
        stroke: hasStroke ? String(props.stroke) : undefined,
        strokeWidthMm: penStrokeWidth(props) * Math.sqrt(scaleX * scaleY),
      })
    },
    type: PEN_ELEMENT_TYPE,
    useLayoutBoundsForSelection: true,
  }
}

/** 内置钢笔路径元素定义（type `pen-path`）。 */
export const penElement = createPenElement()
