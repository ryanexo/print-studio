import { watch } from 'vue'

import type { ElementNode, InspectorField } from '../../../core/types'

import { writePropsPatch } from '../../../core/inspector'
import { validateNumber } from './number-validation'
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

  function prepare(value: unknown) {
    const field = getField()
    if (
      field.type === 'number' &&
      !draft.accept(validateNumber(value, field))
    ) {
      return undefined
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

  watch([() => getField().key, getTargetKey], draft.reset)

  return {
    error: draft.error,
    finish: draft.finish,
    prepare,
    revision: draft.revision,
  }
}
