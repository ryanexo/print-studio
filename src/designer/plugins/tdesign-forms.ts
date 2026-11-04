/**
 * TDesign 表单扩展插件：把设计器专属控件注册进共享 s-form 注册表，
 * 使 inspector schema 能与 TDesign 内置控件（input / select / inputNumber…）混排。
 *
 * 标量字段（number/string/textarea/select/boolean）已直接映射到 s-form 内置
 * TDesign 控件（统一视觉），此处仅保留没有内置对应物的设计器专属控件：
 *
 * - colorField：行内取色（原生色板 + TDesign Input 十六进制输入 + 无颜色按钮）
 * - collectionPicker：循环区块的集合绑定入口
 * - imageField：图片上传 / URL 输入
 * - tableField：表格列定义与行数据网格编辑器
 *
 * 卸载时注销注册项，保证插件可 dispose / 热替换。
 */

import type { DeclareSFormComponent } from '@/components/s-form/types'
import type { ElementNode } from '@/core/types'
import type { DesignerPlugin } from '@/designer/plugins/types'

import {
  registerSFormComponent,
  unregisterSFormComponent,
} from '@/components/s-form'
import FieldColor from '@/designer/components/fields/field-color.vue'
import FieldImage from '@/designer/components/fields/field-image.vue'
import FieldTable from '@/designer/components/fields/field-table.vue'
import CollectionPickerField from '@/designer/components/forms/collection-picker-field.vue'

/* 类型层注册：与运行时 registerSFormComponent 成对，schema 获得精确 props 提示 */
declare module '@/components/s-form/types' {
  interface SFormComponentRegistry extends DeclareSFormComponent<
    'colorField',
    { allowNone?: boolean; modelValue?: string; onCommit?: () => void }
  > {}
  interface SFormComponentRegistry extends DeclareSFormComponent<
    'collectionPicker',
    { modelValue?: string; onOpen?: () => void }
  > {}
  interface SFormComponentRegistry extends DeclareSFormComponent<
    'imageField',
    { modelValue?: string; onCommit?: () => void }
  > {}
  interface SFormComponentRegistry extends DeclareSFormComponent<
    'tableField',
    {
      modelValue?: unknown
      node: ElementNode
      onCommit?: () => void
      tableMode: 'columns' | 'rows'
    }
  > {}
}

export const tdesignFormsPlugin: DesignerPlugin = {
  description: '向 s-form 注册设计器专属控件（行内取色 / 集合选择 / 图片 / 表格网格）',
  name: 'builtin:tdesign-forms',
  setup: () => {
    registerSFormComponent('colorField', FieldColor, { override: true })
    registerSFormComponent('collectionPicker', CollectionPickerField, {
      override: true,
    })
    registerSFormComponent('imageField', FieldImage, { override: true })
    registerSFormComponent('tableField', FieldTable, { override: true })
    return () => {
      unregisterSFormComponent('colorField')
      unregisterSFormComponent('collectionPicker')
      unregisterSFormComponent('imageField')
      unregisterSFormComponent('tableField')
    }
  },
}
