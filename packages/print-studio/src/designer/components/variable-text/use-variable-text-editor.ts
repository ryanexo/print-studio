import type { Ref } from 'vue'

import { useEventListener } from '@vueuse/core'

import type { BindingVariable } from '../../../core/binding-expression'

import { useClassPrefix } from '../../../composables/use-class-prefix'
import {
  parseBindingVariable,
  parseTemplateSegments,
} from '../../../core/binding-expression'

/** 光标落脚用的零宽字符：仅作为节点边界占位，序列化时剔除 */
const CARET_GUARD = String.fromCodePoint(0x200b)

/** 变量文本编辑器中单个绑定表达式标签（chip）的展示描述。 */
export interface VariableChipLabel {
  /** 绑定路径或表达式是否无效；为 `true` 时以错误样式高亮显示 */
  invalid?: boolean
  /** 标签上展示的简短文本 */
  label: string
  /** 鼠标悬停时显示的完整提示文本 */
  title: string
}

interface VariableTextEditorOptions {
  describe: (variable: BindingVariable) => VariableChipLabel
  editable: () => boolean
  getValue: () => string
  multiline: () => boolean
  root: Ref<HTMLElement | undefined>
  setValue: (value: string) => void
}

function isChip(node: Node | null | undefined): node is HTMLElement {
  return node instanceof HTMLElement && node.dataset.expression !== undefined
}

function isSentinel(node: Element): boolean {
  return node.hasAttribute('data-sentinel')
}

function readTextNode(node: Text): string {
  return node.data.replaceAll(CARET_GUARD, '')
}

function isGuardText(node: Node | null | undefined): boolean {
  return node instanceof Text && readTextNode(node) === ''
}

function serializeNode(node: Node, isFirst: boolean): string {
  if (node instanceof Text) {
    return readTextNode(node)
  }
  if (!(node instanceof HTMLElement)) {
    return ''
  }
  if (node.dataset.expression !== undefined) {
    return node.dataset.expression
  }
  if (isSentinel(node)) {
    return ''
  }
  if (node.tagName === 'BR') {
    return '\n'
  }

  const inner = serializeChildren(node.childNodes)
  const isBlock = node.tagName === 'DIV' || node.tagName === 'P'
  return isBlock && !isFirst ? `\n${inner}` : inner
}

function serializeChildren(children: Iterable<Node>): string {
  return [...children]
    .map((child, index) => {
      return serializeNode(child, index === 0)
    })
    .join('')
}

/**
 * 变量文本编辑器的 DOM 层：把 `{{ 路径 | 格式 }}` 表达式渲染为原子节点（chip），
 * chip 为 contenteditable=false，只能整体删除 / 替换，内部字符不可选中或编辑。
 * 字符串模型始终是唯一数据来源，DOM 仅为其投影。
 */
