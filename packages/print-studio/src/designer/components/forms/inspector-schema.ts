import { h, mergeProps, shallowReactive } from 'vue'

import type { SFormSchemaItem } from '../../../components/s-form'
import type { ElementRegistry } from '../../../core/element-registry'
import type {
  ElementNode,
  InspectorField,
  InspectorFieldType,
} from '../../../core/types'

import { elementRegistry } from '../../../core/element-registry'
import { usesVariableText } from '../../../core/inspector'

/**
 * 属性面板表单控件工厂函数类型。
 *
 * 根据属性字段定义、提交回调、目标元素节点及元素注册表生成对应的 `SFormSchemaItem`。
 *
 * @param field 属性面板字段定义
 * @param commit 值变更完成时的提交回调
 * @param node 当前编辑的元素节点
 * @param elements 元素注册表（可选，默认使用全局 `elementRegistry`）
 * @param nodes 批量编辑的目标元素（可选）
 * @returns 对应的表单项 Schema
 */
export type InspectorControlFactory = (
  field: InspectorField,
  commit: () => void,
  node: ElementNode,
  elements?: ElementRegistry,
  nodes?: readonly ElementNode[],
) => SFormSchemaItem

/** 复合控件的搜索结果使用控件自己解析的路径；undefined 表示当前字段不提供子页。 */
export type InspectorControlSearch = (
  field: InspectorField,
  node: ElementNode,
  elements: ElementRegistry,
  matches: (label: string) => boolean,
) => undefined | { label: string; path: readonly string[] }[]

interface InspectorControl {
  factory: InspectorControlFactory
  search?: InspectorControlSearch
}

const controls = shallowReactive(
  new Map<InspectorFieldType, InspectorControl>(),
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
  color(_field, commit) {
    return { field: 'value', props: { onCommit: commit }, type: 'colorField' }
  },
  iconChoice(field, commit, node, _elements, nodes = []) {
    const inheritance = field.iconChoiceInheritance
    const effectiveValue = inheritance?.getEffectiveValue(node)
    return {
      field: 'value',
      props: {
        inheritance: inheritance && {
          effectiveValue: nodes.every((target) => {
            return inheritance.getEffectiveValue(target) === effectiveValue
          })
            ? effectiveValue
            : undefined,
          label: inheritance.label,
          value: inheritance.value,
        },
        label: field.label,
        onChange: commit,
        onInherit: inheritance && commit,
        options: field.options ?? [],
      },
      type: 'iconChoiceField',
    }
  },
  image(field, commit) {
    return { field: 'value', props: { onCommit: commit }, type: 'imageField' }
  },
  number(field, commit) {
    if (field.numberPresets?.length) {
      return {
        field: 'value',
        props: {
          'aria-label': field.label,
          compact: true,
          max: field.max,
          min: field.min,
          onBlur: commit,
          presets: field.numberPresets,
          step: field.step ?? 1,
          suffix: field.unit,
          theme: 'normal',
        },
        type: 'validatedNumber',
      }
    }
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
  opacity(field, commit) {
    return {
      field: 'value',
      props: { label: field.label, onCommit: commit },
      type: 'opacityField',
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
  controls.set(type as InspectorFieldType, { factory })
}

export function registerInspectorControl(
  type: InspectorFieldType,
  factory: InspectorControlFactory,
  search?: InspectorControlSearch,
): () => void {
  const previous = controls.get(type)
  const control = { factory, search }
  controls.set(type, control)
  return function () {
    if (controls.get(type) !== control) {
      return
    }
    if (previous) {
      controls.set(type, previous)
    } else {
      controls.delete(type)
    }
  }
}

/** 查询指定字段的子页，不创建控件实例。 */
export function searchInspectorControl(
  ...args: Parameters<InspectorControlSearch>
): ReturnType<InspectorControlSearch> {
  return controls.get(args[0].type)?.search?.(...args)
}

export function createInspectorSchema(
  field: InspectorField,
  commit: () => void,
  node: ElementNode,
  elements: ElementRegistry = elementRegistry,
  options: {
    bindingAction?: boolean
    error?: string
    mixed?: boolean
    nodes?: ElementNode[]
    onNumberInput?: (event: Event) => void
    status?: SFormSchemaItem['status']
  } = {},
): SFormSchemaItem[] {
  const factory = controls.get(field.type)?.factory
  if (!factory) {
    throw new Error(`Unregistered inspector control: ${field.type}`)
  }

  const batchNodes = options.nodes ?? []
  const schema = factory(field, commit, node, elements, batchNodes)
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
    schema.type === 'inputNumber' &&
    factory === builtinControls.number &&
    options.onNumberInput
      ? mergeProps(controlProps, { onInputCapture: options.onNumberInput })
      : controlProps

  const supportsBindingAction =
    (factory === builtinControls.string && schema.type === 'input') ||
    factory === builtinControls.image
  const splitBinding = options.bindingAction && supportsBindingAction
  const bindingControl = splitBinding
    ? {
        slots: { ...schema.slots, append: 'bindingAction' },
        type: schema.type === 'input' ? 'splitTextInput' : schema.type,
      }
    : undefined

  return [
    Object.assign({}, schema, bindingControl, {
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
