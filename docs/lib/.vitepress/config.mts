import { defineConfig } from 'vitepress'

export default defineConfig({
  base: process.env.DOCS_BASE ?? '/',
  description:
    'Print Studio Lib 模式开发者门户：指南、教程、API 参考与可交互 Playground',
  lang: 'zh-CN',
  outDir: '../../dist/docs',
  srcExclude: ['**/AGENTS.md', 'api/**', 'examples/**/*.ts', 'examples/**/*.vue'],
  themeConfig: {
    darkModeSwitchLabel: '切换主题',
    docFooter: { next: '下一页', prev: '上一页' },
    nav: [
      { link: '/guide/introduction', text: '指南' },
      { link: '/tutorial/', text: '教程' },
      { link: '/workflow/', text: '工作流' },
      { link: '/reference/studio', text: 'API 参考' },
      { link: '/examples/product-label', text: '业务案例' },
      {
        link: '/playground/index.html',
        text: '在线演练场',
        target: '_blank',
        rel: 'noopener',
      },
    ],
    outline: { label: '本页目录', level: [2, 3] },
    returnToTopLabel: '返回顶部',
    search: { provider: 'local' },
    sidebar: {
      '/guide/': [
        {
          items: [
            { link: '/guide/introduction', text: 'Lib 模式介绍' },
            { link: '/guide/capabilities', text: '核心能力与使用场景' },
            { link: '/guide/installation', text: '安装与项目集成' },
            { link: '/guide/getting-started', text: '快速开始' },
            { link: '/guide/concepts', text: '核心概念' },
            { link: '/guide/conventions', text: '开发规范' },
          ],
          text: '开始',
        },
        {
          items: [
            { link: '/guide/troubleshooting', text: '常见问题' },
            { link: '/guide/designer-tour', text: '设计器界面导览' },
            { link: '/guide/compatibility', text: '版本与兼容性' },
          ],
          text: '帮助',
        },
      ],
      '/internal/': [
        {
          items: [
            { link: '/internal/maintenance', text: '文档站维护' },
            { link: '/internal/browser-acceptance', text: '浏览器验收' },
          ],
          text: '维护与验收',
        },
      ],
      '/tutorial/': [
        {
          items: [
            { link: '/tutorial/', text: '学习路径总览' },
            { link: '/tutorial/create-studio', text: '1. 创建设计器实例' },
            { link: '/tutorial/create-template', text: '2. 创建打印模板' },
            { link: '/tutorial/page-size', text: '3. 页面尺寸与方向' },
            { link: '/tutorial/elements', text: '4. 绘制内置元素' },
            { link: '/tutorial/style-layout', text: '5. 样式与层级' },
            { link: '/tutorial/data-binding', text: '6. 动态数据绑定' },
            { link: '/tutorial/save-load', text: '7. 模板保存与加载' },
            { link: '/tutorial/preview', text: '8. 模板预览' },
            { link: '/tutorial/print', text: '9. 执行打印' },
            { link: '/tutorial/export', text: '10. 导出 PDF 与 HTML' },
            { link: '/tutorial/batch', text: '11. 批量打印与导出' },
            { link: '/tutorial/advanced', text: '12. 高级功能与集成' },
          ],
          text: '循序渐进教程',
        },
      ],
      '/workflow/': [
        {
          items: [
            { link: '/workflow/', text: '从零到打印：完整工作流' },
          ],
          text: '重点教程',
        },
      ],
      '/reference/': [
        {
          items: [
            { link: '/reference/studio', text: 'createPrintStudio()' },
            { link: '/reference/document', text: 'studio.document' },
            { link: '/reference/page', text: 'studio.page' },
            { link: '/reference/element', text: '元素操作 API' },
          ],
          text: '核心实例',
        },
        {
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
          items: [
            { link: '/reference/data-binding', text: '数据源与数据绑定' },
            { link: '/reference/template-page', text: '页面模板与布局扩展' },
            { link: '/reference/output', text: '预览 / 打印 / 导出' },
            { link: '/reference/renderer', text: 'createPrintRenderer()' },
            { link: '/reference/events', text: '事件 API' },
          ],
          text: '数据与输出',
        },
        {
          items: [
            { link: '/reference/types', text: 'TypeScript 类型定义' },
            { link: '/reference/vue-designer', text: 'Vue 集成' },
            { link: '/reference/plugins', text: '插件与扩展' },
          ],
          text: '类型与集成',
        },
      ],
      '/examples/': [
        {
          items: [
            { link: '/examples/product-label', text: '商品标签' },
            { link: '/examples/shelf-label', text: '仓库货架标签' },
            { link: '/examples/shipping-label', text: '快递面单' },
            { link: '/examples/sales-order', text: '销售订单' },
            { link: '/examples/warehouse-order', text: '出入库单' },
            { link: '/examples/batch-codes', text: '二维码条码批量打印' },
            { link: '/examples/multi-page-report', text: '多页报表' },
            { link: '/examples/batch-pdf', text: 'PDF 批量导出' },
          ],
          text: '业务案例',
        },
      ],
      '/playground/': [],
    },
    sidebarMenuLabel: '目录',
  },
  title: 'Print Studio',
  vite: {
    optimizeDeps: {
      entries: [],
    },
  },
})
