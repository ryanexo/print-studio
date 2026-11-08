import { nextTick } from 'vue'

import { DesignerException } from '@/core/errors'
import { trans } from '@/locales/runtime'

import type { EditorContext } from '../context/editor-context'
import type { TutorialOperation, TutorialTarget } from './types'

export function resolveTutorialTarget(
  ctx: EditorContext,
  root: HTMLElement,
  target: TutorialTarget,
): HTMLElement | undefined {
  const owner = root.ownerDocument
  const store = ctx.store()
  let selector = target.selector
  let container: ParentNode = root
  if (selector.startsWith('$dialog')) {
    const dialogs = [
      ...owner.querySelectorAll<HTMLElement>(
        '.base-dialog-host[data-dialog-active="true"] .base-dialog',
      ),
    ].filter(isVisible)
    const dialog = dialogs.at(-1)
    if (!dialog) {
      return undefined
    }
    selector = selector.slice('$dialog'.length).trim()
    if (!selector) {
      return dialog
    }
    container = dialog
  } else if (selector === '$page') {
    selector = `[data-page-surface="${store.scope.active.id}"]`
  } else if (selector === '$pageRow') {
    selector = `[data-page-row="${store.page.activeId}"]`
  } else if (selector === '$templateRow') {
    const template = store.template.list.find((entry) => !entry.builtin)
    selector = `[data-template-id="${template?.id}"]`
  } else if (selector === '$evenPage') {
    selector = `[data-page-surface="${store.template.editingTemplate?.evenPage?.id}"]`
  } else if (
    selector.startsWith('.t-select-option') ||
    selector.startsWith('[data-context-menu]') ||
    selector.startsWith('[data-command=')
  ) {
    container = owner
  }
  const elements = [...container.querySelectorAll<HTMLElement>(selector)]
  if (container === root && root.matches(selector)) {
    elements.unshift(root)
  }
  return elements.find(
    (element) =>
      isVisible(element) &&
      (!target.text || element.textContent?.trim() === target.text),
  )
}

function isVisible(element: HTMLElement): boolean {
  return (
    element instanceof HTMLElement &&
    !element.closest('.base-dialog-host[data-dialog-active="false"]') &&
    element.getClientRects().length > 0 &&
    getComputedStyle(element).visibility !== 'hidden'
  )
}

export function waitForTutorialDelay(
  duration: number,
  signal: AbortSignal,
): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve()
      return
    }
    const timer = setTimeout(finish, duration)
    function finish(): void {
      clearTimeout(timer)
      signal.removeEventListener('abort', finish)
      resolve()
    }
    signal.addEventListener('abort', finish, { once: true })
  })
}

async function findTarget(
  ctx: EditorContext,
  root: HTMLElement,
  operation: TutorialOperation,
  signal: AbortSignal,
): Promise<HTMLElement | undefined> {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    if (signal.aborted) {
      return undefined
    }
    const element = resolveTutorialTarget(ctx, root, operation.target)
    if (element) {
      element.scrollIntoView({ block: 'nearest', inline: 'nearest' })
      return element
    }
    await waitForTutorialDelay(50, signal)
  }
  throw new DesignerException(
    trans('designer.tutorialPlayback.targetUnavailable', {
      action: operation.title,
    }),
    { code: 'tutorial.target-unavailable' },
  )
}

async function fillTutorialInput(
  element: HTMLElement,
  value = '',
): Promise<void> {
  const input = element.matches('input, textarea')
    ? element
    : element.querySelector('input, textarea')
  if (
    !(
      input instanceof HTMLInputElement || input instanceof HTMLTextAreaElement
    ) ||
    input.disabled ||
    input.readOnly
  ) {
    throw new DesignerException(
      trans('designer.tutorialPlayback.inputUnavailable'),
      { code: 'tutorial.input-unavailable' },
    )
  }
  input.focus()
  const prototype =
    input instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype
  const setter = Object.getOwnPropertyDescriptor(prototype, 'value')?.set
  setter?.call(input, value)
  input.dispatchEvent(new Event('input', { bubbles: true }))
  input.dispatchEvent(new Event('change', { bubbles: true }))
  await nextTick()
  input.blur()
}

function clickTutorialControl(element: HTMLElement): void {
  if (element.matches(':disabled, [aria-disabled="true"]')) {
    throw new DesignerException(
      trans('designer.tutorialPlayback.inputUnavailable'),
      { code: 'tutorial.control-disabled' },
    )
  }

  const checkbox = element.querySelector<HTMLInputElement>(
    'input[type="checkbox"]',
  )
  if (checkbox) {
    checkbox.click()
  } else {
    element.click()
  }
}

export async function performTutorialOperation(
  ctx: EditorContext,
  root: HTMLElement,
  operation: TutorialOperation,
  signal: AbortSignal,
): Promise<void> {
  const element = await findTarget(ctx, root, operation, signal)
  if (!element || signal.aborted) {
    return
  }

  await waitForTutorialDelay(350, signal)
  if (signal.aborted) {
    return
  }

  if (operation.action === 'input') {
    await fillTutorialInput(element, operation.value)
  } else if (operation.action === 'contextmenu') {
    const bounds = element.getBoundingClientRect()
    element.dispatchEvent(
      new MouseEvent('contextmenu', {
        bubbles: true,
        button: 2,
        cancelable: true,
        clientX: bounds.left + Math.min(bounds.width / 2, 50),
        clientY: bounds.top + Math.min(bounds.height / 2, 20),
      }),
    )
  } else if (operation.action === 'click') {
    clickTutorialControl(element)
  } else if (operation.action === 'command' || operation.action === 'draw') {
    if (operation.action === 'draw') {
      await waitForTutorialDelay(650, signal)
    }
    if (!signal.aborted && operation.command) {
      await ctx.commands.execute(
        operation.command,
        ...(operation.args?.(ctx) ?? []),
      )
    }
  }
  await nextTick()
  await waitForTutorialDelay(300, signal)
}
