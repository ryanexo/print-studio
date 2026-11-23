import { normalizeClass } from 'vue'

/** 合并组件根节点与调用方的结构标记。 */
export function mergeStudioParts(value: unknown, own: string): string {
  return normalizeClass([value, own])
}
