import type { Component } from 'vue'

import type { DeclareSFormComponent } from '@/components/s-form/types'
/**
 * TDesign 表单扩展插件：把设计器专属控件注册进共享 s-form 注册表，
 * 使对话框 schema 能与 TDesign 内置控件（input / select / inputNumber…）混排。
 *
 * - colorField：行内取色（复用 inspector 的 field-color）
 * - collectionPicker：循环区块的集合绑定入口
 * - tableField：表格元素结构化编辑（列定义 / 默认数据 / 汇总配置）
 * - tableBordersField：表格边框组合编辑（模式 + 外框/内线/四边独立）
 * - tableDataPreview：表格数据预览（只读）
 * - variableTextField：支持内嵌变量（原子节点）与格式化修饰符的文本输入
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
import FieldDataPreview from '@/designer/components/fields/field-data-preview.vue'
import FieldImage from '@/designer/components/fields/field-image.vue'
import FieldTableBorders from '@/designer/components/fields/field-table-borders.vue'
import FieldTableContinuationLayout from '@/designer/components/fields/field-table-continuation-layout.vue'
import FieldTextContent from '@/designer/components/fields/field-text-content.vue'
import CollectionPickerField from '@/designer/components/forms/collection-picker-field.vue'
import { registerInspectorControl } from '@/designer/components/forms/inspector-schema'
import TableInspectorControl from '@/designer/components/forms/table-inspector-control.vue'
import VariableTextField from '@/designer/components/variable-text/variable-text-field.vue'
import { trans } from '@/locales/runtime'

/* 类型层注册：与运行时 registerSFormComponent 成对，schema 获得精确 props 提示 */
declare module '@/components/s-form/types' {
  interface SFormComponentRegistry {
    booleanField: typeof FieldBoolean
    imageField: typeof FieldImage
    tableBordersField: typeof FieldTableBorders
    tableContinuationLayoutField: typeof FieldTableContinuationLayout
    tableDataPreview: typeof FieldDataPreview
    tableField: typeof TableInspectorControl
    textContentField: typeof FieldTextContent
    variableTextField: typeof VariableTextField
  }
  interface SFormComponentRegistry extends DeclareSFormComponent<
    'colorField',
    {
      allowNone?: boolean
      modelValue?: string
      onCommit?: () => void
      resetValue?: string
    }
  > {}
  interface SFormComponentRegistry extends DeclareSFormComponent<
    'collectionPicker',
    { modelValue?: string; onOpen?: () => void }
  > {}
}

let installations = 0
let disposeShared: (() => void) | undefined

function releaseShared(): void {
  installations -= 1
  if (installations === 0) {
    disposeShared?.()
    disposeShared = undefined
  }
}

export const tdesignFormsPlugin: DesignerPlugin = {
  get description() {
    return trans('designer.tdesignForms.pluginDescription')
  },
  name: 'builtin:tdesign-forms',
  setup: () => {
    installations += 1
    if (installations > 1) {
      return releaseShared
    }
    const components: [string, Component][] = [
      ['tableContinuationLayoutField', FieldTableContinuationLayout],
      ['booleanField', FieldBoolean],
      ['imageField', FieldImage],
      ['textContentField', FieldTextContent],
      ['colorField', FieldColor],
      ['collectionPicker', CollectionPickerField],
      ['tableField', TableInspectorControl],
      ['tableBordersField', FieldTableBorders],
      ['tableDataPreview', FieldDataPreview],
      ['variableTextField', VariableTextField],
    ]
    const disposers = components.map(([type, component]) => {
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
      registerInspectorControl('textContent', (_field, commit) => {
        return {
          field: 'value',
          props: { onCommit: commit },
          type: 'textContentField',
        }
      }),
      registerInspectorControl(
        'tableContinuationLayout',
        (_field, commit, node) => {
          return {
            field: 'value',
            props: { node, onCommit: commit },
            type: 'tableContinuationLayoutField',
          }
        },
      ),
      registerInspectorControl('table', (field, commit, node) => {
        return {
          field: 'value',
          props: {
            ...field.controlProps,
            // 节点级数据绑定整体下发，控件自行取用（列绑定相对 bindings.rows 解析）
            bindings: node.bindings ?? {},
            node,
            onCommit: commit,
          },
          type: 'tableField',
        }
      }),
      registerInspectorControl('tableBorders', (field, commit) => {
        return {
          field: 'value',
          props: {
            ...field.controlProps,
            onCommit: commit,
          },
          type: 'tableBordersField',
        }
      }),
      registerInspectorControl('tableDataPreview', (field, _commit, node) => {
        return {
          field: 'value',
          props: {
            ...field.controlProps,
            // 数据预览只读：示例数据按 bindings.rows 解析，列按 bind 展示
            bindings: node.bindings ?? {},
            columns: node.props.columns,
          },
          type: 'tableDataPreview',
        }
      }),
    )
    disposeShared = () => {
      for (const dispose of disposers.reverse()) {
        dispose()
      }
    }
    return releaseShared
  },
}
