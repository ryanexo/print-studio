import { defineConfig } from 'vitepress'

export default defineConfig({
  lang: 'zh-CN',
  title: 'Print Studio',
  description: 'Print Studio lib 模式接入指南与公开 API 参考',
  base: process.env.DOCS_BASE ?? '/',
  srcExclude: ['**/AGENTS.md'],
  themeConfig: {
    nav: [
      { text: '接入指南', link: '/guide/getting-started' },
      { text: 'API 参考', link: '/api/' },
    ],
    sidebar: [
      {
        text: 'lib 模式',
        items: [
          { text: '概览与公开入口', link: '/' },
          { text: '安装与快速开始', link: '/guide/getting-started' },
          { text: '打印运行时', link: '/guide/runtime' },
          { text: 'Vue 设计器', link: '/guide/designer' },
          { text: '设计操作 API', link: '/guide/design-api' },
          { text: '内置元素与表格配置', link: '/guide/elements' },
          { text: '文档模型与数据绑定', link: '/guide/document' },
          { text: '页面模板与区块布局', link: '/guide/layout' },
          { text: '完整订单设计示例', link: '/guide/recipe' },
          { text: '插件与注册表扩展', link: '/guide/extensions' },
          { text: '异常处理与输出边界', link: '/guide/errors' },
        ],
      },
      {
        text: 'API 参考（由类型声明生成）',
        items: [
          { text: '全部公开 API', link: '/api/' },
          { text: 'print-studio', link: '/api/index/' },
          { text: 'print-studio/core', link: '/api/core/' },
          { text: 'print-studio/vue', link: '/api/vue/' },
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
