import type { EditorContext } from '../context/editor-context'
import type { createDataSourceStore } from '../stores/data-source-store'
import type { createDocumentStore } from '../stores/document-store'
import type { createElementStore } from '../stores/element-store'
import type { createFollowBlockStore } from '../stores/follow-block-store'
import type { createPageStore } from '../stores/page-store'
import type { createRepeatGroupStore } from '../stores/repeat-group-store'
import type { createTemplateStore } from '../stores/template-store'
import type { createViewStore } from '../stores/view-store'

export interface TutorialEditor {
  dataSource: Pick<ReturnType<typeof createDataSourceStore>, 'upsert'>
  document: Pick<ReturnType<typeof createDocumentStore>, 'data' | 'rename'>
  element: Pick<ReturnType<typeof createElementStore>, 'add'>
  followBlock: Pick<ReturnType<typeof createFollowBlockStore>, 'create'>
  page: Pick<ReturnType<typeof createPageStore>, 'add' | 'setActive' | 'update'>
  repeatGroup: Pick<ReturnType<typeof createRepeatGroupStore>, 'create'>
  template: Pick<
    ReturnType<typeof createTemplateStore>,
    | 'applyToPages'
    | 'create'
    | 'enterEdit'
    | 'exitEdit'
    | 'update'
    | 'updatePage'
  >
  view: Pick<ReturnType<typeof createViewStore>, 'updateSettings'>
}

export interface TutorialDefinition {
  height: number
  id: string
  itemCount: number
  width: number
}

export interface TutorialStep {
  apply?: (editor: TutorialEditor, course: TutorialDefinition) => void
  id: string
  target: 'canvas' | 'menu'
}

export interface TutorialTarget {
  selector: string
  text?: string
}

export interface TutorialOperation {
  action: 'click' | 'command' | 'contextmenu' | 'draw' | 'input' | 'inspect'
  args?: (context: EditorContext) => unknown[]
  body: string
  command?: string
  drawing?: { height: number; width: number; x: number; y: number }
  id: string
  target: TutorialTarget
  title: string
  value?: string
}

export type TutorialScript = (() => TutorialOperation[]) | TutorialOperation[]
