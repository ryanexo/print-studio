import { computed } from 'vue'

import type { BindingVariable } from '../../../core/binding-expression'

import {
  resolveBindingVariableField,
  serializeBindingVariable,
} from '../../../core/binding-expression'
import {
  bindingFormatterRegistry,
  isFormatterCompatible,
} from '../../../core/binding-formatters'
import { i18n } from '../../../locales/runtime'
import { useEditorContext } from '../../context/editor-context'
import { getEditableFormatterName } from './variable-formatter-groups'

export function useVariableTextBindings(
  getRelativeTo: () => string | undefined,
  getElementId?: () => string | undefined,
) {
  const store = useEditorContext().store()
  const collection = computed(() => {
    const elementId = getElementId?.()
    return elementId
      ? store.repeatGroup.findByElement(elementId)?.collection
      : undefined
  })

  function resolveField(path: string) {
    const sources = store.dataSource.list
    const relativeTo = getRelativeTo()
    if (relativeTo) {
      return resolveBindingVariableField(path, sources, relativeTo)
    }
    return (
      (collection.value
        ? resolveBindingVariableField(path, sources, collection.value)
        : undefined) ?? resolveBindingVariableField(path, sources)
    )
  }

  function describe(variable: BindingVariable) {
    void i18n.global.locale.value
    const field = resolveField(variable.path)
    const formatter = variable.formatter
      ? bindingFormatterRegistry.get(
          getEditableFormatterName(variable.formatter, field?.type),
        )
      : undefined
    const labels = [field?.label ?? variable.path]
    if (variable.formatter) {
      labels.push(formatter?.label() ?? variable.formatter)
    }

    return {
      invalid:
        !field ||
        Boolean(
          variable.formatter &&
          !isFormatterCompatible(variable.formatter, field.type),
        ),
      label: labels.join(' · '),
      title: serializeBindingVariable(variable),
    }
  }

  return { collection, describe, resolveField }
}
