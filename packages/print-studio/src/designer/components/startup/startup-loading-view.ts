import logoUrl from '../../../assets/logo.png?url'
import { createBem, resolveClassPrefix } from '../../../core/bem'
import darkTheme from '../../../styles/dark-theme.css?raw'
import css from './startup-loading.css?inline'

interface LoadingText {
  failed: boolean
  hint: string
  percentage: number
  productName: string
  retry: string
  status: string
}

export function mountLoadingView(
  parent: HTMLElement,
  fullscreen: boolean,
  onRetry?: () => Promise<void> | void,
  classPrefix?: string,
) {
  const prefix = resolveClassPrefix(classPrefix)
  const elements = buildLoadingView(parent.ownerDocument, fullscreen, prefix)
  const { element, retry } = elements
  const unmount = attachLoadingView(parent, element, fullscreen)
  retry.addEventListener('click', requestRetry)

  function requestRetry(): void {
    void onRetry?.()
  }

  function update(text: LoadingText): void {
    renderLoadingView(elements, text, Boolean(onRetry))
  }

  function dispose(): void {
    retry.removeEventListener('click', requestRetry)
    unmount()
  }

  return { dispose, element, update }
}

function buildLoadingView(
  owner: Document,
  fullscreen: boolean,
  prefix: string,
) {
  const bem = createBem('startup-loading', prefix)
  function create<K extends keyof HTMLElementTagNameMap>(
    tag: K,
    part?: string,
  ): HTMLElementTagNameMap[K] {
    const element = owner.createElement(tag)
    if (part) {
      element.className = bem(part)
      element.dataset.component = `startup-loading__${part}`
    }
    return element
  }

  const element = create('div')
  element.className = [
    bem(),
    fullscreen ? bem(undefined, 'fullscreen') : '',
  ].join(' ')
  element.dataset.component = 'startup-loading'
  element.dataset.fullscreen = String(fullscreen)
  element.dataset.startupLoading = ''
  const content = create('div', 'content')

  const logo = create('img', 'mark')
  logo.src = logoUrl
  logo.draggable = false
  const title = create('h1', 'title')

  const statusRow = create('div', 'status')
  const status = create('span')
  status.setAttribute('role', 'status')
  status.setAttribute('aria-live', 'polite')
  const percentage = create('span', 'percentage')
  statusRow.append(status, percentage)

  const progress = create('div', 'progress')
  progress.setAttribute('role', 'progressbar')
  progress.setAttribute('aria-valuemin', '0')
  progress.setAttribute('aria-valuemax', '100')
  const bar = create('div', 'progress-bar')
  progress.append(bar)

  const hint = create('div', 'hint')
  const retry = create('button', 'retry')
  retry.type = 'button'

  content.append(logo, title, statusRow, progress, hint, retry)
  element.append(content)
  return {
    bar,
    element,
    hint,
    logo,
    percentage,
    progress,
    retry,
    status,
    title,
  }
}

function attachLoadingView(
  parent: HTMLElement,
  element: HTMLElement,
  fullscreen: boolean,
): () => void {
  const owner = parent.ownerDocument
  const style = owner.createElement('style')
  style.textContent = `${darkTheme.replaceAll(
    ':root',
    "[data-component='startup-loading']",
  )}\n${css}`
  owner.head.append(style)

  const originalPosition = parent.style.position
  const needsPositioning =
    !fullscreen &&
    owner.defaultView?.getComputedStyle(parent).position === 'static'
  if (needsPositioning) {
    parent.style.position = 'relative'
  }
  parent.append(element)

  return () => {
    element.remove()
    style.remove()
    if (needsPositioning && parent.style.position === 'relative') {
      parent.style.position = originalPosition
    }
  }
}

function renderLoadingView(
  elements: ReturnType<typeof buildLoadingView>,
  text: LoadingText,
  canRetry: boolean,
): void {
  const { bar, hint, logo, percentage, progress, retry, status, title } =
    elements
  logo.alt = text.productName
  title.textContent = text.productName
  status.textContent = text.status

  percentage.textContent = `${text.percentage}%`
  percentage.hidden = text.failed
  progress.hidden = text.failed
  progress.setAttribute('aria-label', text.productName)
  progress.setAttribute('aria-valuenow', String(text.percentage))
  bar.style.width = `${text.percentage}%`

  hint.textContent = text.hint
  retry.textContent = text.retry
  retry.hidden = !text.failed || !canRetry
}
