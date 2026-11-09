import { defineConfig } from 'vitepress'

export default defineConfig({
  base: process.env.DOCS_BASE ?? '/',
  description: '打印模板设计器接入指南：初始化、挂载、预览、打印与导出',
  lang: 'zh-CN',
  outDir: '../../dist/docs',
  srcExclude: ['**/AGENTS.md', 'api/**', 'examples/**'],
  themeConfig: {
    darkModeSwitchLabel: '切换主题',
    docFooter: { next: '下一页', prev: '上一页' },
    nav: [
      { link: '/guide/introduction', text: '指南' },
      { link: '/guide/api', text: 'API 参考' },
      { link: '/guide/playground', text: '示例' },
    ],
    outline: { label: '本页目录', level: [2, 3] },
    returnToTopLabel: '返回顶部',
    search: { provider: 'local' },
    sidebar: [
      {
        items: [
          { link: '/guide/introduction', text: '介绍' },
          { link: '/guide/getting-started', text: '快速上手' },
          { link: '/guide/playground', text: '示例练习' },
        ],
        text: '开始',
      },
      {
        items: [
          { link: '/guide/integration', text: '接入总览' },
          { link: '/guide/integration-studio', text: '初始化工作区' },
          { link: '/guide/integration-mount', text: '挂载设计器' },
          { link: '/guide/integration-print', text: '预览与打印' },
          { link: '/guide/integration-export', text: '导出文件' },
        ],
        text: '接入指南',
      },
      {
        items: [
          { link: '/guide/document', text: '文档操作' },
          { link: '/guide/design-api', text: '页面与元素' },
          { link: '/guide/elements', text: '内置元素' },
          { link: '/guide/data-binding', text: '数据源与数据绑定' },
          { link: '/guide/layout', text: '页面模板与布局' },
          { link: '/guide/designer-state', text: '设计器状态与上下文' },
          { link: '/guide/extensions', text: '事件' },
          { link: '/guide/errors', text: '错误与告警' },
        ],
        text: '深入指南',
      },
      {
        items: [
          { link: '/guide/renderer', text: '纯输出渲染' },
          { link: '/guide/customization', text: '插件与自定义元素' },
          { link: '/guide/extension-contracts', text: '属性、分页与面板扩展' },
          { link: '/guide/recipe', text: '完整示例：订单' },
        ],
        text: '进阶',
      },
      {
        items: [
          { link: '/guide/create-print-studio', text: 'createPrintStudio()' },
          { link: '/guide/use-print-studio', text: 'usePrintStudio()' },
          { link: '/guide/print-designer', text: 'PrintDesigner 组件' },
          {
            link: '/guide/mount-print-designer',
            text: 'studio.mount() 与 mountPrintDesigner()',
          },
          { link: '/guide/api', text: 'DesignStudio 实例' },
          {
            link: '/guide/renderer#createprintrenderer',
            text: 'createPrintRenderer()',
          },
          { link: '/guide/types', text: '文档模型类型' },
          { link: '/guide/output-options', text: '输出与渲染选项' },
          { link: '/guide/extensions#完整事件目录', text: '事件目录' },
        ],
        text: 'API 参考',
      },
      {
        items: [
          { link: '/guide/troubleshooting', text: '常见问题' },
          { link: '/guide/designer-tour', text: '设计器界面导览' },
          { link: '/guide/compatibility', text: '版本与兼容性' },
        ],
        text: '帮助',
      },
      {
        items: [
          { link: '/guide/maintenance', text: '文档站维护' },
          { link: '/guide/browser-acceptance', text: '浏览器验收' },
        ],
        text: '文档维护',
      },
    ],
    sidebarMenuLabel: '目录',
  },
  title: 'Print Studio',
  vite: {
    optimizeDeps: {
      entries: [],
    },
  },
})
