import type { InspectorSection } from '@/core/types'
/**
 * 文本元素定义。字号单位为磅（pt），内边距单位为毫米（mm）。
 */

import { defineElement } from '@/core/element-registry'
import { DesignerException } from '@/core/errors'
import { getPageContentRect } from '@/core/page-layout'
import { isNoColor } from '@/core/render/color'
import { escapeHtml, styleToString } from '@/core/render/html'
import { richTextToPlainText } from '@/core/render/rich-text'
import { buildBrowserRichTextHtml } from '@/core/render/rich-text-browser'
import {
  collectTextContentFonts,
  paginateRichTextLayout,
  renderRichTextLayoutHtml,
} from '@/core/render/rich-text-layout'
import { FONT_FAMILIES } from '@/core/render/text-layout'
import { trans } from '@/locales/runtime'

import type { TextProps } from '../shared/text-style'

import {
  buildTextStyle,
  layoutText,
  measureTextHeightMm,
  textLayoutOptions,
} from '../shared/text-style'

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

export const inspectorSections: InspectorSection[] = [
  {
    fields: [
      {
        key: 'content',
        get label() {
          return trans('elements.textElement.contentLabel')
        },
        get placeholder() {
          return trans('elements.textElement.contentPlaceholder')
        },
        stacked: true,
        type: 'textContent',
      },
    ],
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
        step: 0.5,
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
        type: 'select',
      },
      {
        advanced: true,
        batchEditable: true,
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
        options: [
          {
            get label() {
              return trans('elements.textElement.leftAlignOption')
            },
            value: 'left',
          },
          {
            get label() {
              return trans('elements.textElement.centerAlignOption')
            },
            value: 'center',
          },
          {
            get label() {
              return trans('elements.textElement.rightAlignOption')
            },
            value: 'right',
          },
          {
            get label() {
              return trans('elements.textElement.justifyAlignOption')
            },
            value: 'justify',
          },
        ],
        type: 'select',
      },
      {
        batchEditable: true,
        key: 'verticalAlign',
        get label() {
          return trans('elements.textElement.verticalAlignLabel')
        },
        options: [
          {
            get label() {
              return trans('elements.textElement.topAlignOption')
            },
            value: 'top',
          },
          {
            get label() {
              return trans('elements.textElement.centerAlignOption')
            },
            value: 'middle',
          },
          {
            get label() {
              return trans('elements.textElement.bottomAlignOption')
            },
            value: 'bottom',
          },
        ],
        type: 'select',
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
        get help() {
          return trans('elements.textElement.transparentBackgroundHint')
        },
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
      {
        key: 'paginate',
        get label() {
          return trans('elements.textElement.paginateLabel')
        },
        type: 'boolean',
      },
    ],
    get title() {
      return trans('elements.textElement.layoutSection')
    },
  },
]

