import type { Directive } from 'vue'

/** 将属性交给 TDesign Input/Select/Textarea 内部的实际输入元素，而非外层容器。 */
function setInputAttributes(
  element: HTMLElement,
  {
    oldValue,
    value,
  }: { oldValue?: InputAttributes | null; value: InputAttributes },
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

/** 控件原生输入元素需接收的属性。 */
type InputAttributes = Record<string, string | undefined>

/** 内置输入控件不直传原生输入属性时使用的适配指令。 */
export const vInputAttributes: Directive<HTMLElement, InputAttributes> = {
  mounted: setInputAttributes,
  updated: setInputAttributes,
}

/** 让 TDesign Switch 的键盘激活沿用指针点击及内置禁用逻辑。 */
export function activateSwitch(event: KeyboardEvent): void {
  if (!event.repeat && event.currentTarget instanceof HTMLElement) {
    event.currentTarget.click()
  }
}

/** 返回可聚焦开关的语义属性；值和事件仍由调用方绑定。 */
export function switchAttributes(
  value: boolean,
  disabled: boolean,
  labelId: string,
  descriptionIds?: string,
): Record<string, boolean | number | string | undefined> {
  return {
    'aria-checked': value,
    'aria-describedby': descriptionIds,
    'aria-disabled': disabled,
    'aria-labelledby': labelId,
    role: 'switch',
    tabindex: disabled ? -1 : 0,
  }
}
