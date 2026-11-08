import {
  getCurrentScope,
  hasInjectionContext,
  inject,
  onScopeDispose,
} from 'vue'

import type { DesignStudio, PrintStudioOptions } from '@/studio-types'

import type { EditorContext } from '../context/editor-context'

import { EditorContextKey } from '../context/editor-runtime'
import { createStudioFacade } from './print-studio'

export interface UsePrintStudioOptions extends PrintStudioOptions {
  context?: EditorContext
}

export function usePrintStudio(
  options: UsePrintStudioOptions = {},
): DesignStudio {
  const inherited = hasInjectionContext()
    ? inject(EditorContextKey, null)
    : null
  const studio = createStudioFacade(
    options,
    options.context ?? inherited ?? undefined,
  )
  if (getCurrentScope()) {
    onScopeDispose(studio.dispose)
  }
  return studio
}
