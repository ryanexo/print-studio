import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitepress'

import scenes from '../playground/examples/scenes.json'

const docsBase = process.env.DOCS_BASE ?? '/'

// 指南统一侧边栏：折叠非当前分组，当前页所在分组自动展开。
const guideSidebar = [
  {
    collapsed: false,
    text: '开始使用',
    items: [
      { link: '/getting-started/', text: '指南总览' },
      { link: '/getting-started/quick-start', text: '快速开始' },
      { link: '/getting-started/installation', text: '安装与环境配置' },
      { link: '/getting-started/workflow', text: '完整接入流程' },
      { link: '/getting-started/concepts', text: '核心概念与架构' },
    ],
  },
  {
    collapsed: false,
    text: '业务接入',
    items: [
      { link: '/integration/print-studio', text: '嵌入设计器' },
      { link: '/integration/vue', text: 'Vue 3 组件集成' },
      { link: '/integration/frameworks', text: '多框架接入实战' },
      { link: '/integration/hiprint-converter', text: 'hiprint 在线转换' },
      { link: '/integration/hiprint-migration', text: 'hiprint 模板迁移' },
      { link: '/integration/bridge', text: '连接本地打印服务' },
      { link: '/integration/desktop', text: '安装桌面打印客户端' },
      { link: '/integration/example-web', text: '生产打印工作台' },
    ],
  },
  {
    collapsed: true,
    text: '输出与打印',
    items: [
      { link: '/output/preview-and-print', text: '浏览器预览与打印' },
      { link: '/output/export-and-batch', text: '导出与批量输出' },
      { link: '/output/headless-printer', text: '纯输出运行时' },
      { link: '/output/desktop-bridge', text: '桌面打印桥接' },
      { link: '/output/protocol', text: '自定义通信协议' },
    ],
  },
  {
    collapsed: true,
    text: '进阶用法',
    items: [
      { link: '/guide/advanced/', text: '进阶总览' },
      { link: '/guide/advanced/document-and-pages', text: '文档与页面管理' },
      { link: '/guide/advanced/data-binding', text: '数据源与动态绑定' },
      { link: '/guide/advanced/elements', text: '内置打印元素' },
      {
        link: '/guide/advanced/layout-and-pagination',
        text: '页面模板、循环与分页',
      },
      {
        link: '/guide/advanced/events-and-commands',
        text: '事件订阅与命令系统',
      },
      {
        link: '/guide/advanced/plugins-and-extensions',
        text: '插件与自定义扩展',
      },
    ],
  },
  {
    collapsed: true,
    text: '常见问题',
    items: [
      { link: '/guide/faq/', text: 'FAQ 总览' },
      { link: '/guide/faq/install-init', text: '安装与初始化' },
      { link: '/guide/faq/integration', text: '集成与接入' },
      { link: '/guide/faq/template-data', text: '模板与数据' },
      { link: '/guide/faq/output', text: '输出与打印' },
    ],
  },
]