export function useVariableTextEditor(options: VariableTextEditorOptions) {
  const bem = useClassPrefix()
  let savedRange: null | Range = null

  function getRoot(): HTMLElement | undefined {
    return options.root.value
  }

  function serialize(): string {
    const root = getRoot()
    return root ? serializeChildren(root.childNodes) : ''
  }

  function refreshChip(chip: HTMLElement, expression: string): void {
    const variable = parseBindingVariable(
      expression.replace(/^\{\{|\}\}$/g, ''),
    )
    const description = options.describe(variable)
    chip.dataset.component = 'variable-text__chip'
    chip.dataset.invalid = String(Boolean(description.invalid))
    chip.dataset.expression = expression
    chip.textContent = description.label
    chip.title = description.title
    chip.classList.toggle(
      bem('variable-text__chip--invalid'),
      Boolean(description.invalid),
    )
  }

  function createChip(expression: string): HTMLElement {
    const chip = document.createElement('span')
    chip.className = bem('variable-text__chip')
    chip.setAttribute('contenteditable', 'false')
    chip.setAttribute('role', 'button')
    chip.setAttribute('draggable', 'false')
    refreshChip(chip, expression)
    return chip
  }

  function createNodes(text: string): Node[] {
    const normalized = options.multiline()
      ? text
      : text.replaceAll(/\r?\n/g, ' ')
    return parseTemplateSegments(normalized).map((segment) => {
      return segment.kind === 'text'
        ? document.createTextNode(segment.text)
        : createChip(segment.expression)
    })
  }

  /** 保证 chip 前后都有文本节点，Chrome / Safari 才能在其两侧放置光标 */
  function normalizeStructure(): void {
    const root = getRoot()
    if (!root) {
      return
    }

    root.querySelectorAll('[data-sentinel]').forEach((sentinel) => {
      sentinel.remove()
    })
    const children = [...root.childNodes]
    for (const child of children) {
      if (!isChip(child)) {
        continue
      }
      const previous = child.previousSibling
      const next = child.nextSibling
      if (!(previous instanceof Text)) {
        root.insertBefore(document.createTextNode(CARET_GUARD), child)
      } else if (previous.length === 0) {
        previous.data = CARET_GUARD
      }
      if (!next) {
        root.append(document.createTextNode(CARET_GUARD))
      } else if (next instanceof Text && next.length === 0) {
        next.data = CARET_GUARD
      }
    }
    if (serialize().endsWith('\n')) {
      const sentinel = document.createElement('br')
      sentinel.dataset.sentinel = ''
      root.append(sentinel)
    }
  }

  function render(value: string): void {
    const root = getRoot()
    if (!root) {
      return
    }
    root.replaceChildren(...createNodes(value))
    normalizeStructure()
    savedRange = null
  }

  /** 外部值变化时同步到 DOM；与当前 DOM 一致时不动，避免打断光标 */
  function syncFromValue(): void {
    const value = options.getValue()
    if (value !== serialize()) {
      render(value)
    }
  }

  /** 展示名依赖（数据源、类型）变化时刷新全部 chip，不改变内容 */
  function refreshChips(): void {
    getRoot()
      ?.querySelectorAll<HTMLElement>('[data-expression]')
      .forEach((chip) => {
        refreshChip(chip, chip.dataset.expression ?? '')
      })
  }

  /** 删除或恢复浏览器编辑历史时，空编辑区或末尾空行可能出现用于放置光标的 BR。 */
  function removeNativePlaceholder(): void {
    const root = getRoot()
    if (!root) {
      return
    }

    const nodes = [...root.childNodes].filter((node) => {
      return (
        !isGuardText(node) && !(node instanceof HTMLElement && isSentinel(node))
      )
    })
    const last = nodes.at(-1)
    const previous = nodes.at(-2)
    if (
      last instanceof HTMLBRElement &&
      (!previous ||
        (previous instanceof Text && readTextNode(previous).endsWith('\n')))
    ) {
      last.remove()
    }
  }

  function onInput(event: Event): void {
    if (!options.editable()) {
      return
    }

    if (event instanceof InputEvent) {
      if (event.isComposing) {
        options.setValue(serialize())
        return
      }

      const { inputType } = event
      if (
        inputType.startsWith('delete') ||
        inputType === 'historyUndo' ||
        inputType === 'historyRedo'
      ) {
        removeNativePlaceholder()
      }
    }
    commitChange()
  }

  function commitChange(): void {
    if (!options.editable()) {
      return
    }

    normalizeStructure()
    options.setValue(serialize())
  }

  function replaceText(value: string): void {
    if (!options.editable()) {
      return
    }

    render(value)
    commitChange()
  }

  function isInsideRoot(node: Node | null): boolean {
    const root = getRoot()
    return Boolean(root && node && root.contains(node))
  }

  function saveSelection(): void {
    const selection = document.getSelection()
    if (!selection || selection.rangeCount === 0) {
      return
    }
    const range = selection.getRangeAt(0)
    if (isInsideRoot(range.commonAncestorContainer)) {
      savedRange = range.cloneRange()
    }
  }

  function resolveInsertionRange(): null | Range {
    const root = getRoot()
    if (!root) {
      return null
    }
    const selection = document.getSelection()
    if (selection && selection.rangeCount > 0) {
      const current = selection.getRangeAt(0)
      if (isInsideRoot(current.commonAncestorContainer)) {
        return current
      }
    }
    if (savedRange && isInsideRoot(savedRange.commonAncestorContainer)) {
      return savedRange
    }
    const range = document.createRange()
    range.selectNodeContents(root)
    range.collapse(false)
    return range
  }

  /** 测量当前输入端点；焦点移到插入按钮后仍使用原选区。 */
  function getCaretBounds(): DOMRect | undefined {
    const range = resolveInsertionRange()?.cloneRange()
    if (!range) {
      return
    }
    const selection = document.getSelection()
    if (
      selection?.focusNode &&
      range.isPointInRange(selection.focusNode, selection.focusOffset)
    ) {
      range.setStart(selection.focusNode, selection.focusOffset)
      range.collapse(true)
    } else {
      range.collapse(false)
    }

    if (range.startContainer instanceof Element) {
      const { startContainer, startOffset } = range
      const next = startContainer.childNodes[startOffset]
      const previous = startContainer.childNodes[startOffset - 1]
      if (next instanceof HTMLBRElement) {
        const { height, x, y } = next.getBoundingClientRect()
        return new DOMRect(x, y, 0, height)
      }
      if (next instanceof Text) {
        range.setStart(next, 0)
      } else if (previous instanceof Text) {
        range.setStart(previous, previous.length)
      } else if (previous instanceof HTMLElement) {
        const { height, right, y } = previous.getBoundingClientRect()
        return new DOMRect(right, y, 0, height)
      }
      range.collapse(true)
    }

    const rect = range.getBoundingClientRect?.()
    return rect?.height ? rect : undefined
  }

  function placeCaretAfter(node: Node): void {
    const range = document.createRange()
    range.setStartAfter(node)
    range.collapse(true)
    const selection = document.getSelection()
    selection?.removeAllRanges()
    selection?.addRange(range)
    savedRange = range.cloneRange()
  }

  function insertNodes(nodes: Node[]): void {
    const range = resolveInsertionRange()
    const lastNode = nodes.at(-1)
    if (!range || !lastNode) {
      return
    }

    range.deleteContents()
    const fragment = document.createDocumentFragment()
    fragment.append(...nodes)
    range.insertNode(fragment)
    normalizeStructure()
    placeCaretAfter(lastNode)
    options.setValue(serialize())
  }

  function focusEnd(point?: Pick<MouseEvent, 'clientX' | 'clientY'>): void {
    const root = getRoot()
    if (!root) {
      return
    }

    root.focus({ preventScroll: true })
    const range = findCaretInClippedEditor(root, point) ?? createEndRange(root)
    if (range.startContainer === root) {
      const offset = range.startOffset
      const previous = root.childNodes[offset - 1]
      const next = root.childNodes[offset]
      if (previous instanceof Text) {
        range.setStart(previous, previous.length)
      } else if (next instanceof Text) {
        range.setStart(next, 0)
      }
      range.collapse(true)
    }
    const selection = document.getSelection()
    selection?.removeAllRanges()
    selection?.addRange(range)
    savedRange = range.cloneRange()
  }

  function createEndRange(root: HTMLElement): Range {
    const range = document.createRange()
    const sentinel = root.lastElementChild
    if (sentinel && isSentinel(sentinel)) {
      range.setStartBefore(sentinel)
    } else {
      range.selectNodeContents(root)
    }
    range.collapse(false)
    root.scrollTop = root.scrollHeight
    return range
  }

  function findCaretInClippedEditor(
    root: HTMLElement,
    point?: Pick<MouseEvent, 'clientX' | 'clientY'>,
  ): Range | undefined {
    if (!point) {
      return
    }

    const { clientX, clientY } = point
    const { left, right } = root.getBoundingClientRect()
    const hit = document.elementFromPoint(clientX, clientY)
    if (
      !root.contains(hit) ||
      (root.contains(document.elementFromPoint(left + 1, clientY)) &&
        root.contains(document.elementFromPoint(right - 1, clientY)))
    ) {
      return
    }

    const position = document.caretPositionFromPoint?.(clientX, clientY)
    const range = position
      ? document.createRange()
      : document.caretRangeFromPoint?.(clientX, clientY)
    if (position && range) {
      range.setStart(position.offsetNode, position.offset)
      range.collapse(true)
    }
    if (range && root.contains(range.startContainer)) {
      const chip = (
        range.startContainer instanceof Element
          ? range.startContainer
          : range.startContainer.parentElement
      )?.closest('[data-expression]')
      if (chip && root.contains(chip)) {
        const bounds = chip.getBoundingClientRect()
        if (clientX < (bounds.left + bounds.right) / 2) {
          range.setStartBefore(chip)
        } else {
          range.setStartAfter(chip)
        }
        range.collapse(true)
      }
      return range
    }
  }

  /** 聚焦会把光标重置到开头，先取原位置，聚焦后再还原 */
  function focus(): void {
    const range = resolveInsertionRange()?.cloneRange()
    getRoot()?.focus()
    if (range) {
      const selection = document.getSelection()
      selection?.removeAllRanges()
      selection?.addRange(range)
    }
  }

  function select(): void {
    focus()
    const root = getRoot()
    if (!root) {
      return
    }

    const range = document.createRange()
    range.selectNodeContents(root)
    const selection = document.getSelection()
    selection?.removeAllRanges()
    selection?.addRange(range)
    saveSelection()
  }

  /** 在光标处插入文本；文本中的变量表达式会被还原为原子节点 */
  function insertText(text: string): void {
    focus()
    insertNodes(createNodes(text))
  }

  function removeChip(chip: HTMLElement): void {
    const anchor = chip.previousSibling ?? chip.parentNode
    chip.remove()
    normalizeStructure()
    if (anchor) {
      placeCaretAfter(anchor)
    }
    options.setValue(serialize())
  }

  function updateChip(chip: HTMLElement, expression: string): void {
    refreshChip(chip, expression)
    options.setValue(serialize())
  }

  /** 光标紧邻的 chip（跳过零宽占位）；中间有可见字符时返回 null */
  function findAdjacentChip(direction: 'backward' | 'forward') {
    const selection = document.getSelection()
    if (!selection || selection.rangeCount === 0 || !selection.isCollapsed) {
      return null
    }

    const { startContainer, startOffset } = selection.getRangeAt(0)
    if (!isInsideRoot(startContainer)) {
      return null
    }

    let sibling: Node | null | undefined
    if (startContainer.nodeType === Node.TEXT_NODE) {
      const text = startContainer.textContent ?? ''
      const side =
        direction === 'backward'
          ? text.slice(0, startOffset)
          : text.slice(startOffset)
      if (side.replaceAll(CARET_GUARD, '') !== '') {
        return null
      }
      sibling =
        direction === 'backward'
          ? startContainer.previousSibling
          : startContainer.nextSibling
    } else {
      sibling =
        direction === 'backward'
          ? startContainer.childNodes[startOffset - 1]
          : startContainer.childNodes[startOffset]
    }

    while (isGuardText(sibling)) {
      sibling =
        direction === 'backward'
          ? sibling?.previousSibling
          : sibling?.nextSibling
    }
    return isChip(sibling) ? sibling : null
  }

  function removeAdjacentChip(
    direction: 'backward' | 'forward',
    event: KeyboardEvent,
  ): void {
    const chip = findAdjacentChip(direction)
    if (!chip) {
      return
    }
    event.preventDefault()
    removeChip(chip)
  }

  function insertLineBreak(): void {
    if (options.multiline()) {
      insertNodes([document.createTextNode('\n')])
    }
  }

  function serializeSelection(): string {
    const selection = document.getSelection()
    if (!selection || selection.rangeCount === 0) {
      return ''
    }
    const fragment = selection.getRangeAt(0).cloneContents()
    return serializeChildren(fragment.childNodes)
  }

  function onCopy(event: ClipboardEvent): void {
    const text = serializeSelection()
    if (!text) {
      return
    }
    event.preventDefault()
    event.clipboardData?.setData('text/plain', text)
  }

  function onCut(event: ClipboardEvent): void {
    if (!options.editable()) {
      onCopy(event)
      return
    }

    const text = serializeSelection()
    if (!text) {
      return
    }
    event.preventDefault()
    event.clipboardData?.setData('text/plain', text)
    document.getSelection()?.getRangeAt(0).deleteContents()
    commitChange()
  }

  function onPaste(event: ClipboardEvent): void {
    event.preventDefault()
    if (!options.editable()) {
      return
    }

    const text = event.clipboardData?.getData('text/plain') ?? ''
    if (text) {
      insertNodes(createNodes(text))
    }
  }

  useEventListener(document, 'selectionchange', saveSelection)

  return {
    commitChange,
    focus,
    focusEnd,
    getCaretBounds,
    insertLineBreak,
    insertText,
    onCopy,
    onCut,
    onInput,
    onPaste,
    refreshChips,
    removeAdjacentChip,
    removeChip,
    replaceText,
    select,
    serialize,
    syncFromValue,
    updateChip,
  }
}
