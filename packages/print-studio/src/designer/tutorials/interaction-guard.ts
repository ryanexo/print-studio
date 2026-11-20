/** 教程自身的操作区域（播放面板与引导气泡），任何时候都可交互 */
const TUTORIAL_SURFACE_SELECTOR =
  '.tutorial-guide__transport, .tutorial-guide__popup'

/** 教程播放期间需要拦截的全部用户输入事件。 */
export const TUTORIAL_GUARDED_EVENTS = [
  'auxclick',
  'click',
  'dblclick',
  'mousedown',
  'mousemove',
  'mouseup',
  'pointerdown',
  'pointermove',
  'pointerup',
  'touchend',
  'touchmove',
  'touchstart',
  'beforeinput',
  'compositionstart',
  'compositionupdate',
  'compositionend',
  'input',
  'change',
  'copy',
  'cut',
  'keydown',
  'keypress',
  'keyup',
  'paste',
  'contextmenu',
  'drag',
  'dragstart',
  'dragover',
  'drop',
  'selectstart',
  'wheel',
]

export function isTutorialInteractionAllowed(event: Event): boolean {
  return event.composedPath().some((node) => {
    return (
      node instanceof Element &&
      node.closest(TUTORIAL_SURFACE_SELECTOR) !== null
    )
  })
}
