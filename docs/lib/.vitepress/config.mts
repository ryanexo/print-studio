import { defineConfig } from 'vitepress'

export default defineConfig({
  lang: 'zh-CN',
  title: 'Print Studio',
  description: '打印模板设计器接入指南：初始化、挂载、预览、打印与导出',
  base: process.env.DOCS_BASE ?? '/',
  outDir: '../../dist/docs',
  srcExclude: ['**/AGENTS.md', 'api/**', 'examples/**'],
  vite: {
    optimizeDeps: {
      entries: [],
    },
  },
  themeConfig: {
    nav: [
      { text: '指南', link: '/guide/introduction' },
      { text: 'API 参考', link: '/guide/api' },
      { text: '示例', link: '/guide/playground' },
    ],
    sidebar: [
      {
        text: '开始',
        items: [
          { text: '介绍', link: '/guide/introduction' },
          { text: '快速上手', link: '/guide/getting-started' },
          { text: '示例练习', link: '/guide/playground' },
        ],
      },
      {
        text: '接入指南',
        items: [
          { text: '接入总览', link: '/guide/integration' },
          { text: '初始化工作区', link: '/guide/integration-studio' },
          { text: '挂载设计器', link: '/guide/integration-mount' },
          { text: '预览与打印', link: '/guide/integration-print' },
          { text: '导出文件', link: '/guide/integration-export' },
        ],
      },
      {
        text: '深入指南',
        items: [
          { text: '文档操作', link: '/guide/document' },
          { text: '页面与元素', link: '/guide/design-api' },
          { text: '内置元素', link: '/guide/elements' },
          { text: '数据源与数据绑定', link: '/guide/data-binding' },
          { text: '页面模板与布局', link: '/guide/layout' },
          { text: '设计器状态与上下文', link: '/guide/designer-state' },
          { text: '事件', link: '/guide/extensions' },
          { text: '错误与告警', link: '/guide/errors' },
        ],
      },
      {
        text: '进阶',
        items: [
          { text: '纯输出渲染', link: '/guide/renderer' },
          { text: '插件与自定义元素', link: '/guide/customization' },
          { text: '属性、分页与面板扩展', link: '/guide/extension-contracts' },
          { text: '完整示例：订单', link: '/guide/recipe' },
        ],
      },
      {
        text: 'API 参考',
        items: [
          { text: 'createPrintStudio()', link: '/guide/create-print-studio' },
          { text: 'usePrintStudio()', link: '/guide/use-print-studio' },
          { text: 'PrintDesigner 组件', link: '/guide/print-designer' },
          { text: 'mountPrintDesigner()', link: '/guide/mount-print-designer' },
          { text: 'DesignStudio 实例', link: '/guide/api' },
          { text: 'createPrintRenderer()', link: '/guide/renderer#createprintrenderer' },
          { text: '文档模型类型', link: '/guide/types' },
          { text: '输出与渲染选项', link: '/guide/output-options' },
          { text: '事件目录', link: '/guide/extensions#完整事件目录' },
        ],
      },
      {
        text: '帮助',
        items: [
          { text: '常见问题', link: '/guide/troubleshooting' },
          { text: '设计器界面导览', link: '/guide/designer-tour' },
          { text: '版本与兼容性', link: '/guide/compatibility' },
        ],
      },
      {
        text: '文档维护',
        items: [
          { text: '文档站维护', link: '/guide/maintenance' },
          { text: '浏览器验收', link: '/guide/browser-acceptance' },
        ],
      },
    ],
    search: { provider: 'local' },
    outline: { label: '本页目录', level: [2, 3] },
    docFooter: { prev: '上一页', next: '下一页' },
    sidebarMenuLabel: '目录',
    returnToTopLabel: '返回顶部',
    darkModeSwitchLabel: '切换主题',
  },
})
