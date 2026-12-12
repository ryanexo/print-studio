// 教程回放属于设计器内部能力，未进入公开导出；本文件作为浏览器 harness
// 通过 dev server 的 /@sdk/ URL 空间加载源码模块，与 e2e 规范保持同一机制。
export { getTextInput } from '/@sdk/designer/services/text-input'

export {
  findTarget,
  performTutorialOperation,
  resolveTutorialTarget,
} from '/@sdk/designer/tutorials/playback'
export { nextTick } from 'vue'
