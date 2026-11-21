import logoUrl from '@/assets/logo.png?inline'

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
) {
  const owner = parent.ownerDocument
  function create<K extends keyof HTMLElementTagNameMap>(
    tag: K,
    part?: string,
  ): HTMLElementTagNameMap[K] {
    const element = owner.createElement(tag)
    if (part) {
      element.className = `startup-loading__${part}`
    }
    return element
  }

  const element = create('div')
  element.className = 'startup-loading'
  element.classList.toggle('startup-loading--fullscreen', fullscreen)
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
  function requestRetry(): void {
    void onRetry?.()
  }
  retry.addEventListener('click', requestRetry)
  content.append(logo, title, statusRow, progress, hint, retry)
  element.append(content)

  const style = create('style')
  style.textContent = css
  owner.head.append(style)
  const originalPosition = parent.style.position
  const positionParent =
    !fullscreen &&
    owner.defaultView?.getComputedStyle(parent).position === 'static'
  if (positionParent) {
    parent.style.position = 'relative'
  }
  parent.append(element)

  function update(text: LoadingText): void {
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
    retry.hidden = !text.failed || !onRetry
  }

  function dispose(): void {
    retry.removeEventListener('click', requestRetry)
    element.remove()
    style.remove()
    if (positionParent && parent.style.position === 'relative') {
      parent.style.position = originalPosition
    }
  }

  return { dispose, element, update }
}
