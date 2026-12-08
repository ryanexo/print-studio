import { ref } from 'vue'

/** 管理表格行或列的原生拖拽状态，并提交目标位次。 */
export function useTableAxisDrag(move: (from: number, to: number) => void) {
  const source = ref<null | number>(null)
  const target = ref<null | number>(null)

  function start(index: number): void {
    source.value = index
  }

  function over(event: DragEvent, index: number): void {
    if (source.value !== null) {
      event.preventDefault()
      target.value = index
    }
  }

  function leave(event: DragEvent, index: number): void {
    const element = event.currentTarget
    if (
      target.value === index &&
      element instanceof HTMLElement &&
      (!(event.relatedTarget instanceof Node) ||
        !element.contains(event.relatedTarget))
    ) {
      target.value = null
    }
  }

  function position(index: number): 'after' | 'before' | undefined {
    const from = source.value
    if (target.value === index && from !== null && from !== index) {
      return from < index ? 'after' : 'before'
    }
    return undefined
  }

  function end(): void {
    source.value = null
    target.value = null
  }

  function drop(index: number): void {
    const from = source.value
    end()
    if (from !== null && from !== index) {
      move(from, index)
    }
  }

  return { drop, end, leave, over, position, source, start }
}
