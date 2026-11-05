import type { DeclareSFormComponent } from '@/components/s-form/types'
/**
 * TDesign 表单扩展插件：把设计器专属控件注册进共享 s-form 注册表，
 * 使对话框 schema 能与 TDesign 内置控件（input / select / inputNumber…）混排。
 *
 * - colorField：行内取色（复用 inspector 的 field-color）
 * - collectionPicker：循环区块的集合绑定入口
 *
 * 卸载时注销注册项，保证插件可 dispose / 热替换。
 */
import type { DesignerPlugin } from '@/designer/plugins/types'

import {
  registerSFormComponent,
  unregisterSFormComponent,
} from '@/components/s-form'
import FieldColor from '@/designer/components/fields/field-color.vue'
import CollectionPickerField from '@/designer/components/forms/collection-picker-field.vue'
import { trans } from '@/locales/runtime'

/* 类型层注册：与运行时 registerSFormComponent 成对，schema 获得精确 props 提示 */
declare module '@/components/s-form/types' {
  interface SFormComponentRegistry extends DeclareSFormComponent<
    'colorField',
    { allowNone?: boolean; modelValue?: string }
  > {}
  interface SFormComponentRegistry extends DeclareSFormComponent<
    'collectionPicker',
    { modelValue?: string; onOpen?: () => void }
  > {}
}

export const tdesignFormsPlugin: DesignerPlugin = {
  get description() {
    return trans('designer.tdesignForms.pluginDescription')
  },
  name: 'builtin:tdesign-forms',
  setup: () => {
    registerSFormComponent('colorField', FieldColor, { override: true })
    registerSFormComponent('collectionPicker', CollectionPickerField, {
      override: true,
    })
    return () => {
      unregisterSFormComponent('colorField')
      unregisterSFormComponent('collectionPicker')
    }
  },
}
