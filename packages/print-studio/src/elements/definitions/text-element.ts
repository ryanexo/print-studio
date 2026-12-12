import type { InspectorSection } from '../../core/types'
/**
 * 文本元素定义。字号单位为磅（pt），内边距单位为毫米（mm）。
 */
import type { TextProps } from '../shared/text-style'

import { defineElement } from '../../core/element-registry'
import { isNoColor } from '../../core/render/color'
import { escapeHtml, styleToString } from '../../core/render/html'
import { FONT_FAMILIES } from '../../core/render/text-layout'
import { trans } from '../../locales/runtime'
import {
  horizontalAlignOptions,
  verticalAlignOptions,
} from '../shared/alignment-options'
import { FONT_SIZE_PRESETS } from '../shared/font-size-presets'
import {
  buildTextStyle,
  measureTextHeightMm,
  resolveTextContentOffset,
} from '../shared/text-style'
import { textWrapField } from '../shared/text-wrap-option'

const weightOptions = [
  {
    get label() {
      return trans('elements.textElement.lightWeightOption')
    },
    value: '300',
  },
  {
    get label() {
      return trans('elements.textElement.normalWeightOption')
    },
    value: '400',
  },
  {
    get label() {
      return trans('elements.textElement.mediumWeightOption')
    },
    value: '500',
  },
  {
    get label() {
      return trans('elements.textElement.semiboldWeightOption')
    },
    value: '600',
  },
  {
    get label() {
      return trans('elements.textElement.boldWeightOption')
    },
    value: '700',
  },
  {
    get label() {
      return trans('elements.textElement.blackWeightOption')
    },
    value: '900',
  },
]

/**
 * 文本元素属性面板 Schema：内容、字体（族 / 号 / 重 / 斜体 / 字距 / 行高）、
 * 对齐与颜色、布局（内边距 / 自动高度）四个区块。
 */
export const inspectorSections: InspectorSection[] = [
  {
    fields: [
      {
        binding: { appendable: true },
        key: 'text',
        get label() {
          return trans('elements.textElement.contentLabel')
        },
        get placeholder() {
          return trans('elements.textElement.contentPlaceholder')
        },
        type: 'textarea',
      },
    ],
    panel: {
      primary: ['text'],
      get title() {
        return trans('designer.controlPanel.textContent')
      },
    },
    get title() {
      return trans('elements.textElement.textSection')
    },
  },
  {
    fields: [
      {
        batchEditable: true,
        key: 'fontFamily',
        get label() {
          return trans('elements.textElement.fontFamilyLabel')
        },
        options: FONT_FAMILIES,
        toolLabel: 'tooltip',
        type: 'select',
      },
      {
        batchEditable: true,
        key: 'fontSize',
        get label() {
          return trans('elements.textElement.fontSizeLabel')
        },
        max: 300,
        min: 4,
        numberPresets: FONT_SIZE_PRESETS,
        step: 0.5,
        toolLabel: 'hidden',
        type: 'number',
        get unit() {
          return trans('elements.textElement.fontSizeUnit')
        },
      },
      {
        batchEditable: true,
        key: 'fontWeight',
        get label() {
          return trans('elements.textElement.fontWeightLabel')
        },
        options: weightOptions,
        panelToggle: {
          active: ['700', '900'],
          icon: 'bold',
          get label() {
            return trans('designer.controlPanel.bold')
          },
          off: '400',
          on: '700',
        },
        toolLabel: 'tooltip',
        type: 'select',
      },
      {
        batchEditable: true,
        key: 'fontStyle',
        get label() {
          return trans('elements.textElement.italicLabel')
        },
        options: [
          {
            get label() {
              return trans('elements.textElement.normalStyleOption')
            },
            value: 'normal',
          },
          {
            get label() {
              return trans('elements.textElement.italicLabel')
            },
            value: 'italic',
          },
        ],
        panelToggle: {
          active: ['italic'],
          icon: 'italic',
          get label() {
            return trans('elements.textElement.italicLabel')
          },
          off: 'normal',
          on: 'italic',
        },
        type: 'select',
      },
      {
        advanced: true,
        batchEditable: true,
        controlProps: { 'data-control-width': 'compact-number' },
        key: 'letterSpacing',
        get label() {
          return trans('elements.textElement.letterSpacingLabel')
        },
        max: 50,
        min: -10,
        step: 0.5,
        type: 'number',
        get unit() {
          return trans('elements.textElement.fontSizeUnit')
        },
      },
      {
        advanced: true,
        batchEditable: true,
        key: 'lineHeight',
        get label() {
          return trans('elements.textElement.lineHeightLabel')
        },
        max: 4,
        min: 0.8,
        step: 0.05,
        type: 'number',
      },
    ],
    panel: {
      columns: 3,
      primary: ['fontSize', 'lineHeight', 'fontWeight', 'fontStyle'],
      get title() {
        return trans('designer.controlPanel.typography')
      },
    },
    get title() {
      return trans('elements.textElement.fontFamilyLabel')
    },
  },
  {
    fields: [
      {
        batchEditable: true,
        key: 'textAlign',
        get label() {
          return trans('elements.textElement.horizontalAlignLabel')
        },
        get options() {
          return horizontalAlignOptions(true)
        },
        type: 'iconChoice',
      },
      {
        batchEditable: true,
        key: 'verticalAlign',
        get label() {
          return trans('elements.textElement.verticalAlignLabel')
        },
        get options() {
          return verticalAlignOptions()
        },
        type: 'iconChoice',
      },
      {
        batchEditable: true,
        key: 'color',
        get label() {
          return trans('elements.textElement.textColorLabel')
        },
        type: 'color',
      },
      {
        batchEditable: true,
        key: 'background',
        get label() {
          return trans('elements.textElement.backgroundColorLabel')
        },
        type: 'color',
      },
      {
        advanced: true,
        batchEditable: true,
        key: 'textDecoration',
        get label() {
          return trans('elements.textElement.decorationLabel')
        },
        options: [
          {
            get label() {
              return trans('elements.textElement.noDecorationOption')
            },
            value: 'none',
          },
          {
            get label() {
              return trans('elements.textElement.underlineOption')
            },
            value: 'underline',
          },
          {
            get label() {
              return trans('elements.textElement.strikethroughOption')
            },
            value: 'line-through',
          },
        ],
        type: 'select',
      },
    ],
    get title() {
      return trans('elements.textElement.alignmentAndColorSection')
    },
  },
  {
    advanced: true,
    fields: [
      textWrapField,
      {
        batchEditable: true,
        key: 'padding',
        get label() {
          return trans('elements.textElement.paddingLabel')
        },
        max: 50,
        min: 0,
        step: 0.5,
        type: 'number',
        get unit() {
          return trans('elements.textElement.distanceUnit')
        },
      },
      {
        get help() {
          return trans('elements.textElement.autoHeightHint')
        },
        key: 'autoHeight',
        get label() {
          return trans('elements.textElement.autoHeightLabel')
        },
        type: 'boolean',
      },
    ],
    get title() {
      return trans('elements.textElement.layoutSection')
    },
  },
]

