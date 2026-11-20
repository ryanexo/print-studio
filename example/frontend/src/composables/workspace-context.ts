import type { InjectionKey } from 'vue'

import { inject } from 'vue'

import type { useWorkspace } from './use-workspace'

export const workspaceKey: InjectionKey<ReturnType<typeof useWorkspace>> =
  Symbol('workspace')
export function useWorkspaceContext(): ReturnType<typeof useWorkspace> {
  const context = inject(workspaceKey)
  if (!context) {
    throw new Error('Example workspace is not provided')
  }
  return context
}
