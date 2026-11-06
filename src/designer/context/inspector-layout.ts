import type { InjectionKey } from 'vue'

import { inject, provide } from 'vue'

/**
 * 属性区展示形态：panel 为侧栏窄容器，wide 为元素设置弹窗宽容器。
 * 表格等复合控件据此切换内部布局；未声明时按窄容器（panel）回落。
 */
export type InspectorLayout = 'panel' | 'wide'

const inspectorLayoutKey: InjectionKey<InspectorLayout> = Symbol(
  'inspector-layout',
)

export function provideInspectorLayout(layout: InspectorLayout): void {
  provide(inspectorLayoutKey, layout)
}

export function useInspectorLayout(
  fallback: InspectorLayout = 'panel',
): InspectorLayout {
  return inject(inspectorLayoutKey, fallback)
}
