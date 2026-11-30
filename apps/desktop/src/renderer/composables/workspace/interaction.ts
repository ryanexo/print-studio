import type { createMessageManager } from '@/renderer/services/interaction'

/** 工作区操作所需的消息反馈能力。 */
export type WorkspaceMessages = ReturnType<typeof createMessageManager>

/** 将操作失败统一反馈到工作区。 */
export function createWorkspaceFeedback(message: WorkspaceMessages) {
  function reportError(cause: unknown): void {
    message.setError(cause instanceof Error ? cause.message : String(cause))
  }

  async function run(action: () => Promise<unknown>): Promise<void> {
    message.clearError()
    try {
      await action()
    } catch (cause) {
      reportError(cause)
    }
  }

  return { error: message.errorState, reportError, run }
}

export type WorkspaceFeedback = ReturnType<typeof createWorkspaceFeedback>
