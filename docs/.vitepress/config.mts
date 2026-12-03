import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitepress'

const docsBase = process.env.DOCS_BASE ?? '/'

export default defineConfig({
  base: docsBase,
  description:
    'Print Studio：轻量级 Web 打印解决方案——可视化模板设计、动态数据绑定与打印输出，支持独立使用或嵌入业务系统',
  head: [
    [
      'link',
      { href: `${docsBase}favicon.ico`, rel: 'icon', type: 'image/x-icon' },
    ],
  ],
  ignoreDeadLinks: [
    /(?:^|\/)(?:playground|designer)\/index(?:\.html)?(?:[?#].*)?$/,
  ],
  lang: 'zh-CN',
  markdown: {
    container: {
      dangerLabel: '危险',
      infoLabel: '说明',
      tipLabel: '提示',
      warningLabel: '注意',
    },
    lineNumbers: true,
    theme: {
      dark: 'github-dark',
      light: 'github-light',
    },
  },
  outDir: fileURLToPath(new URL('../dist', import.meta.url)),
  srcExclude: [
    '**/AGENTS.md',
    'internal/**',
    'examples/**/*.ts',
    'examples/**/*.vue',
  ],
  themeConfig: {
    darkModeSwitchLabel: '切换主题',
    darkModeSwitchTitle: '切换到深色模式',
    docFooter: { next: '下一页', prev: '上一页' },
    lightModeSwitchTitle: '切换到浅色模式',
    nav: [
      {
        activeMatch: '^/getting-started/',
        link: '/getting-started/',
        text: '开始使用',
      },
      {
        text: '文档',
        items: [
          { activeMatch: '^/studio/', link: '/studio/', text: '模板与设计' },
          { activeMatch: '^/output/', link: '/output/', text: '打印与输出' },
        ],
      },
      { activeMatch: '^/api/', link: '/api/', text: 'API 参考' },
      {
        text: '资源',
        items: [
          { activeMatch: '^/examples/', link: '/examples/', text: '业务案例' },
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
            text: '在线设计器',
          },
        ],
      },
    ],
    socialLinks: [
      { icon: 'github', link: 'https://github.com/ryanexo/print-studio' },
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
      '/api/': [
        {
          collapsed: false,
          items: [
            { link: '/api/', text: 'API 参考总览' },
            { link: '/api/designer', text: '设计器实例' },
            { link: '/api/document', text: '文档管理' },
            { link: '/api/page', text: '页面管理' },
            { link: '/api/element', text: '元素通用操作' },
          ],
          text: '核心实例与模型',
        },
        {
          collapsed: false,
          items: [
            { link: '/api/elements/text', text: '文本元素' },
            { link: '/api/elements/rect', text: '矩形元素' },
            { link: '/api/elements/ellipse', text: '圆形与椭圆元素' },
            { link: '/api/elements/line', text: '线条元素' },
            { link: '/api/elements/pen-path', text: '钢笔路径元素' },
            { link: '/api/elements/image', text: '图片元素' },
            { link: '/api/elements/barcode', text: '条形码元素' },
            { link: '/api/elements/qrcode', text: '二维码元素' },
            { link: '/api/elements/table', text: '表格元素' },
          ],
          text: '内置元素属性',
        },
        {
          collapsed: false,
          items: [
            { link: '/api/data-and-layout', text: '数据与布局' },
            { link: '/api/output', text: '输出与渲染' },
            { link: '/api/printer', text: '纯输出打印器' },
          ],
          text: '数据、布局与输出',
        },
        {
          collapsed: false,
          items: [
            { link: '/api/vue', text: 'Vue 集成接口' },
            { link: '/api/plugins', text: '插件与扩展接口' },
            { link: '/api/bridge', text: '桌面桥接接口' },
            { link: '/api/protocol', text: '通信协议接口' },
            { link: '/api/types', text: '核心类型定义' },
          ],
          text: '集成、扩展与类型',
        },
      ],
      '/examples/': [
        {
          collapsed: false,
          items: [{ link: '/examples/', text: '案例与进阶总览' }],
          text: '概览',
        },
        {
          collapsed: false,
          items: [
            { link: '/examples/product-label', text: '商品标签' },
            { link: '/examples/shelf-label', text: '仓库货架标签' },
          ],
          text: '标签打印',
        },
        {
          collapsed: false,
          items: [
            { link: '/examples/shipping-label', text: '快递面单' },
            { link: '/examples/sales-order', text: '销售订单' },
            { link: '/examples/warehouse-order', text: '出入库单' },
          ],
          text: '业务单据',
        },
        {
          collapsed: false,
          items: [
            { link: '/examples/batch-codes', text: '二维码与条形码批量打印' },
            { link: '/examples/multi-page-report', text: '多页报表' },
            { link: '/examples/batch-pdf', text: 'PDF 批量导出' },
          ],
          text: '批量与报表',
        },
        {
          collapsed: false,
          items: [
            { link: '/examples/best-practices', text: '最佳实践' },
            { link: '/examples/troubleshooting', text: '常见问题与排查' },
          ],
          text: '工程进阶',
        },
      ],
      '/getting-started/': [
        {
          collapsed: false,
          items: [
            { link: '/getting-started/', text: '产品概览' },
            { link: '/getting-started/installation', text: '安装与环境配置' },
            { link: '/getting-started/quick-start', text: '快速开始' },
            { link: '/getting-started/concepts', text: '核心概念与架构' },
            { link: '/getting-started/workflow', text: '完整接入流程' },
          ],
          text: '开始使用',
        },
      ],
      '/output/': [
        {
          collapsed: false,
          items: [
            { link: '/output/', text: '模块概览' },
            { link: '/output/preview-and-print', text: '浏览器预览与打印' },
            {
              link: '/output/export-and-batch',
              text: '导出 HTML / PDF 与批量输出',
            },
            { link: '/output/headless-printer', text: '纯输出运行时' },
          ],
          text: '浏览器与无界面输出',
        },
        {
          collapsed: false,
          items: [
            { link: '/output/desktop-bridge', text: '桌面打印桥接' },
            { link: '/output/protocol', text: '自定义通信协议' },
          ],
          text: '桌面打印与通信协议',
        },
      ],
      '/playground/': [],
      '/studio/': [
        {
          collapsed: false,
          items: [
            { link: '/studio/', text: '模块概览' },
            { link: '/studio/document-and-pages', text: '文档与页面管理' },
            { link: '/studio/elements', text: '内置打印元素' },
            { link: '/studio/data-binding', text: '数据源与动态绑定' },
            {
              link: '/studio/layout-and-pagination',
              text: '页面模板、循环与分页',
            },
          ],
          text: '模板设计',
        },
        {
          collapsed: false,
          items: [
            { link: '/studio/events-and-commands', text: '事件订阅与命令系统' },
            { link: '/studio/vue-integration', text: 'Vue 3 组件集成' },
            {
              link: '/studio/plugins-and-extensions',
              text: '插件与自定义扩展',
            },
          ],
          text: '集成与扩展',
        },
        {
          collapsed: false,
          items: [
            { link: '/studio/template-migration', text: '模板格式与迁移' },
            { link: '/studio/hiprint-converter', text: 'hiprint 在线转换器' },
          ],
          text: '模板迁移',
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
    ssr: {
      noExternal: ['tdesign-vue-next', 'tdesign-icons-vue-next'],
    },
  },
})
