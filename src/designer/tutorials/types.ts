import type { EditorContext } from '../context/editor-context'
import type { createDataSourceStore } from '../stores/data-source-store'
import type { createDocumentStore } from '../stores/document-store'
import type { createElementStore } from '../stores/element-store'
import type { createFollowBlockStore } from '../stores/follow-block-store'
import type { createPageStore } from '../stores/page-store'
import type { createTemplateStore } from '../stores/template-store'
import type { createViewStore } from '../stores/view-store'

export interface TutorialEditor {
  dataSource: Pick<ReturnType<typeof createDataSourceStore>, 'upsert'>
  document: Pick<ReturnType<typeof createDocumentStore>, 'data' | 'rename'>
  element: Pick<ReturnType<typeof createElementStore>, 'add' | 'updateProps'>
  followBlock: Pick<ReturnType<typeof createFollowBlockStore>, 'create'>
  page: Pick<ReturnType<typeof createPageStore>, 'add' | 'setActive' | 'update'>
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
  id?: string
  input?: boolean
  params?: Record<string, number | string | undefined>
  selector?: string
  text?: string
}

export type TutorialContextKey = 'template-edit'

export interface TutorialOperation {
  action: 'click' | 'command' | 'contextmenu' | 'draw' | 'input' | 'inspect'
  args?: (context: EditorContext) => unknown[]
  body: string
  command?: string
  drawing?: { height: number; width: number; x: number; y: number }
  /** 该操作产出的教程元素 id，用于恢复选区并避免重放时重复创建。 */
  elementId?: string
  /** 流程分组：同组操作共享一段界面上下文，目标丢失时从组首重放以恢复 */
  group?: number
  id: string
  inputs?: { target: TutorialTarget; value?: string }[]
  /** 本操作建立的界面状态；与 requires 配对，用于状态丢失时重建 */
  provides?: TutorialContextKey
  /** 本操作依赖的持续性界面状态（如模板编辑模式），丢失时先重建再重放分组 */
  requires?: TutorialContextKey
  restore?: (context: EditorContext) => void
  target: TutorialTarget
  title: string
  value?: string
}

export type TutorialScript = (() => TutorialOperation[]) | TutorialOperation[]
