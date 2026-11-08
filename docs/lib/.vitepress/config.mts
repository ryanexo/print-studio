import { defineConfig } from 'vitepress'

export default defineConfig({
  lang: 'zh-CN',
  title: 'Print Studio',
  description: '通过 Print Studio facade 完成设计、数据绑定、预览与打印',
  base: process.env.DOCS_BASE ?? '/',
  srcExclude: ['**/AGENTS.md', 'api/**', 'examples/**'],
  themeConfig: {
    nav: [
      { text: '接入指南', link: '/guide/getting-started' },
      { text: 'facade API', link: '/guide/api' },
    ],
    sidebar: [
      {
        text: 'lib 模式',
        items: [
          { text: '能力导航', link: '/' },
          { text: '安装与快速开始', link: '/guide/getting-started' },
          { text: '导入导出、预览与打印', link: '/guide/runtime' },
          { text: '纯输出实例与迁移', link: '/guide/renderer' },
          { text: 'Vue 设计器', link: '/guide/designer' },
          { text: '设计操作 API', link: '/guide/design-api' },
          { text: '内置元素与表格配置', link: '/guide/elements' },
          { text: '文档与业务数据', link: '/guide/document' },
          { text: '页面模板与区块布局', link: '/guide/layout' },
          { text: '完整订单设计示例', link: '/guide/recipe' },
          { text: '事件订阅', link: '/guide/extensions' },
          { text: '异常处理与输出边界', link: '/guide/errors' },
        ],
      },
      {
        text: 'facade API',
        items: [{ text: '完整调用速查', link: '/guide/api' }],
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
