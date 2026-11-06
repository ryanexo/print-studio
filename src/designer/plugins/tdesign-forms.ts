import type { Component } from 'vue'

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
  getSFormComponent,
  registerSFormComponent,
  unregisterSFormComponent,
} from '@/components/s-form'
import FieldBoolean from '@/designer/components/fields/field-boolean.vue'
import FieldColor from '@/designer/components/fields/field-color.vue'
import FieldImage from '@/designer/components/fields/field-image.vue'
import CollectionPickerField from '@/designer/components/forms/collection-picker-field.vue'
import { registerInspectorControl } from '@/designer/components/forms/inspector-schema'
import TableInspectorControl from '@/designer/components/forms/table-inspector-control.vue'
import { trans } from '@/locales/runtime'

/* 类型层注册：与运行时 registerSFormComponent 成对，schema 获得精确 props 提示 */
declare module '@/components/s-form/types' {
  interface SFormComponentRegistry {
    booleanField: typeof FieldBoolean
    imageField: typeof FieldImage
    tableField: typeof TableInspectorControl
  }
  interface SFormComponentRegistry extends DeclareSFormComponent<
    'colorField',
    { allowNone?: boolean; modelValue?: string; onCommit?: () => void }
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
    const components: [string, Component][] = [
      ['booleanField', FieldBoolean],
      ['imageField', FieldImage],
      ['colorField', FieldColor],
      ['collectionPicker', CollectionPickerField],
      ['tableField', TableInspectorControl],
    ]
    const disposers = components.map(function ([type, component]) {
      const previous = getSFormComponent(type)
      registerSFormComponent(type, component, { override: true })
      return function () {
        if (getSFormComponent(type) !== component) {
          return
        }
        if (previous) {
          registerSFormComponent(type, previous, { override: true })
        } else {
          unregisterSFormComponent(type)
        }
      }
    })
    disposers.push(
      registerInspectorControl('table', function (field, commit, node) {
        return {
          field: 'value',
          props: {
            ...field.controlProps,
            // 节点级数据绑定整体下发，控件自行取用（列绑定相对 bindings.rows 解析）
            bindings: node.bindings ?? {},
            onCommit: commit,
          },
          type: 'tableField',
        }
      }),
    )
    return () => {
      for (const dispose of disposers.reverse()) {
        dispose()
      }
    }
  },
}
