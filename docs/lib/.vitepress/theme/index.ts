// 文档站自定义主题：VitePress 默认主题 + TDesign 风格定制。
// 组件注册后可在任意 markdown 页直接使用（如 <ApiTable :rows="..." />）。
import DefaultTheme from 'vitepress/theme'
import type { Theme } from 'vitepress'

import ApiTable from '../components/display/api-table.vue'
import DemoFrame from '../components/embed/demo-frame.vue'
import PlaygroundEmbed from '../components/embed/playground-embed.vue'
import TypeBlock from '../components/display/type-block.vue'
import WorkflowSteps from '../components/display/workflow-steps.vue'

import './custom.css'

export default {
  extends: DefaultTheme,
  enhanceApp({ app }) {
    app.component('ApiTable', ApiTable)
    app.component('DemoFrame', DemoFrame)
    app.component('PlaygroundEmbed', PlaygroundEmbed)
    app.component('TypeBlock', TypeBlock)
    app.component('WorkflowSteps', WorkflowSteps)
  },
} satisfies Theme
