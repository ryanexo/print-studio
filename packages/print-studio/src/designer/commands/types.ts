import type { EditorContext } from '../context/editor-context'
import type {
  CommandGroup,
  CommandDefinition as Definition,
} from './command-definition'

import { trans } from '../../locales/runtime'

export type {
  CommandGroup,
  CommandMenuEntry,
  CommandSubmenu,
} from './command-definition'

/** 设计器内部命令使用完整编辑器上下文。 */
export type CommandDefinition = Definition<EditorContext>

/** 各菜单分组的展示标题（每次读取时求值翻译，跟随当前语言）。 */
export const COMMAND_GROUP_LABELS: Record<CommandGroup, string> = {
  get data() {
    return trans('designer.types.data')
  },
  get edit() {
    return trans('designer.types.edit')
  },
  get export() {
    return trans('designer.types.export')
  },
  get file() {
    return trans('designer.types.file')
  },
  get help() {
    return trans('designer.types.help')
  },
  get layout() {
    return trans('designer.types.layout')
  },
  get page() {
    return trans('designer.types.page')
  },
  get view() {
    return trans('designer.types.view')
  },
}
