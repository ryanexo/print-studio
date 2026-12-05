import type { Directive } from 'vue'

type ControlAttributes = Record<string, string | undefined>

function setControlAttributes(
  element: HTMLElement,
  {
    oldValue,
    value,
  }: { oldValue?: ControlAttributes | null; value: ControlAttributes },
): void {
  const input = element.querySelector('input, textarea')
  if (!input) {
    return
  }
  for (const name of Object.keys({ ...oldValue, ...value })) {
    const attribute = value[name]
    if (attribute === undefined) {
      input.removeAttribute(name)
    } else {
      input.setAttribute(name, attribute)
    }
  }
}

/** 将语义属性写入 TDesign 控件内部的输入元素。 */
export const vControlAttributes: Directive<HTMLElement, ControlAttributes> = {
  mounted: setControlAttributes,
  updated: setControlAttributes,
}
