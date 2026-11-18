import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vitepress'

export default defineConfig({
  base: process.env.DOCS_BASE ?? '/',
  description:
    'Print Studio：轻量级 Web 打印解决方案——可视化模板设计、动态数据绑定与打印输出，支持独立使用或嵌入业务系统',
  lang: 'zh-CN',
  outDir: '../../dist/docs',
  srcExclude: [
    '**/AGENTS.md',
    'api/**',
    'examples/**/*.ts',
    'examples/**/*.vue',
  ],
  themeConfig: {
    darkModeSwitchLabel: '切换主题',
    darkModeSwitchTitle: '切换到深色模式',
    docFooter: { next: '下一页', prev: '上一页' },
    lightModeSwitchTitle: '切换到浅色模式',
    nav: [
      { link: '/guide/introduction', text: '指南' },
      { link: '/tutorial/', text: '教程' },
      { link: '/reference/studio', text: 'API 参考' },
      { link: '/guide/template-converter', text: '模板转换器' },
      { link: '/examples/product-label', text: '业务案例' },
      {
        link: '/playground/index.html',
        rel: 'noopener',
        target: '_blank',
        text: 'Playground',
      },
      {
        link: '/designer/index.html',
        rel: 'noopener',
        target: '_blank',
        text: '设计器',
      },
    ],
    outline: { label: '本页目录', level: [2, 3] },
    returnToTopLabel: '返回顶部',
    search: {
      options: {
        translations: {
          button: {
            buttonAriaLabel: '搜索文档',
            buttonText: '搜索文档',
          },
          modal: {
            footer: {
              closeText: '关闭',
              navigateText: '切换',
              selectText: '选择',
            },
            noResultsText: '未找到相关结果',
            resetButtonTitle: '清除查询条件',
          },
        },
      },
      provider: 'local',
    },
    sidebar: {
      '/examples/': [
        {
          collapsed: false,
          items: [
            { link: '/examples/product-label', text: '商品标签' },
            { link: '/examples/shelf-label', text: '仓库货架标签' },
          ],
          text: '标签',
        },
        {
          collapsed: false,
          items: [
            { link: '/examples/shipping-label', text: '快递面单' },
            { link: '/examples/sales-order', text: '销售订单' },
            { link: '/examples/warehouse-order', text: '出入库单' },
          ],
          text: '单据',
        },
        {
          collapsed: false,
          items: [
            { link: '/examples/batch-codes', text: '二维码条码批量打印' },
            { link: '/examples/multi-page-report', text: '多页报表' },
            { link: '/examples/batch-pdf', text: 'PDF 批量导出' },
          ],
          text: '批量与报表',
        },
      ],
      '/guide/': [
        {
          collapsed: false,
          items: [
            { link: '/guide/introduction', text: '简介' },
            { link: '/guide/getting-started', text: '快速上手' },
            { link: '/guide/workflow', text: '完整接入流程' },
          ],
          text: '开始',
        },
        {
          collapsed: false,
          items: [
            { link: '/guide/concepts', text: '核心概念' },
            { link: '/guide/capabilities', text: '核心能力与使用场景' },
            { link: '/guide/template-format', text: '模板格式与迁移' },
            { link: '/guide/template-converter', text: '模板转换器' },
            {
              link: '/guide/template-converters/hiprint',
              text: 'hiprint 模板转换',
            },
          ],
          text: '核心概念',
        },
        {
          collapsed: false,
          items: [
            { link: '/guide/events', text: '事件' },
            { link: '/guide/commands', text: '命令' },
          ],
          text: '事件与命令',
        },
        {
          collapsed: false,
          items: [{ link: '/guide/plugin-development', text: '插件开发实战' }],
          text: '插件开发',
        },
        {
          collapsed: false,
          items: [{ link: '/guide/troubleshooting', text: '常见问题' }],
          text: '帮助',
        },
      ],
      '/internal/': [
        { link: '/internal/maintenance', text: '文档站维护' },
        { link: '/internal/browser-acceptance', text: '浏览器验收' },
      ],
      '/playground/': [],
      '/reference/': [
        {
          collapsed: false,
          items: [
            { link: '/reference/studio', text: 'createDesigner()' },
            { link: '/reference/document', text: 'studio.document' },
            { link: '/reference/page', text: 'studio.page' },
            { link: '/reference/element', text: '元素操作 API' },
          ],
          text: '核心实例',
        },
        {
          collapsed: false,
          items: [
            { link: '/reference/element-text', text: 'text 文本' },
            { link: '/reference/element-rect', text: 'rect 矩形' },
            { link: '/reference/element-ellipse', text: 'ellipse 椭圆' },
            { link: '/reference/element-line', text: 'line 线条' },
            { link: '/reference/element-image', text: 'image 图片' },
            { link: '/reference/element-barcode', text: 'barcode 条码' },
            { link: '/reference/element-qrcode', text: 'qrcode 二维码' },
            { link: '/reference/element-table', text: 'table 表格' },
          ],
          text: '内置元素',
        },
        {
          collapsed: false,
          items: [
            { link: '/reference/data-binding', text: '数据源与数据绑定' },
            { link: '/reference/template-page', text: '页面模板与布局扩展' },
            { link: '/reference/output', text: '预览 / 打印 / 导出' },
            { link: '/reference/renderer', text: 'createPrinter()' },
          ],
          text: '数据与输出',
        },
        {
          collapsed: false,
          items: [
            { link: '/reference/types', text: 'TypeScript 类型定义' },
            { link: '/reference/api-docs', text: 'API 文档组件' },
            { link: '/reference/vue-designer', text: 'Vue 集成' },
            { link: '/reference/plugins', text: '插件与扩展' },
          ],
          text: '类型与集成',
        },
      ],
      '/tutorial/': [
        {
          collapsed: false,
          items: [
            { link: '/tutorial/', text: '教程总览' },
            { link: '/tutorial/create-studio', text: '1. 创建实例' },
            { link: '/tutorial/create-template', text: '2. 创建打印模板' },
            { link: '/tutorial/page-size', text: '3. 页面尺寸与方向' },
            { link: '/tutorial/elements', text: '4. 绘制内置元素' },
            { link: '/tutorial/style-layout', text: '5. 样式与层级' },
          ],
          text: '基础入门',
        },
        {
          collapsed: false,
          items: [
            { link: '/tutorial/data-binding', text: '6. 动态数据绑定' },
            { link: '/tutorial/save-load', text: '7. 模板保存与加载' },
            { link: '/tutorial/preview', text: '8. 模板预览' },
            { link: '/tutorial/print', text: '9. 执行打印' },
            { link: '/tutorial/export', text: '10. 导出 PDF 与 HTML' },
          ],
          text: '数据与输出',
        },
        {
          collapsed: false,
          items: [
            { link: '/tutorial/batch', text: '11. 批量打印与批量导出' },
            { link: '/tutorial/advanced', text: '12. 高级功能与业务集成' },
          ],
          text: '进阶应用',
        },
      ],
    },
    sidebarMenuLabel: '目录',
  },
  title: 'Print Studio',
  vite: {
    optimizeDeps: {
      entries: [],
    },
    resolve: {
      alias: [
        {
          find: /^@printstack\/print-studio$/,
          replacement: fileURLToPath(
            new URL('../../../dist/lib/index.js', import.meta.url),
          ),
        },
        {
          find: '@printstack/print-studio/hiprint',
          replacement: fileURLToPath(
            new URL('../../../dist/lib/hiprint.js', import.meta.url),
          ),
        },
      ],
    },
  },
})