export default defineConfig({
  base: docsBase,
  description:
    'Print Studio：从代码接入到可视化设计、核心特色功能和 API 参考的 Web 打印解决方案。',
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
    theme: { dark: 'github-dark', light: 'github-light' },
  },
  outDir: fileURLToPath(new URL('../dist', import.meta.url)),
  srcExclude: [
    '**/AGENTS.md',
    'internal/**',
    'getting-started/minimal-include.md',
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
        activeMatch: '^/(getting-started|integration|output|guide)/',
        link: '/getting-started/',
        text: '指南',
      },
      {
        activeMatch: '^/designer-guide/',
        link: '/designer-guide/',
        text: '在线设计器',
      },
      {
        activeMatch: '^/features/',
        link: '/features/',
        text: '核心特色',
      },
      {
        activeMatch: '^/examples/',
        link: '/examples/',
        text: '示例',
      },
      { activeMatch: '^/api/', link: '/api/', text: 'API 参考' },
      {
        text: '更多资源',
        items: [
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
            text: '在线体验设计器',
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
          button: { buttonAriaLabel: '搜索文档', buttonText: '搜索文档' },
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
      // 指南统一侧边栏：开始使用 / 业务接入 / 输出与打印 / 进阶用法 / 常见问题
      // 四个路径共享同一份侧边栏，跨页面跳转时不再切换上下文。
      '/getting-started/': guideSidebar,
      '/integration/': guideSidebar,
      '/output/': guideSidebar,
      '/guide/': guideSidebar,
      '/features/': [
        {
          collapsed: false,
          text: '核心特色功能',
          items: [
            { link: '/features/', text: '特色总览' },
            { link: '/features/data-source', text: '数据源' },
            { link: '/features/repeat-groups', text: '循环区块' },
            { link: '/features/follow-blocks', text: '跟随块' },
            { link: '/features/table-overflow', text: '表格跨页与附页' },
            {
              link: '/features/layout-and-pagination',
              text: '分页与复杂布局',
            },
            { link: '/features/overlay-printing', text: '套打' },
          ],
        },
        {
          collapsed: false,
          text: '相关阅读',
          items: [
            { link: '/designer-guide/', text: '设计器使用手册' },
            { link: '/api/data-and-layout', text: '数据与布局 API' },
            {
              link: '/guide/advanced/layout-and-pagination',
              text: '分页实现机制',
            },
          ],
        },
      ],
      '/designer-guide/': [
        {
          collapsed: false,
          text: '设计器使用手册',
          items: [
            { link: '/designer-guide/', text: '手册总览' },
            { link: '/designer-guide/interface', text: '认识界面' },
            {
              link: '/designer-guide/first-template',
              text: '创建第一个模板',
            },
            {
              link: '/designer-guide/documents-and-pages',
              text: '文档与页面',
            },
            { link: '/designer-guide/elements', text: '添加和编辑元素' },
            { link: '/designer-guide/property-panel', text: '属性面板' },
            {
              link: '/designer-guide/preview-print-export',
              text: '预览、打印与导出',
            },
            {
              link: '/designer-guide/template-management',
              text: '保存和复用模板',
            },
          ],
        },
        {
          collapsed: false,
          text: '核心特色功能',
          items: [
            { link: '/features/data-source', text: '数据源' },
            { link: '/features/repeat-groups', text: '循环区块' },
            { link: '/features/follow-blocks', text: '跟随块' },
            { link: '/features/table-overflow', text: '表格跨页与附页' },
            {
              link: '/features/layout-and-pagination',
              text: '分页与复杂布局',
            },
            { link: '/features/overlay-printing', text: '套打' },
          ],
        },
      ],
      '/examples/': [
        {
          collapsed: false,
          text: '示例',
          items: [
            { link: '/examples/', text: '示例总览' },
            ...scenes.map(({ id, label }) => ({
              link: `/examples/${id}`,
              text: label,
            })),
            { link: '/examples/quality-label', text: '代码构造模板' },
            { link: '/examples/best-practices', text: '最佳实践' },
          ],
        },
      ],
      '/api/': [
        {
          collapsed: false,
          text: '核心实例与模型',
          items: [
            { link: '/api/', text: 'API 参考总览' },
            { link: '/api/designer', text: '设计器实例' },
            { link: '/api/document', text: '文档管理' },
            { link: '/api/page', text: '页面管理' },
            { link: '/api/element', text: '元素通用操作' },
          ],
        },
        {
          collapsed: false,
          text: '内置元素属性',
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
        },
        {
          collapsed: false,
          text: '数据、输出与集成',
          items: [
            { link: '/api/data-and-layout', text: '数据与布局' },
            { link: '/api/output', text: '输出与渲染' },
            { link: '/api/printer', text: '纯输出打印器' },
            { link: '/api/bridge', text: 'Bridge 接口' },
            { link: '/api/protocol', text: '通信协议接口' },
            { link: '/api/desktop', text: 'Desktop 接口' },
          ],
        },
        {
          collapsed: false,
          text: '扩展与类型',
          items: [
            { link: '/api/vue', text: 'Vue 集成接口' },
            { link: '/api/plugins', text: '插件与扩展接口' },
            { link: '/api/types', text: '核心类型定义' },
          ],
        },
      ],
    },
    sidebarMenuLabel: '目录',
  },
  title: 'Print Studio',
  vite: {
    optimizeDeps: { entries: [] },
    ssr: { noExternal: ['tdesign-vue-next', 'tdesign-icons-vue-next'] },
  },
})
