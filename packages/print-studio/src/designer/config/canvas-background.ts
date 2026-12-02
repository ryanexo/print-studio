import { trans } from '../../locales/runtime'
/**
 * 画布（页面外虚无区域）背景预设：Photoshop pasteboard 同款右键菜单数据源。
 * 预设表是唯一数据源——命令注册（builtins 的 canvas.background.*）、store 解析色、
 * 右键菜单条目均由它派生；扩展换色 = 改表或注册同 id 命令整体替换。
 */

/** 画布（页面外区域）背景颜色预设标识；`'custom'` 表示用户自定义颜色。 */
export type CanvasBackgroundId =
  'black' | 'custom' | 'dark-gray' | 'default' | 'light-gray' | 'medium-gray'

/** 画布背景预设配置项。 */
export interface CanvasBackgroundPreset {
  /** 最终 CSS 颜色值（`'default'` 指向主题 CSS 变量，随主题联动） */
  color: string
  /** 预设唯一标识 */
  id: CanvasBackgroundId
  /** 预设在界面中的显示名称 */
  label: string
}

/** 固定预设；custom 不在表内（颜色来自用户输入，存于 store） */
export const CANVAS_BACKGROUND_PRESETS: readonly CanvasBackgroundPreset[] = [
  {
    color: 'var(--color-canvas)',
    id: 'default',
    get label() {
      return trans('designer.canvasBackground.defaultLabel')
    },
  },
  {
    color: '#000000',
    id: 'black',
    get label() {
      return trans('designer.canvasBackground.blackLabel')
    },
  },
  {
    color: '#333333',
    id: 'dark-gray',
    get label() {
      return trans('designer.canvasBackground.darkGrayLabel')
    },
  },
  {
    color: '#5e5e5e',
    id: 'medium-gray',
    get label() {
      return trans('designer.canvasBackground.mediumGrayLabel')
    },
  },
  {
    color: '#a0a0a0',
    id: 'light-gray',
    get label() {
      return trans('designer.canvasBackground.lightGrayLabel')
    },
  },
]

/** 自定义颜色的兜底值（历史存储损坏 / 输入为空时使用） */
export const FALLBACK_CANVAS_COLOR = '#4d4d4d'

/** 预设 id 是否合法（用于 localStorage 恢复校验） */
export function isCanvasBackgroundId(
  value: unknown,
): value is CanvasBackgroundId {
  if (value === 'custom') {
    return true
  }
  return CANVAS_BACKGROUND_PRESETS.some((preset) => preset.id === value)
}
