import type { Component } from 'vue'

import type { DeclareSFormComponent } from '../../components/s-form/types'
import type { TableBorders } from '../../elements/table/table-style'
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
import type { DesignerPlugin } from './internal-plugin'

import {
  getSFormComponent,
  registerSFormComponent,
  unregisterSFormComponent,
} from '../../components/s-form'
import { normalizeTableProps } from '../../elements/table/table-style'
import { trans } from '../../locales/runtime'
import FieldBoolean from '../components/fields/field-boolean.vue'
import FieldColor from '../components/fields/field-color.vue'
import FieldDataPreview from '../components/fields/field-data-preview.vue'
import FieldImage from '../components/fields/field-image.vue'
import FieldOpacity from '../components/fields/field-opacity.vue'
import FieldTableBorders from '../components/fields/field-table-borders.vue'
import FieldTableContinuationLayout from '../components/fields/field-table-continuation-layout.vue'
import FieldTableInheritedStyle from '../components/fields/field-table-inherited-style.vue'
import FieldTablePadding from '../components/fields/field-table-padding.vue'
import { searchTableSettings } from '../components/fields/field-table/search-table-settings'
import CollectionPickerField from '../components/forms/collection-picker-field.vue'
import IconChoiceField from '../components/forms/icon-choice-field.vue'
import { registerInspectorControl } from '../components/forms/inspector-schema'
import SplitTextInput from '../components/forms/split-text-input.vue'
import TableInspectorControl from '../components/forms/table-inspector-control.vue'
import ValidatedNumberField from '../components/forms/validated-number-field.vue'
import VariableTextField from '../components/variable-text/variable-text-field.vue'

/**
 * 类型层注册：与运行时 `registerSFormComponent` 成对，
 * 使对话框 schema 获得精确的组件与 props 类型提示。
 */
declare module '../../components/s-form/types' {
  /** 设计器专属控件注册：键为 schema 字段的 `type`，值为对应的 Vue 组件。 */
  interface SFormComponentRegistry {
    /** 布尔开关字段。 */
    booleanField: typeof FieldBoolean
    /** 图标单选字段。 */
    iconChoiceField: typeof IconChoiceField
    /** 图片字段。 */
    imageField: typeof FieldImage
    /** 百分比不透明度滑块。 */
    opacityField: typeof FieldOpacity
    /** 支持尾部操作的单行文本输入。 */
    splitTextInput: typeof SplitTextInput
    /** 表格边框组合编辑字段：边框模式与外框、内线、四边独立设置。 */
    tableBordersField: typeof FieldTableBorders
    /** 表格续排布局字段。 */
    tableContinuationLayoutField: typeof FieldTableContinuationLayout
    /** 表格数据预览字段（只读）。 */
    tableDataPreview: typeof FieldDataPreview
    /** 表格结构化编辑字段：列定义、默认数据与汇总配置。 */
    tableField: typeof TableInspectorControl
    /** 表格继承样式字段：字体、字号、内边距等继承回退取值。 */
    tableInheritedStyleField: typeof FieldTableInheritedStyle
    /** 表格单元格内边距字段。 */
    tablePaddingField: typeof FieldTablePadding
    /** 失焦时校验并恢复非法草稿的数字输入字段。 */
    validatedNumber: typeof ValidatedNumberField
    /** 支持内嵌变量（原子节点）与格式化修饰符的文本输入字段。 */
    variableTextField: typeof VariableTextField
  }
  /** 行内取色控件：复用属性面板取色字段。 */
  interface SFormComponentRegistry extends DeclareSFormComponent<
    'colorField',
    {
      /** 是否禁用取色操作。 */
      disabled?: boolean
      /** 当前色值。 */
      modelValue?: string
      /** 色值提交后的回调。 */
      onCommit?: () => void
    }
  > {}
  /** 循环区块的集合绑定入口控件：点击后由宿主拉起数据绑定选择器回填。 */
  interface SFormComponentRegistry extends DeclareSFormComponent<
    'collectionPicker',
    {
      /** 当前绑定的集合键。 */
      modelValue?: string
      /** 点击控件时触发，宿主据此拉起绑定选择器。 */
      onOpen?: () => void
    }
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

/** TDesign 表单扩展插件：向共享 s-form 注册表注册设计器专属控件与检查器控件。 */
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
      ['splitTextInput', SplitTextInput],
      ['opacityField', FieldOpacity],
      ['colorField', FieldColor],
      ['collectionPicker', CollectionPickerField],
      ['iconChoiceField', IconChoiceField],
      ['tableField', TableInspectorControl],
      ['tableBordersField', FieldTableBorders],
      ['tableInheritedStyleField', FieldTableInheritedStyle],
      ['tablePaddingField', FieldTablePadding],
      ['tableDataPreview', FieldDataPreview],
      ['variableTextField', VariableTextField],
      ['validatedNumber', ValidatedNumberField],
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
      registerInspectorControl(
        'table',
        (field, commit, node) => {
          return {
            field: 'value',
            props: {
              ...field.controlProps,
              // 节点级数据绑定整体下发，控件自行取用（列绑定相对 bindings.rows 解析）
              bindings: node.bindings ?? {},
              node,
              onCommit: commit,
              workspaceField: field.key,
            },
            type: 'tableField',
          }
        },
        searchTableSettings,
      ),
      registerInspectorControl('tablePadding', (_field, commit) => {
        return {
          field: 'value',
          props: { onCommit: commit },
          type: 'tablePaddingField',
        }
      }),
      registerInspectorControl('tableInheritedStyle', (field, commit, node) => {
        const fallbackKey = field.controlProps?.fallbackKey
        if (
          fallbackKey !== 'fontFamily' &&
          fallbackKey !== 'fontSize' &&
          fallbackKey !== 'padding'
        ) {
          throw new Error('Invalid inherited table style control configuration')
        }
        return {
          field: 'value',
          props: {
            fallbackKey,
            max: field.max,
            min: field.min,
            node,
            onCommit: commit,
            presets: field.numberPresets,
            step: field.step,
            unit: field.unit,
          },
          type: 'tableInheritedStyleField',
        }
      }),
      registerInspectorControl('tableBorders', (field, commit, node) => {
        return {
          field: 'value',
          props: {
            ...field.controlProps,
            inheritedBorders: field.controlProps?.inheritable
              ? (normalizeTableProps(node.props).borders as TableBorders)
              : undefined,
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
