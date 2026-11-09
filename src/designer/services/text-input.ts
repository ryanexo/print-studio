export interface TextInputControl {
  editable(): boolean
  element: HTMLElement
  multiline(): boolean
  read(): string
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
