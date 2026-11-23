import css from 'virtual:print-studio-standalone-styles'
import { watchEffect } from 'vue'

import { installBrowserErrors } from '@/components/error-fallback/browser'
import { resolveClassPrefix } from '@/core/bem'
import { i18n, trans } from '@/locales/runtime'

import type { DesignerFrameProps } from './view'

import { mirrorDevelopmentStyles, prefixStyles } from './class-prefix-styles'
import { mountDesignerView } from './view'

const activeDocuments = new WeakSet<Document>()

export function mountStandaloneView(
  container: HTMLElement,
  props: DesignerFrameProps,
): () => void {
  const owner = container.ownerDocument
  if (activeDocuments.has(owner)) {
    throw new Error('A standalone designer is already mounted in this document')
  }

  const classPrefix = resolveClassPrefix(
    props.classPrefix ?? props.context?.classPrefix,
  )
  const style = owner.createElement('style')
  style.textContent = prefixStyles(css, classPrefix)
  owner.head.append(style)
  const stopDevelopmentStyles = import.meta.env.DEV
    ? mirrorDevelopmentStyles(owner, classPrefix)
    : undefined
  const root = owner.documentElement
  const originalAttributes = new Map(
    ['lang', 'theme-mode', 'data-theme'].map((name) => [
      name,
      root.getAttribute(name),
    ]),
  )
  const originalTitle = owner.title
  const originalColorScheme = root.style.colorScheme
  root.setAttribute('theme-mode', 'dark')
  root.dataset.theme = 'dark'
  const stopTitleSync = watchEffect(() => {
    root.lang = i18n.global.locale.value
    owner.title = trans('app.app.browserTitle')
  })
  const context = props.context
  const view = owner.defaultView
  const stopErrors =
    context && view
      ? installBrowserErrors(context.errors, { target: view })
      : undefined
  if (import.meta.env.DEV && view && context) {
    Object.assign(view, { __designer: context })
  }
  const workspace = owner.createElement('div')
  workspace.style.height = '100%'
  container.append(workspace)
  let disposeView: (() => void) | undefined
  function dispose(): void {
    try {
      disposeView?.()
    } finally {
      stopErrors?.()
      activeDocuments.delete(owner)
      stopTitleSync()
      workspace.remove()
      stopDevelopmentStyles?.()
      style.remove()
      for (const [name, value] of originalAttributes) {
        if (value === null) {
          root.removeAttribute(name)
        } else {
          root.setAttribute(name, value)
        }
      }
      owner.title = originalTitle
      root.style.colorScheme = originalColorScheme
      if (
        import.meta.env.DEV &&
        view &&
        Reflect.get(view, '__designer') === context
      ) {
        Reflect.deleteProperty(view, '__designer')
      }
    }
  }
  activeDocuments.add(owner)
  try {
    disposeView = mountDesignerView(workspace, props)
    return dispose
  } catch (error) {
    dispose()
    throw error
  }
}
