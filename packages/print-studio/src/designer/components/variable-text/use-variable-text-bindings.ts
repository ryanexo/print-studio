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

export function useVariableTextBindings(
  getRelativeTo: () => string | undefined,
) {
  const store = useEditorContext().store()

  function resolveField(path: string) {
    return resolveBindingVariableField(
      path,
      store.dataSource.list,
      getRelativeTo(),
    )
  }

  function describe(variable: BindingVariable) {
    void i18n.global.locale.value
    const field = resolveField(variable.path)
    const formatter = variable.formatter
      ? bindingFormatterRegistry.get(variable.formatter)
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

  return { describe, resolveField }
}
