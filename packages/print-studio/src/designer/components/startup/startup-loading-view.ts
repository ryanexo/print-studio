import type { StartupStage } from '../../types'

import { createBem, resolveClassPrefix } from '../../../core/bem'
import darkTheme from '../../../styles/dark-theme.css?raw'
import css from './startup-loading.css?inline'

const STAGE_PROGRESS: Record<StartupStage, number> = {
  designer: 60,
  modules: 10,
  ready: 100,
  workspace: 95,
}

/** 加载界面的布局、品牌资源与文案配置。 */
export interface LoadingViewOptions {
  classPrefix?: string
  fullscreen?: boolean
  logoUrl: string
  onRetry?: () => Promise<void> | void
  translate: (
    key: 'failed' | 'hint' | 'productName' | 'reload' | 'retry' | StartupStage,
  ) => string
}

export function mountLoadingView(
  parent: HTMLElement,
  options: LoadingViewOptions,
) {
  const {
    classPrefix,
    fullscreen = false,
    logoUrl,
    onRetry,
    translate,
  } = options
  const prefix = resolveClassPrefix(classPrefix)
  const elements = buildLoadingView(
    parent.ownerDocument,
    fullscreen,
    prefix,
    logoUrl,
  )
  const { element, retry } = elements
  const unmount = attachLoadingView(parent, element, fullscreen)
  retry.addEventListener('click', requestRetry)

  function requestRetry(): void {
    void onRetry?.()
  }

  function update(stage: StartupStage, failed = false): void {
    const { bar, hint, logo, percentage, progress, status, title } = elements
    const productName = translate('productName')
    const progressValue = String(STAGE_PROGRESS[stage])
    logo.alt = productName
    title.textContent = productName
    status.textContent = translate(failed ? 'failed' : stage)
    percentage.textContent = `${progressValue}%`
    percentage.hidden = failed
    progress.hidden = failed
    progress.setAttribute('aria-label', productName)
    progress.setAttribute('aria-valuenow', progressValue)
    bar.style.width = `${progressValue}%`
    hint.textContent = translate('hint')
    retry.textContent = translate(fullscreen ? 'reload' : 'retry')
    retry.hidden = !failed || !onRetry
  }

  function setRetryPending(pending: boolean): void {
    retry.disabled = pending
  }

  function dispose(): void {
    retry.removeEventListener('click', requestRetry)
    unmount()
  }

  return { dispose, element, setRetryPending, update }
}

function buildLoadingView(
  owner: Document,
  fullscreen: boolean,
  prefix: string,
  logoUrl: string,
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
