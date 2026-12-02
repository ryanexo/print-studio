import { nextTick } from 'vue'

import type { EditorContext } from '../context/editor-context'
import type { GuideTargetContext } from './guide-registry'
import type { TutorialOperation, TutorialTarget } from './types'

import { DesignerException } from '../../core/errors'
import { trans } from '../../locales/runtime'
import { resolveTextInput } from '../services/text-input'
import { finishElementCreation } from '../tools'

function candidateTarget(
  ctx: EditorContext,
  root: HTMLElement,
  target: TutorialTarget,
  signal: AbortSignal,
): HTMLElement | null {
  const provider = target.id ? ctx.guides.get(target.id) : undefined
  if (!provider) {
    return null
  }
  const context: GuideTargetContext = {
    editor: ctx,
    params: target.params ?? {},
    root,
    signal,
  }
  if (provider.getElement) {
    return provider.getElement(context)
  }
  return provider.selector
    ? root.querySelector<HTMLElement>(provider.selector)
    : null
}

export function resolveTutorialTarget(
  ctx: EditorContext,
  root: HTMLElement,
  target: TutorialTarget,
): HTMLElement | undefined {
  if (target.id) {
    const candidate = candidateTarget(
      ctx,
      root,
      target,
      new AbortController().signal,
    )
    const element =
      target.input && candidate
        ? resolveTextInput(candidate)?.element
        : candidate
    return element && isVisible(element) ? element : undefined
  }
  const owner = root.ownerDocument
  const store = ctx.store()
  let selector = target.selector
  if (!selector) {
    return undefined
  }
  let container: ParentNode = root
  if (selector.startsWith('$dialog')) {
    const dialogs = [
      ...owner.querySelectorAll<HTMLElement>(
        '[data-dialog-host][data-dialog-active="true"] [data-dialog-panel]',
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
    selector.startsWith('[data-select-option]') ||
    selector.startsWith('[data-context-menu]') ||
    selector.startsWith('[data-command=')
  ) {
    container = owner
  }
  const elements = [...container.querySelectorAll<HTMLElement>(selector)]
  if (container === root && root.matches(selector)) {
    elements.unshift(root)
  }
  const targets = target.input
    ? elements.flatMap((element) => resolveTextInput(element)?.element ?? [])
    : elements
  return targets.find(
    (element) =>
      isVisible(element) &&
      (!target.text || element.textContent?.trim() === target.text),
  )
}

function isVisible(element: Element): boolean {
  return (
    element instanceof Element &&
    element.isConnected &&
    !element.closest('[data-dialog-host][data-dialog-active="false"]') &&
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

export async function findTarget(
  ctx: EditorContext,
  root: HTMLElement,
  operation: TutorialOperation,
  signal: AbortSignal,
  attempts = 60,
): Promise<HTMLElement | undefined> {
  const provider = operation.target.id
    ? ctx.guides.get(operation.target.id)
    : undefined
  const context: GuideTargetContext = {
    editor: ctx,
    params: operation.target.params ?? {},
    root,
    signal,
  }
  if (provider && !resolveTutorialTarget(ctx, root, operation.target)) {
    const ensureMounted = provider.ensureMounted
    if (
      !candidateTarget(ctx, root, operation.target, signal)?.isConnected &&
      ensureMounted
    ) {
      const mounted = await boundedGuideTask(
        (taskSignal) => {
          return ensureMounted({ ...context, signal: taskSignal })
        },
        signal,
        attempts * 50,
      )
      if (mounted === undefined && !signal.aborted) {
        throw new DesignerException(
          trans('designer.tutorialPlayback.targetUnavailable', {
            action: operation.title,
          }),
          { code: 'tutorial.target-unavailable' },
        )
      }
    }
    const ensureVisible = provider.ensureVisible
    if (
      !signal.aborted &&
      !resolveTutorialTarget(ctx, root, operation.target) &&
      ensureVisible
    ) {
      const shown = await boundedGuideTask(
        (taskSignal) => {
          return ensureVisible({ ...context, signal: taskSignal })
        },
        signal,
        attempts * 50,
      )
      if (shown === undefined && !signal.aborted) {
        throw new DesignerException(
          trans('designer.tutorialPlayback.targetUnavailable', {
            action: operation.title,
          }),
          { code: 'tutorial.target-unavailable' },
        )
      }
    }
    if (!signal.aborted) {
      await nextTick()
      const waitForElement = provider.waitForElement
      if (
        !resolveTutorialTarget(ctx, root, operation.target) &&
        waitForElement
      ) {
        const waited = await boundedGuideTask(
          (taskSignal) => {
            return waitForElement({ ...context, signal: taskSignal })
          },
          signal,
          attempts * 50,
        )
        const element =
          operation.target.input && waited
            ? resolveTextInput(waited)?.element
            : waited
        if (element && isVisible(element)) {
          element.scrollIntoView({ block: 'nearest', inline: 'nearest' })
          return element
        }
      }
    }
  }
  for (let attempt = 0; attempt < attempts; attempt += 1) {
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

async function boundedGuideTask<T>(
  task: (signal: AbortSignal) => Promise<T>,
  signal: AbortSignal,
  timeout: number,
): Promise<T | undefined> {
  if (signal.aborted) {
    return undefined
  }
  const taskController = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  let settled = false

  return new Promise<T | undefined>((resolve, reject) => {
    function cleanup(): void {
      if (timer !== undefined) {
        clearTimeout(timer)
      }
      signal.removeEventListener('abort', handleAbort)
    }

    function complete(value: T | undefined): void {
      if (settled) {
        return
      }
      settled = true
      cleanup()
      resolve(value)
    }

    function fail(error: unknown): void {
      if (settled) {
        return
      }
      settled = true
      cleanup()
      reject(error)
    }

    function handleAbort(): void {
      taskController.abort()
      complete(undefined)
    }

    function handleTimeout(): void {
      taskController.abort()
      complete(undefined)
    }

    signal.addEventListener('abort', handleAbort, { once: true })
    timer = setTimeout(handleTimeout, timeout)
    try {
      const pending = task(taskController.signal)
      pending.then(complete, fail)
    } catch (error) {
      fail(error)
    }
  })
}

async function fillTutorialInput(
  element: HTMLElement,
  value = '',
): Promise<void> {
  const control = resolveTextInput(element)
  if (!control || !control.editable()) {
    throw new DesignerException(
      trans('designer.tutorialPlayback.inputUnavailable'),
      { code: 'tutorial.input-unavailable' },
    )
  }

  const input = control.element
  setTutorialFocus(input, true)
  control.write(value)
  input.dispatchEvent(new Event('input', { bubbles: true }))
  input.dispatchEvent(new Event('change', { bubbles: true }))
  await nextTick()
  setTutorialFocus(input, false)
}

/**
 * 演示输入必须与真实输入产生相同的焦点事件：不少字段在 blur 时才提交。
 * 页面未获得系统焦点（如窗口在后台、预览窗格）时，原生 focus() / blur() 不派发焦点事件，
 * 此时补发等价事件，保证「输入 → 失焦提交」链路完整。
 */
function setTutorialFocus(input: HTMLElement, focused: boolean): void {
  const [type, bubbling] = focused ? ['focus', 'focusin'] : ['blur', 'focusout']
  let dispatched = false
  const mark = (): void => {
    dispatched = true
  }
  input.addEventListener(type, mark, { once: true })
  if (focused) {
    input.focus()
  } else {
    input.blur()
  }
  input.removeEventListener(type, mark)
  if (!dispatched) {
    input.dispatchEvent(new FocusEvent(type))
    input.dispatchEvent(new FocusEvent(bubbling, { bubbles: true }))
  }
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

/** 执行单步教程操作时的控制选项。 */
export interface TutorialPerformOptions {
  /** 是否处于上下文恢复重放模式；为 `true` 时跳过演示停顿并缩短目标等待次数。 */
  replay?: boolean
}

async function fillTutorialInputs(
  ctx: EditorContext,
  root: HTMLElement,
  operation: TutorialOperation,
  signal: AbortSignal,
  attempts: number,
): Promise<void> {
  for (const input of operation.inputs ?? []) {
    const target = await findTarget(
      ctx,
      root,
      { ...operation, target: input.target },
      signal,
      attempts,
    )
    if (!target || signal.aborted) {
      return
    }

    if (input.value === undefined) {
      clickTutorialControl(target)
      await nextTick()
    } else {
      await fillTutorialInput(target, input.value)
    }
  }
}

function elementExists(ctx: EditorContext, id: string): boolean {
  return ctx.store().element.find(id) !== null
}

/**
 * 演示绘制必须与真实绘制（`element.commitDraft`）产生相同的界面结果：元素落入页面并成为选中项。
 * 后续操作（右键菜单、元素设置等）依赖选中态才能交互；仅创建不选中时，
 * 非内联编辑类元素在创建工具下不可交互，右键菜单不会出现。
 * 恢复重放时元素已存在则不重复创建，但仍恢复选中态。
 */
async function drawTutorialElement(
  ctx: EditorContext,
  operation: TutorialOperation,
): Promise<void> {
  const { elementId } = operation
  if (operation.command && !(elementId && elementExists(ctx, elementId))) {
    await ctx.commands.execute(
      operation.command,
      ...(operation.args?.(ctx) ?? []),
    )
  }
  if (elementId && elementExists(ctx, elementId)) {
    await ctx.commands.execute('selection.set', [elementId])
    const node = ctx.store().element.get(elementId)
    if (node) {
      finishElementCreation(ctx.store(), node.type)
    }
  }
}

export async function performTutorialOperation(
  ctx: EditorContext,
  root: HTMLElement,
  operation: TutorialOperation,
  signal: AbortSignal,
  options: TutorialPerformOptions = {},
): Promise<void> {
  const replay = options.replay === true
  const pause = (duration: number) =>
    replay ? Promise.resolve() : waitForTutorialDelay(duration, signal)
  const element = await findTarget(
    ctx,
    root,
    operation,
    signal,
    replay ? 20 : 60,
  )
  if (!element || signal.aborted) {
    return
  }

  await pause(350)
  if (signal.aborted) {
    return
  }

  if (operation.action === 'input') {
    if (operation.inputs) {
      await fillTutorialInputs(ctx, root, operation, signal, replay ? 20 : 60)
    } else {
      await fillTutorialInput(element, operation.value)
    }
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
  } else if (operation.action === 'draw') {
    await pause(650)
    if (!signal.aborted) {
      await drawTutorialElement(ctx, operation)
    }
  } else if (operation.action === 'command') {
    if (!signal.aborted && operation.command) {
      await ctx.commands.execute(
        operation.command,
        ...(operation.args?.(ctx) ?? []),
      )
    }
  }
  await nextTick()
  await pause(300)
}

/**
 * 流程恢复：当前操作所需的界面或数据上下文缺失时，
 * 先关闭残留界面，再按分组重放前置操作，使目标重新出现。
 * - 当前操作引用的教程元素若由其他分组生成，先重放该生成分组（已存在的元素不会重复创建）；
 * - 随后重放当前分组中位于当前操作之前的全部操作。
 * 每个分组都从稳定状态开始，且提交类操作位于分组末尾，因此重放不会重复提交。
 */
export async function restoreTutorialContext(
  ctx: EditorContext,
  root: HTMLElement,
  operations: TutorialOperation[],
  index: number,
  signal: AbortSignal,
): Promise<void> {
  const current = operations[index]
  if (!current) {
    return
  }
  const ui = ctx.store().ui
  async function replayRange(from: number, to: number): Promise<void> {
    for (let cursor = from; cursor < to && !signal.aborted; cursor += 1) {
      const operation = operations[cursor]
      if (operation.action !== 'inspect') {
        await performTutorialOperation(ctx, root, operation, signal, {
          replay: true,
        })
      }
    }
  }

  async function closeTransientUi(): Promise<void> {
    ui.closeDialog()
    ui.closeContextMenu()
    await nextTick()
  }

  async function restoreRequiredContext(): Promise<void> {
    if (
      current.requires !== 'template-edit' ||
      ctx.store().template.editingTemplate
    ) {
      return
    }

    for (const [position, operation] of operations.entries()) {
      if (operation.provides === current.requires) {
        await replayRange(position, position + 1)
      }
    }
    await closeTransientUi()
  }

  const groupStart = operations.findIndex(
    (operation) => operation.group === current.group,
  )
  const referencedElementId =
    current.target.id === 'canvas.element'
      ? String(current.target.params?.id ?? '')
      : undefined
  const producerIndex = referencedElementId
    ? operations.findIndex(
        (operation) => operation.elementId === referencedElementId,
      )
    : -1

  await closeTransientUi()
  await restoreRequiredContext()
  if (
    referencedElementId &&
    producerIndex >= 0 &&
    producerIndex < groupStart &&
    !elementExists(ctx, referencedElementId)
  ) {
    const producerGroup = operations[producerIndex].group
    const start = operations.findIndex((item) => item.group === producerGroup)
    let end = start
    while (operations[end + 1]?.group === producerGroup) {
      end += 1
    }
    await replayRange(start, end + 1)
    await closeTransientUi()
  }
  await replayRange(groupStart, index)
}
