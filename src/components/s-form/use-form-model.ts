import { reactive, toRaw, watch } from 'vue'

import type { SFormSchema, SFormSchemaNode, SFormValues } from './types'

import { checkSchemaIds, resolveHidden, walkSchema } from './schema'
import {
  cloneValues,
  collectHiddenFieldPaths,
  getByPath,
  isGroupSchemaNode,
  omitPaths,
  setByPath,
} from './utils'

interface FormModelProps {
  modelValue: SFormValues
  omitHiddenValues: boolean
  schema: SFormSchema
}

export function useFormModel(
  props: FormModelProps,
  emitValue: (value: SFormValues) => void,
  onFieldChange: (field: string) => void,
) {
  const values = reactive<SFormValues>({})
  let lastEmitted: SFormValues | undefined

  function isHidden(node: SFormSchemaNode): boolean {
    return resolveHidden(node, values)
  }

  function snapshotValues(): SFormValues {
    const snapshot = cloneValues(values)
    if (!props.omitHiddenValues) {
      return snapshot
    }

    return omitPaths(snapshot, collectHiddenFieldPaths(props.schema, isHidden))
  }

  function emitValues(): void {
    const snapshot = snapshotValues()
    lastEmitted = snapshot
    emitValue(snapshot)
  }

  function syncModelValue(incoming: SFormValues | undefined): void {
    if (!incoming || toRaw(incoming) === lastEmitted) {
      return
    }

    for (const key of Object.keys(values)) {
      if (!(key in incoming)) {
        delete values[key]
      }
    }
    for (const [key, value] of Object.entries(incoming)) {
      values[key] = value
    }
  }

  function applyDefaults(): void {
    let changed = false
    for (const node of walkSchema(props.schema)) {
      if (
        !isGroupSchemaNode(node) &&
        node.defaultValue !== undefined &&
        getByPath(values, node.field) === undefined
      ) {
        setByPath(values, node.field, node.defaultValue)
        changed = true
      }
    }

    if (changed) {
      emitValues()
    }
  }

  function setFieldValue(field: string, value: unknown): void {
    setByPath(values, field, value)
    onFieldChange(field)
    emitValues()
  }

  function setValues(partial: SFormValues): void {
    for (const [field, value] of Object.entries(partial)) {
      setByPath(values, field, value)
      onFieldChange(field)
    }
    emitValues()
  }

  function resetValues(): void {
    for (const key of Object.keys(values)) {
      delete values[key]
    }
    applyDefaults()
    emitValues()
  }

  watch(() => props.modelValue, syncModelValue, { deep: true, immediate: true })
  watch(
    () => props.schema,
    () => {
      applyDefaults()
      checkSchemaIds(props.schema)
    },
    { immediate: true },
  )

  return {
    isHidden,
    resetValues,
    setFieldValue,
    setValues,
    snapshotValues,
    values,
  }
}
