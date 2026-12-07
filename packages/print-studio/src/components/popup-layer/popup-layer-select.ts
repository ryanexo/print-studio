import { Select } from 'tdesign-vue-next'

import { withPopupLayer } from './with-popup-layer'

/**
 * 使用当前弹层容器和层级管理的下拉选择器。
 *
 * @example
 * ```vue
 * <popup-layer-select v-model="value" :options="options" />
 * ```
 */
export const PopupLayerSelect = withPopupLayer(Select, 'popup')
