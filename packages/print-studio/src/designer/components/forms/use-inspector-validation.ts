import { watch } from 'vue'

import type { ElementNode, InspectorField } from '../../../core/types'

import { writePropsPatch } from '../../../core/inspector'
import {
  parseNumberDraft,
  readNumberInputText,
  validateNumber,
} from './number-validation'
import { useFieldDraft } from './use-field-draft'

/**
 * 为属性字段计算并校验整批更新补丁；任一目标无效时保留整批原值。
 *
 * @example
 * ```ts
 * const validation = useInspectorValidation(() => props.field, () => props.nodes)
 * const edits = validation.prepare(value)
 * ```
 */
export function useInspectorValidation(
  getField: () => InspectorField,
  getNodes: () => ElementNode[],
  getTargetKey: () => string = () =>
    JSON.stringify(getNodes().map(({ id }) => id)),
) {
  const draft = useFieldDraft()
  let numberText: string | undefined

  function readNumberInput(event: Event): void {
    numberText = readNumberInputText(event)
  }

  function validateNumberText(field: InspectorField): string | undefined {
    if (numberText !== undefined) {
      return validateNumber(parseNumberDraft(numberText), field)
    }
  }

  function finish(): void {
    const error = validateNumberText(getField())
    if (error) {
      draft.accept(error)
    }
    numberText = undefined
    draft.finish()
  }

  function prepare(value: unknown) {
    const field = getField()
    if (field.type === 'number') {
      const error = validateNumberText(field) ?? validateNumber(value, field)
      if (!draft.accept(error)) {
        return undefined
      }
    }

    const edits = []
    for (const node of getNodes()) {
      const patch = field.value?.set(node, value) ?? {
        props: writePropsPatch(node.props, field.key, value),
      }
      if (field.feedback) {
        const candidate = field.value
          ? { ...node, ...patch }
          : { ...node, props: { ...node.props, ...patch.props } }
        const feedback = field.feedback(candidate, node)
        if (!draft.accept(feedback.error)) {
          return undefined
        }
      }
      edits.push({ node, patch })
    }
    draft.accept()
    return edits
  }

  watch([() => getField().key, getTargetKey], () => {
    numberText = undefined
    draft.reset()
  })

  return {
    error: draft.error,
    finish,
    prepare,
    readNumberInput,
    revision: draft.revision,
  }
}
