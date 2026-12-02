/** 统一抽象的文本输入控件接口，兼容原生输入框、文本域及自定义变量文本编辑器。 */
export interface TextInputControl {
  /** 判断控件当前是否允许编辑 */
  editable(): boolean
  /** 控件关联的底层 DOM 元素 */
  element: HTMLElement
  /** 判断控件是否支持多行输入 */
  multiline(): boolean
  /** 读取控件当前的文本值 */
  read(): string
  /** 向控件写入新的文本值 */
  write(value: string): void
}

const controls = new WeakMap<HTMLElement, TextInputControl>()

export function registerTextInput(control: TextInputControl): () => void {
  controls.set(control.element, control)
  return () => {
    if (controls.get(control.element) === control) {
      controls.delete(control.element)
    }
  }
}

export function getTextInput(
  element: HTMLElement,
): TextInputControl | undefined {
  const registered = controls.get(element)
  if (registered) {
    return registered
  }

  if (
    !(element instanceof HTMLInputElement) &&
    !(element instanceof HTMLTextAreaElement)
  ) {
    return undefined
  }

  return {
    editable: () => !element.disabled && !element.readOnly,
    element,
    multiline: () => element instanceof HTMLTextAreaElement,
    read: () => element.value,
    write(value) {
      const prototype =
        element instanceof HTMLTextAreaElement
          ? HTMLTextAreaElement.prototype
          : HTMLInputElement.prototype
      const setter = Object.getOwnPropertyDescriptor(prototype, 'value')?.set
      setter?.call(element, value)
    },
  }
}

export function resolveTextInput(
  container: HTMLElement,
): TextInputControl | undefined {
  for (const element of [
    container,
    ...container.querySelectorAll<HTMLElement>('*'),
  ]) {
    const control = getTextInput(element)
    if (control) {
      return control
    }
  }

  return undefined
}
