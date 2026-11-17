import type { EditorContext } from '../context/editor-context'

export interface GuideTargetContext {
  editor: EditorContext
  params: Readonly<Record<string, number | string | undefined>>
  root: HTMLElement
  signal: AbortSignal
}

export interface GuideTarget {
  ensureMounted?: (context: GuideTargetContext) => Promise<boolean>
  ensureVisible?: (context: GuideTargetContext) => Promise<boolean>
  getElement?: (context: GuideTargetContext) => HTMLElement | null
  id: string
  selector?: string
  waitForElement?: (context: GuideTargetContext) => Promise<HTMLElement | null>
}

export type PluginGuideTargetContext = Omit<GuideTargetContext, 'editor'>

export interface PluginGuideTarget {
  ensureMounted?: (context: PluginGuideTargetContext) => Promise<boolean>
  ensureVisible?: (context: PluginGuideTargetContext) => Promise<boolean>
  getElement?: (context: PluginGuideTargetContext) => HTMLElement | null
  id: string
  selector?: string
  waitForElement?: (
    context: PluginGuideTargetContext,
  ) => Promise<HTMLElement | null>
}

export class GuideRegistry {
  #entries = new Map<string, GuideTarget[]>()

  get(id: string): GuideTarget | undefined {
    return this.#entries.get(id)?.at(-1)
  }

  register(target: GuideTarget): () => void {
    if (!target.id) {
      throw new Error('Guide target ID is required')
    }

    const entries = this.#entries.get(target.id) ?? []
    entries.push(target)
    this.#entries.set(target.id, entries)

    return () => {
      const index = entries.indexOf(target)
      if (index < 0) {
        return
      }
      entries.splice(index, 1)
      if (entries.length === 0) {
        this.#entries.delete(target.id)
      }
    }
  }
}
