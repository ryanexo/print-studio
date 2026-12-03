import type { Theme } from 'vitepress'

// 文档站自定义主题：VitePress 默认主题 + TDesign 组件与风格定制。
// 组件注册后可在任意 markdown 页直接使用（如 <ApiTable :rows="..." />）。
import DefaultTheme from 'vitepress/theme'
import 'tdesign-vue-next/es/style/index.css'

// ApiDoc 组件系统：API 文档统一布局（容器 / 签名 / 参数 / 返回值 / 类型 / 示例）。
import ApiDoc from '../components/display/api-doc.vue'
import ApiExample from '../components/display/api-example.vue'
import ApiParams from '../components/display/api-params.vue'
import ApiReturn from '../components/display/api-return.vue'
import ApiSignature from '../components/display/api-signature.vue'
import ApiTable from '../components/display/api-table.vue'
import ApiType from '../components/display/api-type.vue'
import TypeBlock from '../components/display/type-block.vue'
import WorkflowSteps from '../components/display/workflow-steps.vue'
import CodeDemo from '../components/embed/code-demo.vue'
import '../components/display/api-doc.css'
import './custom.css'

function syncTDesignTheme() {
  if (typeof document === 'undefined') {
    return
  }
  const apply = () => {
    const isDark = document.documentElement.classList.contains('dark')
    document.documentElement.setAttribute(
      'theme-mode',
      isDark ? 'dark' : 'light',
    )
  }
  apply()
  const observer = new MutationObserver(apply)
  observer.observe(document.documentElement, {
    attributeFilter: ['class'],
    attributes: true,
  })
}

export default {
  enhanceApp({ app }) {
    syncTDesignTheme()
    app.component('ApiTable', ApiTable)
    app.component('CodeDemo', CodeDemo)
    app.component('TypeBlock', TypeBlock)
    app.component('WorkflowSteps', WorkflowSteps)
    app.component('ApiDoc', ApiDoc)
    app.component('ApiSignature', ApiSignature)
    app.component('ApiParams', ApiParams)
    app.component('ApiReturn', ApiReturn)
    app.component('ApiType', ApiType)
    app.component('ApiExample', ApiExample)
  },
  extends: DefaultTheme,
} satisfies Theme
