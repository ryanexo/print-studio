import type { InjectionKey } from 'vue'

import { inject, provide } from 'vue'

/**
 * 属性区展示形态：panel 为侧栏窄容器，wide 为元素设置弹窗宽容器。
 * 表格等复合控件据此切换内部布局；未声明时按窄容器（panel）回落。
 */
export type InspectorLayout = 'panel' | 'wide'

const inspectorLayoutKey: InjectionKey<InspectorLayout> =
  Symbol('inspector-layout')

/**
 * 在组件树中提供属性区展示形态，供后代属性区控件读取。
 *
 * @param layout - 展示形态：`'panel'` 侧栏窄容器，`'wide'` 弹窗宽容器。
 */
export function provideInspectorLayout(layout: InspectorLayout): void {
  provide(inspectorLayoutKey, layout)
}

/**
 * 读取祖先提供的属性区展示形态；未声明时使用 `fallback`（缺省按窄容器回落）。
 *
 * @param fallback - 无提供时的回落形态。
 * @returns 当前展示形态。
 */
export function useInspectorLayout(
  fallback: InspectorLayout = 'panel',
): InspectorLayout {
  return inject(inspectorLayoutKey, fallback)
}