export const textElement = defineElement({
  canPaginate: (node) => Boolean(node.props.paginate),
  createProps: () => {
    return {
      autoHeight: false,
      background: 'transparent',
      color: '#111111',
      content: {
        format: 'plain',
        value: trans('elements.textElement.defaultContent'),
      },
      fontFamily: 'Microsoft YaHei',
      fontSize: 12,
      fontStyle: 'normal',
      fontWeight: '400',
      letterSpacing: 0,
      lineHeight: 1.4,
      padding: 0,
      paginate: false,
      textAlign: 'left',
      textDecoration: 'none',
      verticalAlign: 'top',
    }
  },
  defaultSize: { height: 12, width: 80 },
  getResources({ props }) {
    return {
      fonts: collectTextContentFonts(
        (props as unknown as TextProps).content,
        textLayoutOptions(props as unknown as TextProps, 100),
      ),
    }
  },
  icon: 'text',
  inlineEditable: {
    enabled(node) {
      return (node.props as unknown as TextProps).content.format === 'plain'
    },
    read(node) {
      const content = (node.props as unknown as TextProps).content
      return content.format === 'plain'
        ? content.value
        : richTextToPlainText(content.value)
    },
    style(node, pxPerMm) {
      return buildTextStyle(node.props as unknown as TextProps, pxPerMm)
    },
    variableText: true,
    write(node, text) {
      return {
        props: { ...node.props, content: { format: 'plain', value: text } },
      }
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
        textProps.content.format === 'plain'
          ? measureTextHeightMm(textProps.content.value, textProps, node.width)
          : layoutText(textProps, node.width, 'box').height +
              textProps.padding * 2,
      ),
    }
  },
  normalizeProps(props) {
    const defaults = textElement.createProps()
    const normalized = { ...defaults, ...props }
    const content = normalized.content as TextProps['content']
    if (
      !content ||
      (content.format !== 'plain' && content.format !== 'rich') ||
      typeof content.value !== 'string'
    ) {
      throw new DesignerException(trans('core.richText.invalidDocument'))
    }
    return normalized
  },
  order: 10,
  paginate({ getPage, node, page, props }) {
    const textProps = props as unknown as TextProps
    if (!textProps.paginate || textProps.fragment) {
      return null
    }
    const contentText = textProps.content.value
    if (
      contentText.includes('\u0000') ||
      /\{\{\s*\$document\./u.test(contentText)
    ) {
      throw new DesignerException(
        trans('elements.textElement.paginationDocumentVariables'),
      )
    }
    const layout = layoutText(textProps, node.width)
    const chunks = paginateRichTextLayout(layout, (index) => {
      const rect = getPageContentRect(getPage?.(index) ?? page)
      const y = index === 0 ? node.y : rect.y
      return Math.max(0, rect.y + rect.height - y - textProps.padding * 2)
    })
    let start = 0
    return chunks.map((chunk, index) => {
      const end = start + chunk.lines.length
      const imageScales: Record<string, number> = {}
      chunk.lines.forEach((line, lineIndex) => {
        const original = layout.lines[start + lineIndex]
        if (line.height < original.height) {
          imageScales[start + lineIndex] = line.height / original.height
        }
      })
      const result = {
        height: chunk.height + textProps.padding * 2,
        props: {
          ...props,
          autoHeight: false,
          fragment: {
            end,
            start,
            ...(Object.keys(imageScales).length ? { imageScales } : {}),
          },
        },
        y:
          index === 0 ? node.y : getPageContentRect(getPage?.(index) ?? page).y,
      }
      start = end
      return result
    })
  },
  previewExpressionKeys: ['content'],
  rasterizePdf: (node) =>
    (node.props as unknown as TextProps).content.format === 'rich',
  shortcut: 't',
  toHtml(ctx) {
    const props = ctx.props as unknown as TextProps
    const style = styleToString({
      ...buildTextStyle(props),
      height: `${ctx.node.height}mm`,
    })
    if (props.content.format === 'plain' && !props.fragment) {
      return `<div style="${style}">${escapeHtml(props.content.value)}</div>`
    }
    if (props.content.format === 'rich' && !props.fragment) {
      return `<div style="${style}">${buildBrowserRichTextHtml(props.content.value, textLayoutOptions(props, ctx.node.width), props.textDecoration)}</div>`
    }
    return `<div style="${style}">${renderRichTextLayoutHtml(layoutText(props, ctx.node.width))}</div>`
  },
  toolOptions: [
    'fontFamily',
    'fontSize',
    'fontWeight',
    'fontStyle',
    'color',
    'textAlign',
  ],
  toPdf(ctx) {
    const props = ctx.props as unknown as TextProps
    // 背景色与 HTML 端（buildTextStyle）同语义：无色跳过，有色先铺底再画文字
    if (!isNoColor(props.background)) {
      ctx.draw.rect(ctx.node.x, ctx.node.y, ctx.node.width, ctx.node.height, {
        fill: props.background,
      })
    }
    if (props.content.format === 'plain' && !props.fragment) {
      ctx.draw.text({
        align: props.textAlign,
        color: props.color,
        fontFamily: props.fontFamily,
        fontSizePt: props.fontSize,
        fontStyle: props.fontStyle,
        fontWeight: props.fontWeight,
        height: ctx.node.height,
        letterSpacingPt: props.letterSpacing,
        lineHeight: props.lineHeight,
        paddingMm: props.padding,
        text: props.content.value,
        textDecoration: props.textDecoration,
        verticalAlign: props.verticalAlign,
        width: ctx.node.width,
        x: ctx.node.x,
        y: ctx.node.y,
      })
      return
    }
    const layout = layoutText(props, ctx.node.width)
    const height = Math.max(0, ctx.node.height - props.padding * 2)
    let offset = 0
    if (props.verticalAlign === 'middle') {
      offset = Math.max(0, (height - layout.height) / 2)
    } else if (props.verticalAlign === 'bottom') {
      offset = Math.max(0, height - layout.height)
    }
    const box = {
      height: height - offset,
      width: layout.width,
      x: ctx.node.x + props.padding,
      y: ctx.node.y + props.padding + offset,
    }
    if (layout.lines.some((line) => line.runs.some((run) => run.image))) {
      return ctx.draw.richText(layout, box, {
        imageLoadTimeoutMs: ctx.imageLoadTimeoutMs,
        onWarning: ctx.onWarning,
        signal: ctx.signal,
      })
    }
    return ctx.draw.richText(layout, box)
  },
  type: 'text',
  worker: {
    canExpand: (node) => !node.props.autoHeight && !node.props.paginate,
    html: (node) => !(node.props as unknown as TextProps).fragment,
  },
})
