import { defineConfig } from 'vitepress'

export default defineConfig({
  lang: 'zh-CN',
  title: 'Print Studio',
  description: '从零学习打印模板设计、数据绑定、Vue 集成与业务打印',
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
      { text: 'API', link: '/guide/create-print-studio' },
      { text: '示例', link: '/guide/recipe' },
    ],
    sidebar: [
      {
        text: '开始',
        items: [
          { text: '概览', link: '/' },
          { text: '简介与入口选择', link: '/guide/introduction' },
          { text: '安装与快速开始', link: '/guide/getting-started' },
          { text: '用代码设计第一份文档', link: '/guide/code-first' },
          { text: '示例练习', link: '/guide/playground' },
        ],
      },
      {
        text: '核心指南',
        items: [
          { text: '页面、元素与编辑', link: '/guide/design-api' },
          { text: '内置元素与表格配置', link: '/guide/elements' },
          { text: '文档与业务数据', link: '/guide/document' },
          { text: '导入导出、预览与打印', link: '/guide/runtime' },
          { text: 'Vue 设计器', link: '/guide/designer' },
          { text: '事件订阅', link: '/guide/extensions' },
          { text: '错误、告警与生命周期', link: '/guide/errors' },
        ],
      },
      {
        text: '进阶与示例',
        items: [
          { text: '纯输出实例与迁移', link: '/guide/renderer' },
          { text: '页面模板与区块布局', link: '/guide/layout' },
          { text: '插件与自定义元素', link: '/guide/customization' },
          { text: '属性、分页与面板扩展', link: '/guide/extension-contracts' },
          { text: '完整订单设计示例', link: '/guide/recipe' },
        ],
      },
      {
        text: 'API 参考',
        items: [
          { text: 'createPrintStudio()', link: '/guide/create-print-studio' },
          { text: 'usePrintStudio()', link: '/guide/use-print-studio' },
          { text: '工作区 API', link: '/guide/api' },
          { text: 'PrintDesigner 组件', link: '/guide/designer#组件-props' },
          { text: 'mountPrintDesigner()', link: '/guide/designer#命令式挂载' },
          { text: 'createPrintRenderer()', link: '/guide/renderer#api-速查' },
        ],
      },
      {
        text: '帮助',
        items: [
          { text: '常见问题', link: '/guide/troubleshooting' },
          { text: '设计器区域与操作', link: '/guide/designer-tour' },
          { text: '版本与迁移', link: '/guide/compatibility' },
          { text: '浏览器验收', link: '/guide/browser-acceptance' },
          { text: '文档评估与改进方向', link: '/guide/documentation-review' },
          { text: '文档站维护', link: '/guide/maintenance' },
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