/**
 * 文本元素定义（type `text`）：字体（号 / 重 / 斜体 / 字距，单位 pt）、对齐、
 * 颜色、背景与内边距（mm）；支持 autoHeight 自适应高度（measureSize）、
 * 画布内联编辑（inlineEditable）与渲染字体收集（getResources）。
 */
export const textElement = defineElement({
  createProps: () => {
    return {
      autoHeight: false,
      background: 'transparent',
      color: '#111111',
      fontFamily: 'Microsoft YaHei',
      fontSize: 12,
      fontStyle: 'normal',
      fontWeight: '400',
      letterSpacing: 0,
      lineHeight: 1.4,
      padding: 0,
      text: trans('elements.textElement.defaultContent'),
      textAlign: 'left',
      textDecoration: 'none',
      verticalAlign: 'top',
    }
  },
  defaultSize: { height: 12, width: 80 },
  getResources({ props }) {
    return {
      fonts: [
        {
          family: String(props.fontFamily),
          style: String(props.fontStyle),
          text: String(props.text ?? ''),
          weight: String(props.fontWeight),
        },
      ],
    }
  },
  icon: 'text',
  inlineEditable: {
    read(node) {
      return typeof node.props.text === 'string' ? node.props.text : ''
    },
    style(node, pxPerMm) {
      const style = buildTextStyle(node.props as unknown as TextProps, pxPerMm)
      return { ...style, alignContent: `safe ${style.justifyContent}` }
    },
    variableText: true,
    write(node, text) {
      const props = { ...node.props, text } as unknown as TextProps
      if (props.autoHeight) {
        return {
          height: Math.max(1, measureTextHeightMm(text, props, node.width)),
          props: { ...node.props, text },
        }
      }
      return { props: { ...node.props, text } }
    },
  },
  inspectorSections,
  get label() {
    return trans('elements.textElement.textSection')
  },
  measureSize({ node, props }) {
    const textProps = props as unknown as TextProps
    if (!textProps.autoHeight) {
      return {}
    }
    return {
      height: Math.max(
        1,
        measureTextHeightMm(textProps.text ?? '', textProps, node.width),
      ),
    }
  },
  order: 10,
  previewExpressionKeys: ['text'],
  shortcut: 't',
  toHtml(ctx) {
    const props = ctx.props as unknown as TextProps
    const style = buildTextStyle(props)
    const offset = resolveTextContentOffset(style)
    const text = escapeHtml(props.text)
    const content = offset
      ? `<div style="${styleToString({ left: offset, position: 'relative' })}">${text}</div>`
      : text
    return `<div style="${styleToString(style)}">${content}</div>`
  },
  toolOptions: [
    'fontFamily',
    'fontSize',
    'fontWeight',
    'fontStyle',
    'color',
    'textAlign',
  ],
  async toPdf(ctx) {
    const props = ctx.props as unknown as TextProps
    // 背景色与 HTML 端（buildTextStyle）同语义：无色跳过，有色先铺底再画文字
    if (!isNoColor(props.background)) {
      ctx.draw.rect(ctx.node.x, ctx.node.y, ctx.node.width, ctx.node.height, {
        fill: props.background,
      })
    }
    await ctx.draw.text({
      align: props.textAlign,
      color: props.color,
      fontFamily: props.fontFamily,
      fontSizePt: props.fontSize,
      fontStyle: props.fontStyle,
      fontWeight: props.fontWeight,
      height: ctx.node.height,
      letterSpacingPt: props.letterSpacing ?? 0,
      lineHeight: props.lineHeight,
      paddingMm: props.padding ?? 0,
      text: String(props.text ?? ''),
      textDecoration: props.textDecoration,
      verticalAlign: props.verticalAlign,
      width: ctx.node.width,
      wrapMode: props.wrapMode,
      x: ctx.node.x,
      y: ctx.node.y,
    })
  },
  type: 'text',
})
