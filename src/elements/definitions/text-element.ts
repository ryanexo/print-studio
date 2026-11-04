/**
 * 文本元素定义。字号单位为磅（pt），内边距单位为毫米（mm）。
 */

import type { InspectorSection } from '@/core/types'

import { defineElement } from '@/core/element-registry'
import { isNoColor } from '@/core/render/color'
import { escapeHtml, styleToString } from '@/core/render/html'
import { FONT_FAMILIES } from '@/core/render/text-layout'

import type { TextProps } from '../shared/text-style'

import TextPreview from '../previews/text-preview.vue'
import { buildTextStyle } from '../shared/text-style'

const weightOptions = [
  { label: '细体 300', value: '300' },
  { label: '常规 400', value: '400' },
  { label: '中等 500', value: '500' },
  { label: '半粗 600', value: '600' },
  { label: '粗体 700', value: '700' },
  { label: '特粗 900', value: '900' },
]

export const inspectorSections: InspectorSection[] = [
  {
    fields: [
      {
        bindable: true,
        key: 'text',
        label: '内容',
        placeholder: '输入文本内容，支持换行，可内嵌 {{ 数据字段 }} 绑定',
        type: 'textarea',
      },
    ],
    title: '文本',
  },
  {
    fields: [
      {
        key: 'fontFamily',
        label: '字体',
        options: FONT_FAMILIES,
        type: 'select',
      },
      {
        key: 'fontSize',
        label: '字号',
        max: 300,
        min: 4,
        step: 0.5,
        type: 'number',
        unit: 'pt',
      },
      {
        key: 'fontWeight',
        label: '字重',
        options: weightOptions,
        type: 'select',
      },
      {
        key: 'fontStyle',
        label: '斜体',
        options: [
          { label: '正常', value: 'normal' },
          { label: '斜体', value: 'italic' },
        ],
        type: 'select',
      },
      {
        key: 'letterSpacing',
        label: '字间距',
        max: 50,
        min: -10,
        step: 0.5,
        type: 'number',
        unit: 'pt',
      },
      {
        key: 'lineHeight',
        label: '行高倍数',
        max: 4,
        min: 0.8,
        step: 0.05,
        type: 'number',
      },
    ],
    title: '字体',
  },
  {
    fields: [
      {
        key: 'textAlign',
        label: '水平对齐',
        options: [
          { label: '左', value: 'left' },
          { label: '居中', value: 'center' },
          { label: '右', value: 'right' },
          { label: '两端', value: 'justify' },
        ],
        type: 'select',
      },
      {
        key: 'verticalAlign',
        label: '垂直对齐',
        options: [
          { label: '顶部', value: 'top' },
          { label: '居中', value: 'middle' },
          { label: '底部', value: 'bottom' },
        ],
        type: 'select',
      },
      { key: 'color', label: '文字颜色', type: 'color' },
      {
        help: '选择"无"表示透明背景',
        key: 'background',
        label: '背景色',
        type: 'color',
      },
      {
        key: 'textDecoration',
        label: '装饰线',
        options: [
          { label: '无', value: 'none' },
          { label: '下划线', value: 'underline' },
          { label: '删除线', value: 'line-through' },
        ],
        type: 'select',
      },
    ],
    title: '对齐与颜色',
  },
  {
    fields: [
      {
        key: 'padding',
        label: '内边距',
        max: 50,
        min: 0,
        step: 0.5,
        type: 'number',
        unit: 'mm',
      },
      {
        help: '编辑文本后自动把元素高度调整为内容高度',
        key: 'autoHeight',
        label: '自动调整高度',
        type: 'boolean',
      },
    ],
    title: '布局',
  },
]

export const textElement = defineElement({
  createProps: () => ({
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
    text: '文本内容',
    textAlign: 'left',
    textDecoration: 'none',
    verticalAlign: 'top',
  }),
  defaultSize: { height: 12, width: 80 },
  icon: 'text',
  inlineEditable: true,
  inspectorSections,
  label: '文本',
  order: 10,
  previewComponent: TextPreview,
  shortcut: 't',
  toHtml(ctx) {
    const props = ctx.props as unknown as TextProps
    const style = styleToString(buildTextStyle(props))
    const text = props.text ?? ''
    return `<div style="${style}">${escapeHtml(text)}</div>`
  },
  toPdf(ctx) {
    const props = ctx.props as unknown as TextProps
    // 背景色与 HTML 端（buildTextStyle）同语义：无色跳过，有色先铺底再画文字
    if (!isNoColor(props.background)) {
      ctx.draw.rect(ctx.node.x, ctx.node.y, ctx.node.width, ctx.node.height, {
        fill: props.background,
      })
    }
    ctx.draw.text({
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
      text: props.text ?? '',
      textDecoration: props.textDecoration,
      verticalAlign: props.verticalAlign,
      width: ctx.node.width,
      x: ctx.node.x,
      y: ctx.node.y,
    })
  },
  type: 'text',
})
