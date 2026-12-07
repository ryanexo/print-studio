import { h, mergeProps, shallowReactive } from 'vue'

import type { SFormSchemaItem } from '../../../components/s-form'
import type { ElementRegistry } from '../../../core/element-registry'
import type {
  ElementNode,
  InspectorField,
  InspectorFieldType,
} from '../../../core/types'

import { elementRegistry } from '../../../core/element-registry'
import { readInspectorValue, usesVariableText } from '../../../core/inspector'

/**
 * 属性面板表单控件工厂函数类型。
 *
 * 根据属性字段定义、提交回调、目标元素节点及元素注册表生成对应的 `SFormSchemaItem`。
 *
 * @param field 属性面板字段定义
 * @param commit 值变更完成时的提交回调
 * @param node 当前编辑的元素节点
 * @param elements 元素注册表（可选，默认使用全局 `elementRegistry`）
 * @returns 对应的表单项 Schema
 */
export type InspectorControlFactory = (
  field: InspectorField,
  commit: () => void,
  node: ElementNode,
  elements?: ElementRegistry,
) => SFormSchemaItem

const controls = shallowReactive(
  new Map<InspectorFieldType, InspectorControlFactory>(),
)

function createVariableTextControl(
  field: InspectorField,
  commit: () => void,
  multiline: boolean,
  node: ElementNode,
): SFormSchemaItem {
  return {
    field: 'value',
    props: {
      elementId: node.id,
      multiline,
      onCommit: commit,
      placeholder: field.placeholder,
    },
    type: 'variableTextField',
  }
}

const builtinControls = {
  boolean(field, commit) {
    return { field: 'value', props: { onCommit: commit }, type: 'booleanField' }
  },
  color(field, commit, node, elements = elementRegistry) {
    const defaults = elements.get(node.type)?.createProps() ?? {}
    const resetValue = readInspectorValue({ ...node, props: defaults }, field)

    return {
      field: 'value',
      props: {
        allowNone: true,
        onCommit: commit,
        resetValue: String(resetValue ?? ''),
      },
      type: 'colorField',
    }
  },
  iconChoice(field, commit) {
    return {
      field: 'value',
      props: {
        label: field.label,
        onChange: commit,
        options: field.options ?? [],
      },
      type: 'iconChoiceField',
    }
  },
  image(field, commit) {
    return { field: 'value', props: { onCommit: commit }, type: 'imageField' }
  },
  number(field, commit) {
    return {
      field: 'value',
      props: {
        allowInputOverLimit: true,
        max: field.max,
        min: field.min,
        onBlur: commit,
        step: field.step ?? 1,
        suffix: field.unit,
        theme: 'normal',
      },
      type: 'inputNumber',
    }
  },
  select(field, commit) {
    return {
      field: 'value',
      props: { onChange: commit, options: field.options ?? [] },
      type: 'select',
    }
  },
  string(field, commit, node) {
    if (usesVariableText(field)) {
      return createVariableTextControl(field, commit, false, node)
    }

    return {
      field: 'value',
      props: { onBlur: commit, placeholder: field.placeholder },
      type: 'input',
    }
  },
  textarea(field, commit, node) {
    if (usesVariableText(field)) {
      return createVariableTextControl(field, commit, true, node)
    }

    return {
      field: 'value',
      props: {
        autosize: { maxRows: 8, minRows: 3 },
        onBlur: commit,
        placeholder: field.placeholder,
        spellcheck: false,
      },
      type: 'textarea',
    }
  },
} satisfies Partial<Record<InspectorFieldType, InspectorControlFactory>>

for (const [type, factory] of Object.entries(builtinControls)) {
  controls.set(type as InspectorFieldType, factory)
}

export function registerInspectorControl(
  type: InspectorFieldType,
  factory: InspectorControlFactory,
): () => void {
  const previous = controls.get(type)
  controls.set(type, factory)
  return function () {
    if (controls.get(type) !== factory) {
      return
    }
    if (previous) {
      controls.set(type, previous)
    } else {
      controls.delete(type)
    }
  }
}

export function createInspectorSchema(
  field: InspectorField,
  commit: () => void,
  node: ElementNode,
  elements: ElementRegistry = elementRegistry,
  options: {
    error?: string
    mixed?: boolean
    nodes?: ElementNode[]
    onNumberInput?: (event: Event) => void
    status?: SFormSchemaItem['status']
  } = {},
): SFormSchemaItem[] {
  const factory = controls.get(field.type)
  if (!factory) {
    throw new Error(`Unregistered inspector control: ${field.type}`)
  }

  const schema = factory(field, commit, node, elements)
  const batchNodes = options.nodes ?? []
  const hasDisabledBatchNode =
    batchNodes.length > 1 &&
    batchNodes.some((target) => {
      return target.locked || field.disabledIf?.(target.props)
    })
  const disabled =
    hasDisabledBatchNode ||
    (field.disabledIf?.(node.props) ??
      (schema.props && 'disabled' in schema.props
        ? schema.props.disabled
        : field.controlProps?.disabled))

  const controlProps = { ...field.controlProps, ...schema.props }
  const inputProps =
    factory === builtinControls.number && options.onNumberInput
      ? mergeProps(controlProps, { onInputCapture: options.onNumberInput })
      : controlProps

  return [
    Object.assign({}, schema, {
      itemProps: options.error
        ? {
            ...schema.itemProps,
            tips: () => h('span', { role: 'alert' }, options.error),
          }
        : schema.itemProps,
      props: {
        ...inputProps,
        mixed: options.mixed,
        ...(options.mixed ? { placeholder: '' } : {}),
        disabled,
      },
      status: options.error ? 'error' : (options.status ?? schema.status),
    }),
  ]
}
