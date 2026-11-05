import type { SFormSchemaItem } from '@/components/s-form'
import type { InspectorField } from '@/core/types'

type SimpleFieldType = Exclude<InspectorField['type'], 'table'>
type ControlFactory = (
  field: InspectorField,
  commit: () => void,
) => SFormSchemaItem

const controls: Record<SimpleFieldType, ControlFactory> = {
  boolean(field, commit) {
    return { field: 'value', props: { onCommit: commit }, type: 'booleanField' }
  },
  color(field, commit) {
    return {
      field: 'value',
      props: { allowNone: true, onCommit: commit },
      type: 'colorField',
    }
  },
  image(field, commit) {
    return { field: 'value', props: { onCommit: commit }, type: 'imageField' }
  },
  number(field, commit) {
    return {
      field: 'value',
      props: {
        max: field.max,
        min: field.min,
        onCommit: commit,
        step: field.step,
        unit: field.unit,
      },
      type: 'numberField',
    }
  },
  select(field, commit) {
    return {
      field: 'value',
      props: { onCommit: commit, options: field.options ?? [] },
      type: 'selectField',
    }
  },
  string(field, commit) {
    return {
      field: 'value',
      props: { onCommit: commit, placeholder: field.placeholder },
      type: 'stringField',
    }
  },
  textarea(field, commit) {
    return {
      field: 'value',
      props: {
        multiline: true,
        onCommit: commit,
        placeholder: field.placeholder,
        rows: 3,
      },
      type: 'stringField',
    }
  },
}

export function createInspectorSchema(
  field: InspectorField,
  commit: () => void,
): SFormSchemaItem[] {
  if (field.type === 'table') {
    return []
  }

  return [controls[field.type](field, commit)]
}
