import type { TutorialOperation } from './types'

import { getTextInput } from '../services/text-input'

/** 教程自身的操作区域（播放面板与引导气泡），任何时候都可交互 */
const TUTORIAL_SURFACE_SELECTOR = '.tutorial-guide__transport, .t-guide__popup'

const POINTER_EVENTS = new Set([
  'auxclick',
  'click',
  'dblclick',
  'mousedown',
  'mouseup',
  'pointerdown',
  'pointerup',
  'touchend',
  'touchstart',
])
const KEYBOARD_EVENTS = new Set([
  'beforeinput',
  'compositionstart',
  'copy',
  'cut',
  'keydown',
  'keypress',
  'keyup',
  'paste',
])
const CONTEXT_EVENTS = new Set(['contextmenu'])
const OTHER_GUARDED_EVENTS = new Set([
  'drag',
  'dragstart',
  'drop',
  'selectstart',
  'wheel',
])

/** 教程播放期间需要拦截的全部用户输入事件 */
export const TUTORIAL_GUARDED_EVENTS: string[] = [
  ...POINTER_EVENTS,
  ...KEYBOARD_EVENTS,
  ...CONTEXT_EVENTS,
  ...OTHER_GUARDED_EVENTS,
]

/** 输入类操作中会改变界面状态、必须由教程演示完成的按键 */
const NAVIGATION_KEYS = new Set(['Escape', 'Tab'])

export interface TutorialInteractionState {
  /** 教程正在自动演示：此时一切真实用户输入都不允许 */
  executing: boolean
  operation: TutorialOperation | undefined
  /** 当前操作对应的高亮目标 */
  target: HTMLElement | undefined
}

function isInsideTutorialSurface(node: Node): boolean {
  return (
    node instanceof Element && node.closest(TUTORIAL_SURFACE_SELECTOR) !== null
  )
}

function isPrimaryPointer(event: Event): boolean {
  return !(event instanceof MouseEvent) || event.button === 0
}

function isSecondaryPointer(event: Event): boolean {
  if (event.type === 'contextmenu') {
    return true
  }

  return (
    event instanceof MouseEvent &&
    (event.button === 2 || event.ctrlKey === true)
  )
}

function isAllowedKeyboardEvent(event: Event, target: Node): boolean {
  if (event instanceof KeyboardEvent) {
    if (NAVIGATION_KEYS.has(event.key)) {
      return false
    }

    const element =
      target instanceof HTMLElement ? target : target.parentElement
    const input = element?.closest<HTMLElement>(
      'input, textarea, [role="textbox"]',
    )
    if (
      event.key === 'Enter' &&
      (!input || !getTextInput(input)?.multiline())
    ) {
      return false
    }
  }

  return true
}

/**
 * 唯一事实来源：根据当前教程操作判断一个用户输入事件是否属于「预期操作」。
 * 仅当事件落在高亮目标内、且事件类型与操作类型相符时才放行，其余一律拦截。
 */
export function isTutorialInteractionAllowed(
  event: Event,
  state: TutorialInteractionState,
): boolean {
  const eventTarget = event.target
  if (!(eventTarget instanceof Node)) {
    return false
  }

  if (isInsideTutorialSurface(eventTarget)) {
    return true
  }

  const { executing, operation, target } = state
  if (executing || !operation || !target || !target.contains(eventTarget)) {
    return false
  }

  const type = event.type
  switch (operation.action) {
    case 'click':
      if (!POINTER_EVENTS.has(type) || type === 'dblclick') {
        return false
      }

      return isPrimaryPointer(event)
    case 'contextmenu':
      if (CONTEXT_EVENTS.has(type)) {
        return true
      }

      return POINTER_EVENTS.has(type) && isSecondaryPointer(event)
    case 'input':
      if (POINTER_EVENTS.has(type)) {
        return type !== 'dblclick' && isPrimaryPointer(event)
      }
      if (KEYBOARD_EVENTS.has(type)) {
        return isAllowedKeyboardEvent(event, eventTarget)
      }

      return type === 'wheel' || type === 'selectstart'
    default:
      return false
  }
}
