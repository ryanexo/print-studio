/**
 * 文本元素定义。字号单位为磅（pt），内边距单位为毫米（mm）。
 */

import { defineElement } from '@/core/element-registry'
import { isNoColor } from '@/core/render/color'
import { escapeHtml, styleToString } from '@/core/render/html'
import { FONT_FAMILIES } from '@/core/render/text-layout'
import type { InspectorSection } from '@/core/types'
import TextPreview from '../previews/text-preview.vue'
import { buildTextStyle, type TextProps } from '../shared/text-style'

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
    title: '文本',
    fields: [
      { key: 'text', label: '内容', type: 'textarea', placeholder: '输入文本内容，支持换行，可内嵌 {{ 数据字段 }} 绑定', bindable: true },
    ],
  },
  {
    title: '字体',
    fields: [
      { key: 'fontFamily', label: '字体', type: 'select', options: FONT_FAMILIES },
      { key: 'fontSize', label: '字号', type: 'number', min: 4, max: 300, step: 0.5, unit: 'pt' },
      { key: 'fontWeight', label: '字重', type: 'select', options: weightOptions },
      { key: 'fontStyle', label: '斜体', type: 'select', options: [{ label: '正常', value: 'normal' }, { label: '斜体', value: 'italic' }] },
      { key: 'letterSpacing', label: '字间距', type: 'number', min: -10, max: 50, step: 0.5, unit: 'pt' },
      { key: 'lineHeight', label: '行高倍数', type: 'number', min: 0.8, max: 4, step: 0.05 },
    ],
  },
  {
    title: '对齐与颜色',
    fields: [
      { key: 'textAlign', label: '水平对齐', type: 'select', options: [{ label: '左', value: 'left' }, { label: '居中', value: 'center' }, { label: '右', value: 'right' }, { label: '两端', value: 'justify' }] },
      { key: 'verticalAlign', label: '垂直对齐', type: 'select', options: [{ label: '顶部', value: 'top' }, { label: '居中', value: 'middle' }, { label: '底部', value: 'bottom' }] },
      { key: 'color', label: '文字颜色', type: 'color' },
      { key: 'background', label: '背景色', type: 'color', help: '选择"无"表示透明背景' },
      { key: 'textDecoration', label: '装饰线', type: 'select', options: [{ label: '无', value: 'none' }, { label: '下划线', value: 'underline' }, { label: '删除线', value: 'line-through' }] },
    ],
  },
  {
    title: '布局',
    fields: [
      { key: 'padding', label: '内边距', type: 'number', min: 0, max: 50, step: 0.5, unit: 'mm' },
      { key: 'autoHeight', label: '自动调整高度', type: 'boolean', help: '编辑文本后自动把元素高度调整为内容高度' },
    ],
  },
]

export const textElement = defineElement({
  type: 'text',
  label: '文本',
  icon: 'text',
  order: 10,
  shortcut: 't',
  defaultSize: { width: 80, height: 12 },
  inlineEditable: true,
  createProps: () => ({
    text: '文本内容',
    fontFamily: 'Microsoft YaHei',
    fontSize: 12,
    fontWeight: '400',
    fontStyle: 'normal',
    color: '#111111',
    background: 'transparent',
    textAlign: 'left',
    verticalAlign: 'top',
    lineHeight: 1.4,
    letterSpacing: 0,
    textDecoration: 'none',
    padding: 0,
    autoHeight: false,
  }),
  inspectorSections,
  previewComponent: TextPreview,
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
      ctx.draw.rect(ctx.node.x, ctx.node.y, ctx.node.width, ctx.node.height, { fill: props.background })
    }
    ctx.draw.text({
      text: props.text ?? '',
      x: ctx.node.x,
      y: ctx.node.y,
      width: ctx.node.width,
      height: ctx.node.height,
      fontFamily: props.fontFamily,
      fontSizePt: props.fontSize,
      fontWeight: props.fontWeight,
      fontStyle: props.fontStyle,
      color: props.color,
      lineHeight: props.lineHeight,
      letterSpacingPt: props.letterSpacing ?? 0,
      align: props.textAlign,
      verticalAlign: props.verticalAlign,
      textDecoration: props.textDecoration,
      paddingMm: props.padding ?? 0,
    })
  },
})
