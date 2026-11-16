/**
 * Playground 编辑模式示例库。
 * 全部代码基于 dist/lib 真实产物可运行（与 docs/lib/examples 类型检查用例同源）。
 * 注意：沙箱内 import map 只映射裸导入 `@printstack/print-studio`（聚合主入口 + core +
 * designer + runtime），因此示例统一从 `@printstack/print-studio` 导入。
 */

export interface EditorExample {
  files: Record<string, string>
  id: string
  label: string
}

export const editorExamples: EditorExample[] = [
  {
    files: {
      'main.js': `import { createDesigner } from '@printstack/print-studio'

// 1. 创建实例。storage: false 表示不持久化到 localStorage
const studio = createDesigner({ storage: false })
try {
  // 2. 重命名文档并配置首页（坐标与尺寸单位均为毫米 mm）
  studio.document.rename('快速开始')
  studio.document.create() // 从空白文档开始搭建
  const page = studio.page.active
  page.update({ name: '首页', width: 210, height: 297 })

  // 3. 添加文本元素
  page.elements.add({
    type: 'text',
    x: 20,
    y: 30,
    width: 170,
    height: 20,
    props: { content: { format: 'plain', value: '你好，Print Studio！' }, fontSize: 22, fontWeight: '700' },
  })
  page.elements.add({
    type: 'text',
    x: 20,
    y: 58,
    width: 170,
    height: 12,
    props: {
      content: { format: 'plain', value: '这份模板完全由代码创建，不依赖可视化设计器界面。' },
      fontSize: 11,
      color: '#555555',
    },
  })

  // 4. 渲染为 HTML 并写入预览区（点运行查看真实渲染效果）
  const { html } = await studio.toHTML()
  document.body.innerHTML = html

  // 5. 导出模板 JSON（可保存到服务端或文件）
  console.log('模板 JSON：', studio.export.json())
} finally {
  studio.dispose() // 销毁实例，联动释放视图与渲染资源
}
`,
    },
    id: 'quick-start',
    label: '快速开始：第一张模板',
  },
  {
    files: {
      'main.js': `import { createDesigner } from '@printstack/print-studio'

const storageKey = 'print-studio:notice'

// 未传 initialDocument：默认打开内置欢迎模板（自洽、可直接试用）
const studio = createDesigner({
  storage: false,
  // 保存回调收到 PrintDocument 对象，宿主自行序列化传输
  async onSave(document) {
    localStorage.setItem(storageKey, JSON.stringify(document))
  },
})

// 挂载可视化设计器；resolve 即界面与插件就绪（容器需要有明确高度）
await studio.mount({ el: document.body })

// 保存：触发 onSave 并把文档对象写入 localStorage
await studio.document.save()

// 恢复：loadJson 读回保存的 JSON
const raw = localStorage.getItem(storageKey)
if (raw) {
  studio.document.loadJson(raw)
  console.log('模板已恢复')
}

// 预览与浏览器打印由用户点击触发：挂载后追加操作按钮
const actions = document.createElement('div')
actions.style.cssText =
  'position:fixed;right:16px;bottom:16px;display:flex;gap:8px;z-index:2147483647'

function action(text, onClick) {
  const button = document.createElement('button')
  button.textContent = text
  button.style.cssText = 'padding:8px 14px;cursor:pointer'
  button.onclick = () => void onClick()
  actions.append(button)
}

action('打开预览', async () => {
  const preview = await studio.preview()
  console.log('预览告警', preview.warnings.length, '条')
})
action('浏览器打印', () => studio.print())

document.body.append(actions)
`,
    },
    id: 'workspace',
    label: '设计器首例：挂载与保存',
  },
  {
    files: {
      'main.js': `import { createDesigner } from '@printstack/print-studio'

const studio = createDesigner({ storage: false })
try {
  studio.document.create() // 从空白文档开始搭建
  const page = studio.page.active
  page.update({ name: '元素一览', width: 210, height: 297 })

  // 文本：支持内嵌表达式 {{ 路径 | 格式化:参数 }}
  page.elements.add({
    type: 'text',
    x: 10,
    y: 10,
    width: 190,
    height: 14,
    props: {
      content: { format: 'plain', value: '客户：{{ order.customer }}\\n金额：{{ order.amount | currency:¥:2 }}' },
      fontSize: 12,
      autoHeight: true,
    },
  })

  // 矩形（可圆角）与椭圆
  page.elements.add({
    type: 'rect',
    x: 10,
    y: 40,
    width: 80,
    height: 30,
    props: { fill: '#f0f7ff', stroke: '#164b85', strokeWidth: 0.4, radius: 2 },
  })
  page.elements.add({
    type: 'ellipse',
    x: 100,
    y: 40,
    width: 40,
    height: 30,
    props: { stroke: '#333333', strokeWidth: 0.5, dash: 'dotted' },
  })

  // 线条：点驱动元素，points 是几何真身
  page.elements.add({
    type: 'line',
    x: 10,
    y: 80,
    width: 190,
    height: 0,
    points: [
      { x: 10, y: 80 },
      { x: 200, y: 80 },
    ],
    props: { color: '#333333', strokeWidth: 0.4, dash: 'dashed' },
  })

  // 一维条码（10 种码制）与二维码（L/M/Q/H 容错）
  page.elements.add({
    type: 'barcode',
    x: 10,
    y: 92,
    width: 70,
    height: 20,
    props: { value: 'SO-2026-001', format: 'CODE128', displayValue: true },
  })
  page.elements.add({
    type: 'qrcode',
    x: 100,
    y: 88,
    width: 26,
    height: 26,
    props: { value: 'https://example.com/order/SO-2026-001', level: 'M' },
  })

  // 表格：结构化绑定 rows + 跨页 + 合计行
  page.elements.add({
    type: 'table',
    x: 10,
    y: 128,
    width: 190,
    bindings: { rows: 'items' },
    props: {
      columns: [
        { title: '商品', bind: 'name', width: 3, align: 'left' },
        { title: '数量', bind: 'quantity', width: 1, align: 'right' },
        {
          title: '金额',
          bind: 'amount',
          width: 2,
          align: 'right',
          format: { type: 'currency', digits: 2 },
        },
      ],
      rows: [],
      heightMode: 'auto',
      pagination: {
        crossPage: true,
        repeatHeader: true,
        rowsPerPage: 20,
        fillEmptyRows: false,
        positionMode: 'flow',
      },
      summary: {
        enabled: true,
        position: 'bottom',
        scope: 'lastPage',
        columns: {
          0: { type: 'text', text: '合计' },
          2: { type: 'sum' },
        },
      },
    },
  })

  const input = {
    order: { customer: '张女士', amount: 1280 },
    items: Array.from({ length: 45 }, (_, i) => {
      return {
        name: '商品 ' + (i + 1),
        quantity: 2,
        amount: (i + 1) * 10,
      }
    }),
  }
  const { html } = await studio.toHTML(input)
  document.body.innerHTML = html
  console.log('渲染页数:', document.querySelectorAll('.print-page').length)
} finally {
  studio.dispose()
}
`,
    },
    id: 'elements',
    label: '八种内置元素一览',
  },
  {
    files: {
      'main.js': `import { createDesigner } from '@printstack/print-studio'

const studio = createDesigner({ storage: false })
try {
  studio.document.create() // 从空白文档开始搭建
  const page = studio.page.active
  page.update({ name: '客户通知单', width: 210, height: 297 })

  // 声明数据源：供设计器字段面板展示与示例数据回填
  studio.dataSource.upsert({
    key: 'customer',
    label: '客户信息',
    sampleData: { name: '张女士', phone: '13800000000' },
    schema: [
      { name: 'name', type: 'string', label: '姓名' },
      { name: 'phone', type: 'string', label: '电话' },
    ],
  })
  studio.dataSource.upsert({
    key: 'order',
    label: '订单信息',
    sampleData: { amount: 1280 },
    schema: [{ name: 'amount', type: 'number', label: '金额' }],
  })

  // 内嵌表达式：字符串内多个 {{ 路径 | 格式化:参数 }} 片段
  page.elements.add({
    type: 'text',
    x: 15,
    y: 30,
    width: 180,
    height: 70,
    props: {
      content: { format: 'plain', value: '尊敬的 {{ customer.name }}：\\n\\n' +
        '您的账户已开通，联系电话 {{ customer.phone }}。\\n' +
        '订单金额：{{ order.amount | currency:¥:2 }}\\n\\n' +
        '—— Print Studio 团队' },
      fontSize: 12,
      lineHeight: 1.6,
      autoHeight: true,
    },
  })

  const input = {
    customer: { name: '张女士', phone: '13800000000' },
    order: { amount: 1280 },
  }
  const { html, warnings } = await studio.toHTML(input)
  document.body.innerHTML = html
  console.log('求值完成，告警数:', warnings.length)
} finally {
  studio.dispose()
}
`,
    },
    id: 'data-binding',
    label: '数据源与表达式绑定',
  },
  {
    files: {
      'main.js': `import { createDesigner } from '@printstack/print-studio'

const studio = createDesigner({ storage: false })
try {
  studio.document.create() // 从空白文档开始搭建
  const page = studio.page.active
  page.update({ name: '标签阵列', width: 210, height: 297 })

  // 单枚标签：底框 + 商品名 + 条码
  const card = page.elements.add({
    type: 'rect',
    x: 10,
    y: 10,
    width: 60,
    height: 40,
    props: { fill: '#ffffff', stroke: '#cccccc', strokeWidth: 0.3, radius: 2 },
  })
  const name = page.elements.add({
    type: 'text',
    x: 13,
    y: 14,
    width: 54,
    height: 12,
    props: { content: { format: 'plain', value: '{{ name }}' }, fontSize: 10, fontWeight: '600' },
  })
  const code = page.elements.add({
    type: 'barcode',
    x: 16,
    y: 30,
    width: 48,
    height: 14,
    props: { value: '{{ barcode }}', format: 'CODE128', displayValue: false },
  })

  // 循环区块：每条数据平铺一组元素，grid 网格布局，超出页高自动分页
  studio.repeatGroup.create({
    pageId: page.id,
    elementIds: [card.id, name.id, code.id],
    name: '商品标签阵列',
    collection: 'items',
    direction: 'grid',
    columns: 3,
    gapX: 2.5,
    gapY: 3,
    positionMode: 'flow',
  })

  const items = Array.from({ length: 18 }, (_, i) => {
    return {
      name: '商品 ' + String(i + 1).padStart(2, '0'),
      barcode: '69012345678' + String(i).padStart(2, '0'),
    }
  })
  const { html } = await studio.toHTML({ items })
  document.body.innerHTML = html
  console.log('标签数量:', items.length)
} finally {
  studio.dispose()
}
`,
    },
    id: 'labels',
    label: '商品标签批量平铺',
  },
  {
    files: {
      'main.js': `import { createDesigner } from '@printstack/print-studio'

const studio = createDesigner({ storage: false })
try {
  studio.document.create() // 从空白文档开始搭建
  const page = studio.page.active
  page.update({
    name: '出库单',
    width: 210,
    height: 297,
    margins: { top: 20, right: 10, bottom: 15, left: 10 },
  })

  page.elements.add({
    type: 'text',
    x: 10,
    y: 22,
    width: 190,
    height: 10,
    props: { content: { format: 'plain', value: '出库单' }, fontSize: 16, fontWeight: '700', textAlign: 'center' },
  })
  page.elements.add({
    type: 'text',
    x: 10,
    y: 36,
    width: 190,
    height: 8,
    props: { content: { format: 'plain', value: '单号：CK-2026-0118    日期：2026-01-18' } },
  })

  // fillEmptyRows: true → 不足 rowsPerPage 时自动补空白行，保持单据版式稳定
  page.elements.add({
    type: 'table',
    x: 10,
    y: 48,
    width: 190,
    bindings: { rows: 'items' },
    props: {
      columns: [
        { title: '序号', bind: '$index', width: 1, align: 'center' },
        { title: '品名', bind: 'name', width: 4, align: 'left' },
        { title: '规格', bind: 'spec', width: 2, align: 'left' },
        { title: '数量', bind: 'quantity', width: 1, align: 'right' },
        { title: '出库人', bind: 'operator', width: 2, align: 'left' },
      ],
      rows: [],
      fontSize: 10,
      minRowHeightMm: 7,
      heightMode: 'auto',
      pagination: {
        crossPage: false,
        rowsPerPage: 12,
        fillEmptyRows: true,
        positionMode: 'fixed',
      },
    },
  })

  const input = {
    items: [
      { name: '热敏纸 80mm', spec: '80×60', quantity: 20, operator: '李明' },
      { name: '碳带', spec: '110×300', quantity: 5, operator: '李明' },
      { name: '扫描枪', spec: 'HD-6621', quantity: 2, operator: '王强' },
    ],
  }
  const { html } = await studio.toHTML(input)
  document.body.innerHTML = html
  console.log('不足 12 行的数据自动补齐了空白行')
} finally {
  studio.dispose()
}
`,
    },
    id: 'table-fill',
    label: '出入库单固定行数补空行',
  },
  {
    files: {
      'main.js': `import { createDesigner } from '@printstack/print-studio'

const input = {
  order: { number: 'SO-2026-001', customer: '示例客户' },
  items: Array.from({ length: 45 }, (_, i) => {
    return {
      name: '商品 ' + (i + 1),
      quantity: 2,
      amount: (i + 1) * 10,
    }
  }),
}

const studio = createDesigner({ storage: false })
try {
  studio.document.rename('订单与商品标签')
  studio.document.create() // 从空白文档开始搭建
  const page = studio.page.active
  page.update({
    name: '订单',
    width: 210,
    height: 297,
    margins: { top: 25, right: 10, bottom: 20, left: 10 },
  })

  // 数据源声明
  studio.dataSource.upsert({
    key: 'order',
    label: '订单',
    sampleData: input.order,
    schema: [
      { name: 'number', type: 'string' },
      { name: 'customer', type: 'string' },
    ],
  })
  studio.dataSource.upsert({
    key: 'items',
    label: '商品明细',
    sampleData: input.items.slice(0, 2),
    schema: [
      {
        name: 'item',
        type: 'array',
        children: [
          { name: 'name', type: 'string' },
          { name: 'quantity', type: 'number' },
          { name: 'amount', type: 'number' },
        ],
      },
    ],
  })

  // 页面模板（母版）：公司抬头 + 页码，应用到多页
  const stationery = studio.template.create({ name: '公司抬头与页码' })
  stationery.page.update({
    width: 210,
    height: 297,
    margins: { top: 25, right: 10, bottom: 20, left: 10 },
  })
  stationery.page.elements.add({
    type: 'text',
    x: 10,
    y: 8,
    width: 190,
    height: 10,
    props: { content: { format: 'plain', value: '示例公司 · {{ $document.documentName }}' }, fontSize: 16 },
  })
  stationery.page.elements.add({
    type: 'text',
    x: 10,
    y: 283,
    width: 190,
    height: 8,
    props: {
      content: { format: 'plain', value: '第 {{ $document.pageNumber }} / {{ $document.pageCount }} 页' },
      textAlign: 'center',
      fontSize: 9,
    },
  })
  studio.template.apply(stationery, [page])

  // 订单页：表头 + 跨页明细表 + 跟随区块（签字区跟随表格末尾）
  page.elements.add({
    type: 'text',
    x: 10,
    y: 27,
    width: 190,
    height: 10,
    props: { content: { format: 'plain', value: '订单：{{ order.number }}    客户：{{ order.customer }}' } },
  })
  const table = page.elements.add({
    type: 'table',
    x: 10,
    y: 42,
    width: 190,
    bindings: { rows: 'items' },
    props: {
      columns: [
        { title: '商品', bind: 'name', width: 3, align: 'left' },
        { title: '数量', bind: 'quantity', width: 1, align: 'right' },
        {
          title: '金额',
          bind: 'amount',
          width: 2,
          align: 'right',
          format: { type: 'number', digits: 2 },
        },
      ],
      rows: [],
      heightMode: 'auto',
      pagination: {
        crossPage: true,
        repeatHeader: true,
        rowsPerPage: 20,
        fillEmptyRows: false,
        positionMode: 'flow',
      },
      summary: {
        enabled: true,
        position: 'bottom',
        scope: 'lastPage',
        columns: { 0: { type: 'text', text: '合计' }, 2: { type: 'sum' } },
      },
    },
  })
  const signature = page.elements.add({
    type: 'text',
    x: 10,
    y: 70,
    width: 120,
    height: 12,
    props: { content: { format: 'plain', value: '收货人签字：____________' } },
  })
  studio.followBlock.create({
    pageId: page.id,
    elementIds: [signature.id],
    target: { kind: 'element', id: table.id },
    gap: 5,
    name: '签收区域',
  })

  // 标签页：循环区块 3 列平铺
  const labelPage = studio.page.create({
    name: '商品标签',
    width: 210,
    height: 297,
    margins: { top: 25, right: 10, bottom: 20, left: 10 },
  })
  studio.template.apply(stationery, [labelPage])
  const label = labelPage.elements.add({
    type: 'text',
    x: 10,
    y: 30,
    width: 55,
    height: 20,
    props: {
      content: { format: 'plain', value: '商品：{{ name }}\\n数量：{{ quantity | number:0 }}' },
      fontSize: 10,
    },
  })
  studio.repeatGroup.create({
    pageId: labelPage.id,
    elementIds: [label.id],
    name: '商品标签网格',
    collection: 'items',
    direction: 'grid',
    columns: 3,
    gapX: 5,
    gapY: 3,
    positionMode: 'flow',
  })

  studio.page.setActive(page)
  const { html } = await studio.toHTML(input)
  document.body.innerHTML = html
  console.log(
    '订单 + 标签渲染完成，页数:',
    document.querySelectorAll('.print-page').length,
  )
} finally {
  studio.dispose()
}
`,
    },
    id: 'order-full',
    label: '完整订单：模板 + 明细 + 标签',
  },
  {
    files: {
      'main.js': `import { createDesigner } from '@printstack/print-studio'

// 实例与视图分离：mount 按需加载设计器视图（异步）
const studio = createDesigner({ storage: false })
try {
  studio.document.rename('挂载设计器')
  studio.document.create() // 从空白文档开始搭建
  const page = studio.page.active
  page.update({ name: '首页', width: 210, height: 297 })
  page.elements.add({
    type: 'text',
    x: 20,
    y: 30,
    width: 170,
    height: 14,
    props: { content: { format: 'plain', value: '试试在下方设计器里直接编辑' }, fontSize: 14 },
  })

  // 挂载到预览区容器；resolve 即界面与插件就绪
  await studio.mount({ el: document.body })
  console.log('设计器已挂载。')

  // 事件订阅：返回解绑函数
  const off = studio.events.on('selection:changed', (event) => {
    console.log('选中变化:', event)
  })

  // studio.unmount() // 只卸载视图，实例与文档保留
  // studio.dispose() // 销毁实例（联动 unmount），实例不可再用
} catch (error) {
  console.error(error)
}
`,
    },
    id: 'mount-designer',
    label: '挂载可视化设计器',
  },
  {
    files: {
      'main.js': `import { createPrinter, deserializeDocument } from '@printstack/print-studio'

// 纯输出运行时：不包含设计器，适合后台任务或已存模板的直接输出
const templateSource = {
  version: '1.0',
  name: '货架标签',
  pages: [
    {
      id: 'page-1',
      name: '标签',
      width: 100,
      height: 150,
      background: '#ffffff',
      elements: [
        {
          id: 'el-title',
          type: 'text',
          x: 8,
          y: 10,
          width: 84,
          height: 12,
          props: {
            content: { format: 'plain', value: '{{ zone }} 区 · 货架 {{ shelf }}' },
            fontSize: 13,
            fontWeight: '700',
          },
        },
        {
          id: 'el-code',
          type: 'barcode',
          x: 15,
          y: 30,
          width: 70,
          height: 20,
          props: { value: '{{ code }}', format: 'CODE128', displayValue: true },
        },
      ],
    },
  ],
}
const input = { zone: 'A', shelf: '03-2', code: 'A03202600118' }

// HTML 直接渲染到预览区（不触发下载）
const htmlRenderer = createPrinter({ rendering: { worker: false } })
try {
  // 外部模板 JSON 先反序列化，补齐可见性、透明度等运行时默认字段
  const { document: template } = deserializeDocument(
    templateSource,
    htmlRenderer.elements,
  )
  const { html } = await htmlRenderer.toHTML(template, input)
  document.body.innerHTML = html
} finally {
  htmlRenderer.dispose()
}

// 导出必须由用户触发：点击按钮才生成并下载 PDF
const button = document.createElement('button')
button.textContent = '导出 PDF'
button.style.cssText =
  'position:fixed;top:12px;right:12px;padding:8px 16px;cursor:pointer'
button.onclick = async () => {
  button.disabled = true
  // 每次导出独立创建渲染器，导出完成立即释放
  const renderer = createPrinter({ rendering: { worker: false } })
  try {
    const { document: template } = deserializeDocument(templateSource, renderer.elements)
    const { blob } = await renderer.toPDF(template, input)
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'shelf-label.pdf'
    link.click()
    URL.revokeObjectURL(url)
    console.log('PDF 已导出，体积:', blob.size, '字节')
  } finally {
    renderer.dispose()
    button.disabled = false
  }
}
document.body.append(button)
console.log('模板已渲染为 HTML。点击「导出 PDF」按钮才会生成并下载文件')
`,
    },
    id: 'renderer',
    label: '纯输出渲染与 PDF 导出',
  },
  {
    files: {
      'main.js': `import { createDesigner } from '@printstack/print-studio'

const studio = createDesigner({ storage: false })
try {
  studio.document.create() // 从空白文档开始搭建
  const page = studio.page.active
  page.update({ name: '面单', width: 100, height: 150 })

  page.elements.add({
    type: 'text',
    x: 8,
    y: 10,
    width: 84,
    height: 12,
    props: { content: { format: 'plain', value: '收件人：{{ customer.name }}' }, fontSize: 12, fontWeight: '700' },
  })
  page.elements.add({
    type: 'text',
    x: 8,
    y: 26,
    width: 84,
    height: 24,
    props: { content: { format: 'plain', value: '地址：{{ customer.address }}' }, fontSize: 9, autoHeight: true },
  })
  page.elements.add({
    type: 'qrcode',
    x: 8,
    y: 60,
    width: 24,
    height: 24,
    props: { value: '{{ customer.trackingNo }}', level: 'M' },
  })
  page.elements.add({
    type: 'text',
    x: 8,
    y: 88,
    width: 84,
    height: 8,
    props: { content: { format: 'plain', value: '运单号：{{ customer.trackingNo }}' }, fontSize: 9 },
  })

  const customers = [
    { name: '张女士', address: '上海市浦东新区世纪大道 100 号', trackingNo: 'SF1000001' },
    { name: '李先生', address: '杭州市西湖区文一西路 96 号', trackingNo: 'SF1000002' },
    { name: '王女士', address: '广州市天河区体育西路 5 号', trackingNo: 'SF1000003' },
  ]

  // 首条数据渲染 HTML 预览（不触发导出）
  const { html } = await studio.toHTML({ customer: customers[0] })
  document.body.innerHTML = html

  // 批量导出由用户点击触发：逐条数据渲染 PDF（每条一份独立文件）
  const button = document.createElement('button')
  button.textContent = \`批量导出 \${customers.length} 份面单 PDF\`
  button.style.cssText =
    'position:fixed;top:12px;right:12px;padding:8px 16px;cursor:pointer'
  button.onclick = async () => {
    button.disabled = true
    try {
      for (const [index, customer] of customers.entries()) {
        const { blob } = await studio.toPDF({ customer })
        const url = URL.createObjectURL(blob)
        const link = document.createElement('a')
        link.href = url
        link.download = \`waybill-\${customer.trackingNo}.pdf\`
        link.click()
        URL.revokeObjectURL(url)
        console.log('第', index + 1, '份面单 PDF 已生成：', blob.size, '字节')
      }
      console.log('批量导出完成，共', customers.length, '份')
    } finally {
      button.disabled = false
    }
  }
  document.body.append(button)

  // 批量打印只需把同一模板对每条数据调用 studio.print({ customer })
  // 浏览器打印对话框由用户确认，浏览器会合并为一次连续输出
  console.log('点击「批量导出」按钮才会生成并下载 PDF')
} finally {
  studio.dispose()
}
`,
    },
    id: 'batch-export',
    label: '批量打印与批量导出',
  },
  {
    files: {
      'main.js': `import { createDesigner } from '@printstack/print-studio'

const studio = createDesigner({ storage: false })
// 搭建模板与数据源；preview() 对注入数据后的输出效果进行预览，不落纸
studio.document.rename('收款收据')
studio.document.create()
const page = studio.page.active
page.update({ name: '收款收据', width: 210, height: 297 })
studio.dataSource.upsert({
  key: 'customer',
  label: '客户信息',
  sampleData: { name: '张女士', amount: 1280 },
  schema: [
    { name: 'name', type: 'string', label: '姓名' },
    { name: 'amount', type: 'number', label: '金额' },
  ],
})
page.elements.add({
  type: 'text',
  x: 15,
  y: 20,
  width: 180,
  height: 40,
  props: {
    content: { format: 'plain', value: '收款收据\\n客户：{{ customer.name }}\\n金额：{{ customer.amount | currency:¥:2 }}' },
    fontSize: 14,
    lineHeight: 1.8,
    autoHeight: true,
  },
})

// 预览打开方式由用户点击触发，不在页面加载时自动执行
const input = { customer: { name: '张女士', amount: 1280 } }
const box = document.createElement('div') // 嵌入容器：需有明确高度
box.style.cssText =
  'height:420px;margin:0 12px 12px;border:1px solid #ddd;position:relative'
const actions = document.createElement('div')
actions.style.cssText =
  'display:flex;gap:8px;flex-wrap:wrap;padding:12px;font-family:sans-serif'

let current

function action(text, onClick) {
  const button = document.createElement('button')
  button.textContent = text
  button.style.cssText = 'padding:6px 14px;cursor:pointer'
  button.onclick = () => void onClick()
  actions.append(button)
}

action('全屏遮罩预览', async () => {
  current?.close()
  current = await studio.preview(input) // 缺省全屏遮罩，右上角 × 关闭
  console.log('预览告警', current.warnings.length, '条')
})
action('嵌入容器预览', async () => {
  current?.close()
  current = await studio.preview(input, { container: box })
  console.log('预览告警', current.warnings.length, '条')
})
action('designer 模式完整打印预览', async () => {
  current?.close()
  // mode: 'designer' 独立挂载完整打印预览，无需挂载设计器
  current = await studio.preview(input, { mode: 'designer', container: box })
  console.log('完整打印预览告警', current.warnings.length, '条')
})
action('关闭预览', () => {
  current?.close()
  current = undefined
})

document.body.append(actions, box)
console.log('点击按钮打开对应形态的预览；handle.close() 或关闭窗口释放会话')
`,
    },
    id: 'preview',
    label: '打印预览：两种模式',
  },
  {
    files: {
      'main.js': `import { createDesigner } from '@printstack/print-studio'

const studio = createDesigner({ storage: false })
studio.document.rename('快递面单')
studio.document.create()
const page = studio.page.active
page.update({ name: '面单', width: 100, height: 150 })
page.elements.add({
  type: 'text',
  x: 8,
  y: 10,
  width: 84,
  height: 12,
  props: { content: { format: 'plain', value: '客户：{{ customer.name }}' }, fontSize: 12, fontWeight: '700' },
})
page.elements.add({
  type: 'text',
  x: 8,
  y: 26,
  width: 84,
  height: 8,
  props: { content: { format: 'plain', value: '运单号：{{ customer.trackingNo }}' }, fontSize: 9 },
})

const input = { customer: { name: '张女士', trackingNo: 'SF102600118' } }

// 先渲染 HTML 供查看（不触发打印）
const { html } = await studio.toHTML(input)
document.body.innerHTML = html

// 浏览器打印对话框必须由用户点击触发
const button = document.createElement('button')
button.textContent = '调起浏览器打印对话框'
button.style.cssText =
  'position:fixed;top:12px;right:12px;padding:8px 16px;cursor:pointer'
button.onclick = async () => {
  button.disabled = true
  try {
    const { warnings } = await studio.print(input)
    console.log(
      '打印任务已提交（resolve）；告警',
      warnings.length,
      '条。是否出纸由浏览器对话框决定',
    )
  } finally {
    button.disabled = false
  }
}
document.body.append(button)
console.log('点击按钮调起浏览器打印对话框；打印预览请用 studio.preview()')
`,
    },
    id: 'print',
    label: '浏览器打印',
  },
  {
    files: {
      'main.js': `import { createDesigner } from '@printstack/print-studio'

const studio = createDesigner({ storage: false })
try {
  studio.document.rename('客户通知单')
  studio.document.create() // 从空白文档开始搭建
  const page = studio.page.active
  page.update({ width: 210, height: 297, name: '通知单' })
  page.elements.add({
    type: 'text',
    x: 20,
    y: 30,
    width: 170,
    height: 20,
    props: { content: { format: 'plain', value: '尊敬的 {{ customer.name }}，您的订单已发货。' }, fontSize: 14 },
  })

  const result = await studio.toHTML({ customer: { name: '张女士' } })
  document.body.innerHTML = result.html
  console.log('HTML 已生成；告警', result.warnings.length, '条')
  console.log('模板 JSON 长度:', studio.export.json().length, '字符')
} finally {
  studio.dispose()
}
`,
    },
    id: 'code-first',
    label: '生成客户通知单',
  },
  {
    files: {
      'main.js': `import { createDesigner } from '@printstack/print-studio'

// —— 页面与元素操作 ——
const pages = createDesigner({ storage: false })
try {
  pages.document.rename('配送单')
  const page = pages.page.create({
    name: '80mm 小票',
    width: 80,
    height: 200,
    background: '#ffffff',
    margins: { top: 5, right: 5, bottom: 5, left: 5 },
  })
  pages.page.setActive(page)
  const title = page.elements.add({
    type: 'text',
    x: 5,
    y: 5,
    width: 70,
    height: 10,
    props: { content: { format: 'plain', value: '配送单' }, fontSize: 16, textAlign: 'center' },
  })
  title.update({ x: 8, width: 64 }) // 实体句柄直接 update
  page.elements.updateProps(title, { content: { format: 'plain', value: '配送单（客户联）' } })
  page.elements.rename(title, '标题')
  const duplicate = pages.page.duplicate(page)
  if (duplicate) {
    duplicate.update({ name: '存根联', background: '#fffdf5' })
    pages.page.remove(duplicate)
  }
  const json = pages.export.json()
  pages.document.loadJson(json) // 导出与导入往返校验
  console.log('页面与元素操作完成，模板 JSON 长度:', json.length, '字符')
} finally {
  pages.dispose()
}

// —— 选区与批量排版 ——
const studio = createDesigner({ storage: false })
try {
  const page = studio.page.active
  const titles = [20, 50, 85].map((y) => {
    return page.elements.add({ type: 'text', x: 10, y, width: 60 })
  })
  studio.page.setActive(page)
  studio.selection.set(titles)
  studio.edit.align('left') // 选区左对齐
  studio.edit.distribute('vcenter') // 纵向等距分布
  studio.edit.nudge(2, 0) // 整体微调位移
  studio.edit.sendTo('front') // 置于顶层
  studio.edit.copy()
  const target = studio.page.create({ name: '复制目标页' })
  studio.page.setActive(target)
  studio.edit.paste()
  studio.edit.duplicate()
  studio.edit.cut()
  studio.edit.paste()
  studio.edit.delete()
  studio.selection.all()
  console.log('全选元素数:', studio.selection.ids.length)
  studio.selection.clear()
} finally {
  studio.dispose()
}
`,
    },
    id: 'studio',
    label: '页面与元素操作',
  },
  {
    files: {
      'main.js': `import { createDesigner } from '@printstack/print-studio'

const storageKey = 'print-studio:binding'
const bindingInput = {
  order: { number: 'SO-002', amount: 98, customer: { name: '李先生' } },
  items: [{ name: '纸张' }, { name: '墨盒' }],
}

const studio = createDesigner({
  storage: {
    get() {
      return localStorage.getItem(storageKey)
    },
    set(json) {
      localStorage.setItem(storageKey, json)
    },
  },
  async onSave(document) {
    localStorage.setItem(storageKey, JSON.stringify(document))
  },
})
try {
  studio.document.create() // 从空白文档开始搭建
  // 声明数据源：供设计器字段面板展示与示例数据回填
  studio.dataSource.upsert({
    key: 'order',
    label: '订单',
    description: '打印输入中的 order 对象',
    schema: [
      { name: 'number', type: 'string' },
      { name: 'amount', type: 'number' },
      {
        name: 'customer',
        type: 'object',
        children: [{ name: 'name', type: 'string' }],
      },
    ],
    sampleData: { number: 'SO-001', amount: 1280, customer: { name: '张女士' } },
  })
  studio.dataSource.upsert({
    key: 'items',
    label: '明细',
    schema: [
      { name: 'item', type: 'array', children: [{ name: 'name', type: 'string' }] },
    ],
    sampleData: [{ name: '纸张' }],
  })
  console.log('已配置数据源:', studio.dataSource.list.map((s) => s.key).join('、'))

  const page = studio.page.active
  page.update({ width: 210, height: 297 })
  // 表达式绑定：字符串内多个 {{ 路径 | 格式化:参数 }} 片段
  const text = page.elements.add({
    type: 'text',
    x: 10,
    y: 20,
    width: 180,
    height: 30,
    props: {
      content: { format: 'plain', value: '订单：{{ order.number }}\\n客户：{{ order.customer.name }}\\n' +
        '金额：{{ order.amount | currency:¥:2 }}' },
      autoHeight: true,
    },
  })
  // 表格行绑定：bindings.rows 指向数据源数组
  const table = page.elements.add({
    type: 'table',
    x: 10,
    y: 60,
    width: 180,
    bindings: { rows: 'items' },
    props: {
      columns: [{ title: '商品', bind: 'name', width: 1, align: 'left' }],
      rows: [],
    },
  })

  const sample = await studio.export.html() // 缺省用数据源 sampleData 回填
  const real = await studio.export.html(bindingInput) // 传入真实数据求值
  document.body.innerHTML = real.html
  console.log(
    '示例数据告警',
    sample.warnings.length,
    '条；真实数据告警',
    real.warnings.length,
    '条',
  )

  // 解绑对比：同一元素也可以退回固定内容 + 静态行
  page.elements.updateProps(text, { content: { format: 'plain', value: '固定说明，不使用业务绑定' } })
  page.elements.update(table, { bindings: {} })
  page.elements.updateProps(table, { rows: [['纸张'], ['墨盒']] })

  await studio.document.save()
  studio.document.loadJson(localStorage.getItem(storageKey))
  console.log('已保存并重新加载，页面数:', studio.page.list.length)
} finally {
  studio.dispose()
}
`,
    },
    id: 'document',
    label: '数据源与绑定',
  },
  {
    files: {
      'main.js': `import { createDesigner } from '@printstack/print-studio'

// —— 页面模板与奇偶页 ——
const booklet = createDesigner({ storage: false })
try {
  booklet.document.create() // 从空白文档开始搭建
  const page = booklet.page.active
  const footer = booklet.template.create({ name: '公司页脚' })
  footer.page.update({ width: 210, height: 297 })
  footer.page.elements.add({
    type: 'text',
    x: 10,
    y: 282,
    width: 190,
    height: 8,
    props: { content: { format: 'plain', value: '{{ $document.pageNumber }} / {{ $document.pageCount }}' } },
  })
  // 模板继承：双面报告基于页脚模板，奇偶页边距镜像
  const report = booklet.template.create({ name: '双面报告' })
  report.update({
    baseTemplateId: footer.id,
    facingPages: true,
    background: '#ffffff',
  })
  report.page.update({
    width: 210,
    height: 297,
    margins: { top: 25, right: 15, bottom: 20, left: 20 },
  })
  report.page.elements.add({
    type: 'text',
    x: 20,
    y: 10,
    width: 170,
    props: { content: { format: 'plain', value: '报告 · 奇数页' } },
  })
  const evenPage = report.evenPage
  if (evenPage) {
    evenPage.update({ margins: { top: 25, right: 20, bottom: 20, left: 15 } })
    evenPage.elements.add({
      type: 'text',
      x: 15,
      y: 10,
      width: 170,
      props: { content: { format: 'plain', value: '报告 · 偶数页' }, textAlign: 'right' },
    })
  }
  const secondPage = booklet.page.create({ name: '第二页' })
  booklet.template.apply(report, [page, secondPage])
  console.log(
    '模板列表:',
    booklet.template.list.map((t) => t.data?.name).join('、'),
    '；并应用到 2 个页面',
  )
  const { html } = await booklet.toHTML({})
  document.body.innerHTML = html
  console.log('双面报告渲染页数:', document.querySelectorAll('.print-page').length)
} finally {
  booklet.dispose()
}

// —— 循环标签与跟随链 ——
const studio = createDesigner({ storage: false })
try {
  const page = studio.page.active
  page.update({ margins: { top: 15, right: 10, bottom: 15, left: 10 } })
  const label = page.elements.add({
    type: 'text',
    x: 10,
    y: 20,
    width: 55,
    height: 18,
    props: { content: { format: 'plain', value: '{{ name }}\\n{{ price | currency:¥:2 }}' } },
  })
  const code = page.elements.add({
    type: 'qrcode',
    x: 10,
    y: 40,
    width: 18,
    height: 18,
    props: { value: '{{ url }}' },
  })
  // 循环区块：grid 网格平铺，超页自动分页
  const repeat = studio.repeatGroup.create({
    pageId: page.id,
    elementIds: [label.id, code.id],
    collection: 'items',
    name: '标签',
    direction: 'grid',
    columns: 3,
    gapX: 5,
    gapY: 4,
    positionMode: 'flow',
  })
  if (!repeat) {
    throw new Error('标签创建失败')
  }
  // 跟随链：批次信息跟随循环区块，签字区域再跟随批次信息
  const total = page.elements.add({
    type: 'text',
    x: 10,
    y: 80,
    width: 150,
    props: { content: { format: 'plain', value: '本批次：{{ batch.number }}' } },
  })
  const summary = studio.followBlock.create({
    pageId: page.id,
    elementIds: [total.id],
    target: { kind: 'repeatGroup', id: repeat.id },
    gap: 5,
    name: '批次信息',
  })
  if (!summary) {
    throw new Error('批次信息创建失败')
  }
  const signature = page.elements.add({
    type: 'text',
    x: 10,
    y: 100,
    width: 150,
    props: { content: { format: 'plain', value: '经办人：____________' } },
  })
  const finalBlock = studio.followBlock.create({
    pageId: page.id,
    elementIds: [signature.id],
    target: { kind: 'followBlock', id: summary.id },
    gap: 8,
  })
  if (!finalBlock) {
    throw new Error('签字区域创建失败')
  }
  repeat.update({ columns: 2, gapX: 10 }) // 区块参数可随时调整
  summary.update({ name: '批次与合计', gap: 6 })

  const input = {
    batch: { number: 'B-2026-018' },
    items: Array.from({ length: 12 }, (_, i) => {
      return {
        name: '商品 ' + (i + 1),
        price: (i + 1) * 15,
        url: 'https://example.com/item/' + (i + 1),
      }
    }),
  }
  const { html, warnings } = await studio.toHTML(input)
  document.body.innerHTML = html
  console.log('标签平铺完成；告警', warnings.length, '条')
} finally {
  studio.dispose()
}
`,
    },
    id: 'layout',
    label: '页面模板与循环标签',
  },
  {
    files: {
      'main.js': `import { createDesigner } from '@printstack/print-studio'

const input = {
  order: { number: 'SO-2026-001', customer: '示例客户' },
  items: Array.from({ length: 45 }, (_, i) => {
    return {
      name: '商品 ' + (i + 1),
      quantity: 2,
      amount: (i + 1) * 10,
    }
  }),
}

const studio = createDesigner({ storage: false })
try {
  studio.document.create() // 从空白文档开始搭建
  studio.document.rename('订单与商品标签')
  const page = studio.page.active
  page.update({
    name: '订单',
    width: 210,
    height: 297,
    margins: { top: 25, right: 10, bottom: 20, left: 10 },
  })

  // 数据源声明（供设计器字段面板与示例回填）
  studio.dataSource.upsert({
    key: 'order',
    label: '订单',
    sampleData: input.order,
    schema: [
      { name: 'number', type: 'string' },
      { name: 'customer', type: 'string' },
    ],
  })
  studio.dataSource.upsert({
    key: 'items',
    label: '商品明细',
    sampleData: input.items.slice(0, 2),
    schema: [
      {
        name: 'item',
        type: 'array',
        children: [
          { name: 'name', type: 'string' },
          { name: 'quantity', type: 'number' },
          { name: 'amount', type: 'number' },
        ],
      },
    ],
  })

  // 母版：公司抬头 + 页码
  const stationery = studio.template.create({ name: '公司抬头与页码' })
  stationery.page.update({
    width: 210,
    height: 297,
    margins: { top: 25, right: 10, bottom: 20, left: 10 },
  })
  stationery.page.elements.add({
    type: 'text',
    x: 10,
    y: 8,
    width: 190,
    height: 10,
    props: { content: { format: 'plain', value: '示例公司 · {{ $document.documentName }}' }, fontSize: 16 },
  })
  stationery.page.elements.add({
    type: 'text',
    x: 10,
    y: 283,
    width: 190,
    height: 8,
    props: {
      content: { format: 'plain', value: '第 {{ $document.pageNumber }} / {{ $document.pageCount }} 页' },
      textAlign: 'center',
      fontSize: 9,
    },
  })
  studio.template.apply(stationery, [page])

  // 订单页：跨页明细表 + 合计行 + 跟随签收区
  page.elements.add({
    type: 'text',
    x: 10,
    y: 27,
    width: 190,
    height: 10,
    props: { content: { format: 'plain', value: '订单：{{ order.number }}    客户：{{ order.customer }}' } },
  })
  const table = page.elements.add({
    type: 'table',
    x: 10,
    y: 42,
    width: 190,
    bindings: { rows: 'items' },
    props: {
      columns: [
        { title: '商品', bind: 'name', width: 3, align: 'left' },
        { title: '数量', bind: 'quantity', width: 1, align: 'right' },
        {
          title: '金额',
          bind: 'amount',
          width: 2,
          align: 'right',
          format: { type: 'number', digits: 2 },
        },
      ],
      rows: [],
      heightMode: 'auto',
      pagination: {
        crossPage: true,
        repeatHeader: true,
        rowsPerPage: 20,
        fillEmptyRows: false,
        positionMode: 'flow',
      },
      summary: {
        enabled: true,
        position: 'bottom',
        scope: 'lastPage',
        columns: { 0: { type: 'text', text: '合计' }, 2: { type: 'sum' } },
      },
    },
  })
  const signature = page.elements.add({
    type: 'text',
    x: 10,
    y: 70,
    width: 120,
    height: 12,
    props: { content: { format: 'plain', value: '收货人签字：____________' } },
  })
  studio.followBlock.create({
    pageId: page.id,
    elementIds: [signature.id],
    target: { kind: 'element', id: table.id },
    gap: 5,
    name: '签收区域',
  })

  // 标签页：循环区块 3 列平铺
  const labelPage = studio.page.create({
    name: '商品标签',
    width: 210,
    height: 297,
    margins: { top: 25, right: 10, bottom: 20, left: 10 },
  })
  studio.template.apply(stationery, [labelPage])
  const label = labelPage.elements.add({
    type: 'text',
    x: 10,
    y: 30,
    width: 55,
    height: 20,
    props: {
      content: { format: 'plain', value: '商品：{{ name }}\\n数量：{{ quantity | number:0 }}' },
      fontSize: 10,
    },
  })
  studio.repeatGroup.create({
    pageId: labelPage.id,
    elementIds: [label.id],
    name: '商品标签网格',
    collection: 'items',
    direction: 'grid',
    columns: 3,
    gapX: 5,
    gapY: 3,
    positionMode: 'flow',
  })

  studio.page.setActive(page)
  const { html, warnings } = await studio.toHTML(input)
  document.body.innerHTML = html
  console.log(
    '订单文档输出完成；页数:',
    document.querySelectorAll('.print-page').length,
    '；告警',
    warnings.length,
    '条',
  )

  // PDF 导出由用户点击触发
  const button = document.createElement('button')
  button.textContent = '导出订单 PDF'
  button.style.cssText =
    'position:fixed;top:12px;right:12px;padding:8px 16px;cursor:pointer'
  button.onclick = async () => {
    button.disabled = true
    try {
      const { blob } = await studio.toPDF(input)
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = 'order.pdf'
      link.click()
      URL.revokeObjectURL(url)
      console.log('订单 PDF 已导出，体积:', blob.size, '字节')
    } finally {
      button.disabled = false
    }
  }
  document.body.append(button)
} catch (error) {
  studio.dispose()
  throw error
}
window.addEventListener('pagehide', () => studio.dispose(), { once: true })
`,
    },
    id: 'order',
    label: '完整订单',
  },
  {
    files: {
      'main.js': `import { createDesigner } from '@printstack/print-studio'

// 边界数据场景：验证空数组、超长文本与跨页明细的输出表现
const scenarios = [
  {
    id: 'empty',
    label: '空数组',
    input: { customer: { name: '张女士' }, items: [] },
  },
  {
    id: 'long',
    label: '长文本',
    input: {
      customer: { name: '需要换行的客户名称'.repeat(12) },
      items: [{ name: '明细结束标记' }],
    },
  },
  {
    id: 'pages',
    label: '跨页明细',
    input: {
      customer: { name: '张女士' },
      items: Array.from({ length: 45 }, (_, i) => {
        return { name: '商品-' + (i + 1) }
      }),
    },
  },
]

const studio = createDesigner({ storage: false })
try {
  studio.document.create() // 从空白文档开始搭建
  const page = studio.page.active
  studio.template.detach(page) // 摆脱欢迎模板的母版影响
  page.update({
    width: 100,
    height: 120,
    margins: { top: 10, right: 10, bottom: 10, left: 10 },
  })
  const image = page.elements.add({
    type: 'image',
    x: 80,
    y: 10,
    width: 10,
    height: 10,
    props: {
      src:
        'data:image/svg+xml;charset=utf-8,' +
        encodeURIComponent(
          '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><rect width="40" height="40" fill="#164b85"/></svg>',
        ),
      fit: 'contain',
    },
  })
  page.elements.add({
    type: 'text',
    x: 10,
    y: 10,
    width: 65,
    height: 30,
    props: { content: { format: 'plain', value: '客户：{{ customer.name }}' }, fontSize: 10 },
  })
  page.elements.add({
    type: 'table',
    x: 10,
    y: 45,
    width: 80,
    bindings: { rows: 'items' },
    props: {
      columns: [{ title: '商品名称', bind: 'name', width: 1 }],
      rows: [],
      heightMode: 'auto',
      pagination: {
        crossPage: true,
        repeatHeader: true,
        rowsPerPage: 8,
        fillEmptyRows: false,
        positionMode: 'flow',
      },
    },
  })

  // 输出容器与操作按钮分开：切换场景不会覆盖按钮
  const outputBox = document.createElement('div')
  outputBox.style.cssText =
    'position:fixed;inset:60px 12px 12px;overflow:auto;background:#fff'
  const bar = document.createElement('div')
  bar.style.cssText =
    'position:fixed;top:12px;left:12px;display:flex;gap:8px;z-index:2147483647'
  document.body.append(bar, outputBox)

  let currentInput = scenarios[2].input

  for (const scenario of scenarios) {
    const button = document.createElement('button')
    button.textContent = '输出：' + scenario.label
    button.style.cssText = 'padding:8px 12px;cursor:pointer'
    button.onclick = async () => {
      button.disabled = true
      try {
        currentInput = scenario.input
        const { html, warnings } = await studio.toHTML(scenario.input)
        outputBox.innerHTML = html
        console.log(
          '场景',
          scenario.label,
          '完成；页数:',
          outputBox.querySelectorAll('.print-page').length,
          '；告警',
          warnings.length,
          '条',
        )
      } finally {
        button.disabled = false
      }
    }
    bar.append(button)
  }

  // PDF 导出由用户点击触发（当前选中的场景数据）
  const pdfButton = document.createElement('button')
  pdfButton.textContent = '导出当前场景 PDF'
  pdfButton.style.cssText = 'padding:8px 12px;cursor:pointer'
  pdfButton.onclick = async () => {
    pdfButton.disabled = true
    try {
      const { blob } = await studio.toPDF(currentInput)
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = 'output-case.pdf'
      link.click()
      URL.revokeObjectURL(url)
      console.log('PDF 已导出，体积:', blob.size, '字节')
    } finally {
      pdfButton.disabled = false
    }
  }
  bar.append(pdfButton)

  // 初始渲染跨页明细场景
  const { html } = await studio.toHTML(currentInput)
  outputBox.innerHTML = html
  console.log(
    '跨页明细页数:',
    outputBox.querySelectorAll('.print-page').length,
    '；点击按钮切换数据场景',
  )
} catch (error) {
  studio.dispose()
  throw error
}
window.addEventListener('pagehide', () => studio.dispose(), { once: true })
`,
    },
    id: 'output',
    label: '打印数据与分页',
  },
  {
    files: {
      'main.js': `import { createDesigner } from '@printstack/print-studio'

const studio = createDesigner({ storage: false })

// 日志面板：所有订阅回调把事件追加到这里
const log = document.createElement('pre')
log.style.cssText =
  'position:fixed;left:12px;right:12px;bottom:12px;top:60px;margin:0;' +
  'padding:10px;border:1px solid #ddd;border-radius:6px;background:#f8f8f8;' +
  'font-family:monospace;font-size:12px;overflow:auto;white-space:pre-wrap'
document.body.append(log)

function appendLog(line) {
  log.textContent = log.textContent ? log.textContent + '\\n' + line : line
}

// 命名事件订阅：回调收到领域负载
const offNamed = [
  studio.events.on('document:changed', () => {
    appendLog('document:changed 文档内容已变化')
  }),
  studio.events.on('history:changed', (state) => {
    appendLog('history:changed 可撤销 ' + state.canUndo + ' / 可重做 ' + state.canRedo)
  }),
  studio.events.on('page:added', ({ pageId }) => {
    appendLog('page:added ' + pageId)
  }),
]
// 通配订阅：只关心事件类型时使用
const offWildcard = studio.events.on('*', (type) => {
  appendLog('* ' + type)
})

// 演示按钮：操作触发事件，观察日志
const bar = document.createElement('div')
bar.style.cssText =
  'position:fixed;top:12px;left:12px;display:flex;gap:8px;z-index:2147483647'

function action(text, onClick) {
  const button = document.createElement('button')
  button.textContent = text
  button.style.cssText = 'padding:8px 14px;cursor:pointer'
  button.onclick = () => void onClick()
  bar.append(button)
}

action('新增页面', () => {
  studio.page.create({ name: '页面 ' + (studio.page.list.length + 1) })
})
action('添加文本', () => {
  const page = studio.page.active
  if (page) {
    page.elements.add({ type: 'text', x: 10, y: 10, width: 80, height: 12 })
  }
})
action('撤销', () => studio.history.undo())
action('清空日志', () => {
  log.textContent = ''
})
action('停止监听', () => {
  for (const off of offNamed) {
    off()
  }
  offWildcard()
  appendLog('已全部解除订阅，后续操作不再记录')
})

document.body.append(bar)
console.log('点击按钮触发事件；事件负载与解绑函数见控制台说明')
`,
    },
    id: 'events',
    label: '事件日志',
  },
  {
    files: {
      'main.js': `import { createDesigner } from '@printstack/print-studio'

const studio = createDesigner({ storage: false })

// 挂载容器：需要有明确高度
const box = document.createElement('div')
box.style.cssText =
  'position:fixed;inset:60px 12px 12px;border:1px solid #ddd;border-radius:6px'
const bar = document.createElement('div')
bar.style.cssText =
  'position:fixed;top:12px;left:12px;display:flex;gap:8px;z-index:2147483647'

function action(text, onClick) {
  const button = document.createElement('button')
  button.textContent = text
  button.style.cssText = 'padding:8px 14px;cursor:pointer'
  button.onclick = () => void onClick()
  bar.append(button)
}

let mounted = false
let offState

action('挂载设计器', async () => {
  if (mounted) {
    return
  }
  mounted = true
  // mount 异步加载设计器视图；resolve 即界面与插件就绪
  await studio.mount({
    el: box,
    onDirtyChange(dirty) {
      console.log('未保存：', dirty)
    },
    onError(error) {
      console.error('设计器错误', error)
    },
  })
  console.log('设计器已挂载；控制台输出状态快照')
  // 订阅状态快照：activePageId / canUndo / dirty
  function renderState() {
    const state = studio.state.getSnapshot()
    console.log(
      '状态快照:',
      state.activePageId,
      'canUndo:',
      state.canUndo,
      'dirty:',
      state.dirty,
    )
  }
  offState = studio.state.subscribe(renderState)
  renderState()
  studio.document.rename('订单模板') // 修改文档触发 dirty 与快照更新
})
action('卸载', () => {
  if (!mounted) {
    return
  }
  offState?.()
  studio.unmount() // 只卸载视图，实例与文档保留
  mounted = false
  console.log('设计器已卸载')
})
action('销毁实例', () => {
  studio.dispose() // 联动 unmount，实例不可再用
  mounted = false
  console.log('实例已销毁')
})

document.body.append(bar, box)
console.log('点击「挂载设计器」在容器内挂载可视化设计器')
`,
    },
    id: 'mount',
    label: '命令式挂载',
  },
  {
    files: {
      'main.js': `import {
  createDesigner,
  defineElement,
  DesignerException,
} from '@printstack/print-studio'

// 自定义元素定义与内置元素同构（框架无关）：属性、检视器、分页、HTML/PDF 渲染
function readCount(value, fallback, maximum) {
  const count = Number(value)
  if (!Number.isFinite(count)) {
    return fallback
  }
  return Math.min(maximum, Math.max(1, Math.floor(count)))
}
function bandColor(props) {
  return props.tone === 'green' ? '#167349' : '#164b85'
}

const paginatedBands = defineElement({
  type: 'business-bands',
  label: '分页色带',
  icon: 'rect',
  order: 110,
  defaultSize: { width: 60, height: 80 },
  createProps() {
    return { rows: 12, rowHeight: 10, tone: 'blue' }
  },
  inspectorSections: [
    {
      title: '色带内容',
      fields: [
        { key: 'rows', label: '色带数量', type: 'number', min: 1, max: 100, step: 1 },
        {
          key: 'rowHeight',
          label: '每条高度',
          type: 'number',
          min: 1,
          max: 30,
          unit: 'mm',
        },
        {
          key: 'tone',
          label: '配色',
          type: 'select',
          options: [
            { label: '蓝色', value: 'blue' },
            { label: '绿色', value: 'green' },
          ],
        },
      ],
    },
  ],
  // 分页钩子：超出页高的色带自动拆分到后续页
  paginate(ctx) {
    let remaining = readCount(ctx.props.rows, 12, 100)
    const rowHeight = readCount(ctx.props.rowHeight, 10, 30)
    const chunks = []
    while (remaining > 0) {
      const page = ctx.getPage?.(chunks.length) ?? ctx.page
      const top = page.margins?.top ?? 0
      const bottom = page.height - (page.margins?.bottom ?? 0)
      const y = chunks.length === 0 ? Math.max(top, ctx.node.y) : top
      const capacity = Math.floor((bottom - y) / rowHeight)
      if (capacity < 1) {
        throw new DesignerException('页面剩余高度不足以容纳一条色带')
      }
      const rows = Math.min(capacity, remaining)
      chunks.push({
        height: rows * rowHeight,
        y,
        props: { ...ctx.props, rows, rowHeight },
      })
      remaining -= rows
    }
    return chunks
  },
  toHtml(ctx) {
    const rows = readCount(ctx.props.rows, 12, 100)
    const height = readCount(ctx.props.rowHeight, 10, 30)
    const bands = Array.from({ length: rows }, () => {
      return (
        '<div style="height:' +
        height +
        'mm;box-sizing:border-box;border-bottom:1mm solid white;background:' +
        bandColor(ctx.props) +
        '"></div>'
      )
    })
    return '<div>' + bands.join('') + '</div>'
  },
  toPdf(ctx) {
    const rows = readCount(ctx.props.rows, 12, 100)
    const height = readCount(ctx.props.rowHeight, 10, 30)
    for (let i = 0; i < rows; i += 1) {
      ctx.draw.rect(ctx.node.x, ctx.node.y + i * height, ctx.node.width, height - 1, {
        fill: bandColor(ctx.props),
      })
    }
  },
})

// createDesigner 的 elements 选项与 useDesigner 一致：注册自定义元素
const studio = createDesigner({ storage: false, elements: [paginatedBands] })
try {
  studio.document.create() // 从空白文档开始搭建
  const page = studio.page.active
  page.update({
    width: 100,
    height: 150,
    margins: { top: 8, right: 8, bottom: 8, left: 8 },
  })
  page.elements.add({
    type: 'business-bands',
    x: 8,
    y: 8,
    width: 84,
    props: { rows: 30, rowHeight: 6, tone: 'green' },
  })

  const { html, warnings } = await studio.toHTML({})
  document.body.innerHTML = html
  console.log('色带 HTML 输出完成；告警', warnings.length, '条')

  const button = document.createElement('button')
  button.textContent = '导出色带 PDF'
  button.style.cssText =
    'position:fixed;top:12px;right:12px;padding:8px 16px;cursor:pointer'
  button.onclick = async () => {
    button.disabled = true
    try {
      const { blob } = await studio.toPDF({})
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = 'bands.pdf'
      link.click()
      URL.revokeObjectURL(url)
      console.log('色带 PDF 已导出，体积:', blob.size, '字节')
    } finally {
      button.disabled = false
    }
  }
  document.body.append(button)
  console.log('自定义元素已注册；可用 studio.mount({ el }) 挂载设计器编辑它')
} catch (error) {
  studio.dispose()
  throw error
}
window.addEventListener('pagehide', () => studio.dispose(), { once: true })
`,
    },
    id: 'extension',
    label: '分页色带与业务面板',
  },
  {
    files: {
      'main.js': `import { createDesigner, defineElement } from '@printstack/print-studio'

// 自定义元素：品牌色块（HTML 与 PDF 双渲染）
const brandBlock = defineElement({
  type: 'business-brand-block',
  label: '品牌色块',
  icon: 'rect',
  order: 100,
  defaultSize: { width: 40, height: 10 },
  createProps() {
    return {}
  },
  inspectorSections: [],
  toHtml() {
    return '<div style="width:100%;height:100%;background:#164b85"></div>'
  },
  toPdf(ctx) {
    ctx.draw.rect(ctx.node.x, ctx.node.y, ctx.node.width, ctx.node.height, {
      fill: '#164b85',
    })
  },
})

// 设计器插件：注入作用域命令（菜单分组 + 快捷键）
const alignLeftPlugin = {
  name: 'business:align-left',
  setup(ctx) {
    return ctx.commands.registerScoped([
      {
        id: 'business.alignLeft',
        title: '业务向左对齐',
        group: 'edit',
        order: 30,
        shortcut: 'Ctrl+Shift+L',
        enabled() {
          return ctx.getSelection().nodes.length > 0
        },
        run(context) {
          if (context.getSelection().nodes.length === 0) {
            return
          }
          context.store().element.align('left')
        },
      },
    ])
  },
}

const studio = createDesigner({ storage: false, elements: [brandBlock] })
try {
  studio.document.create() // 从空白文档开始搭建
  const page = studio.page.active
  page.update({ width: 210, height: 297 })
  page.elements.add({
    type: 'text',
    x: 20,
    y: 24,
    width: 120,
    height: 12,
    props: { content: { format: 'plain', value: '选中元素后按 Ctrl+Shift+L 业务向左对齐' } },
  })
  page.elements.add({ type: brandBlock.type, x: 20, y: 60 })

  // 挂载设计器并注入插件；容器需要有明确高度
  const box = document.createElement('div')
  box.style.cssText = 'position:fixed;inset:12px;border:1px solid #ddd;border-radius:6px'
  document.body.append(box)
  await studio.mount({ el: box, plugins: [alignLeftPlugin] })
  console.log('设计器已挂载；左侧工具栏出现「品牌色块」，编辑菜单出现「业务向左对齐」')

  const button = document.createElement('button')
  button.textContent = '输出 HTML'
  button.style.cssText =
    'position:fixed;top:12px;right:12px;padding:8px 16px;cursor:pointer;z-index:2147483647'
  button.onclick = async () => {
    button.disabled = true
    try {
      const { html, warnings } = await studio.toHTML({})
      console.log(
        'HTML 已生成；告警',
        warnings.length,
        '条；品牌色块数:',
        (html.match(/#164b85/g) || []).length,
      )
    } catch (error) {
      await studio.errors.capture(error, { source: 'docs.customization' })
    } finally {
      button.disabled = false
    }
  }
  document.body.append(button)
} catch (error) {
  studio.dispose()
  throw error
}
window.addEventListener('pagehide', () => studio.dispose(), { once: true })
`,
    },
    id: 'customization',
    label: '插件与自定义元素',
  },
  {
    files: {
      'main.js': `import { createDesigner } from '@printstack/print-studio'

const studio = createDesigner({ storage: false })

// 状态面板：读取 studio 查询属性并重绘（Vue 版用 computed，这里用 DOM 渲染）
const panel = document.createElement('div')
panel.style.cssText =
  'position:fixed;top:60px;right:12px;width:220px;padding:12px;' +
  'border:1px solid #ddd;border-radius:6px;background:#f8f8f8;' +
  'font-family:sans-serif;font-size:12px;line-height:1.8;z-index:2147483647'
const canvas = document.createElement('div')
canvas.style.cssText =
  'position:fixed;inset:12px 250px 12px 12px;border:1px solid #ddd;border-radius:6px'
document.body.append(canvas, panel)

function renderState() {
  const pageCount = studio.page.list.length
  const activePageName = studio.page.active?.data?.name || '未命名'
  const rows = [
    ['页面数', pageCount],
    ['当前页', activePageName],
    ['未保存', studio.document.dirty ? '是' : '否'],
    ['可撤销', studio.history.canUndo ? '是' : '否'],
    ['可重做', studio.history.canRedo ? '是' : '否'],
    ['选中元素', studio.selection.ids.length + ' 个'],
  ]
  panel.textContent = '工作区状态'
  const list = document.createElement('div')
  list.style.marginTop = '8px'
  for (const [key, value] of rows) {
    const row = document.createElement('div')
    row.style.cssText = 'display:flex;justify-content:space-between;gap:8px'
    const keyEl = document.createElement('span')
    keyEl.style.color = '#666'
    const valueEl = document.createElement('b')
    keyEl.textContent = key
    valueEl.textContent = String(value)
    row.append(keyEl, valueEl)
    list.append(row)
  }
  panel.append(list)
}

// 订阅状态与事件：任一变化后刷新面板
const offState = studio.state.subscribe(renderState)
const offEvents = studio.events.on('*', renderState)
renderState()

// 操作按钮：修改文档并观察面板实时更新
const bar = document.createElement('div')
bar.style.cssText =
  'position:fixed;top:12px;left:12px;display:flex;gap:8px;z-index:2147483647'

function action(text, onClick) {
  const button = document.createElement('button')
  button.textContent = text
  button.style.cssText = 'padding:8px 14px;cursor:pointer'
  button.onclick = () => void onClick()
  bar.append(button)
}

action('添加文本', () => {
  const page = studio.page.active
  if (page) {
    page.elements.add({ type: 'text', x: 30, y: 30, width: 100, height: 12 })
  }
})
action('撤销', () => studio.history.undo())
action('停止监听', () => {
  offState()
  offEvents()
  console.log('已停止监听，面板不再刷新')
})

document.body.append(bar)
console.log('添加文本 / 撤销后观察右侧状态面板的实时变化')
`,
    },
    id: 'state',
    label: '设计器状态',
  },
  {
    files: {
      'main.js': `import {
  createErrorRuntime,
  createDesigner,
  DesignerException,
} from '@printstack/print-studio'

// —— 统一错误提示与记录 ——
// 错误运行时集中记录；addRule 把领域异常转换为用户提示
const errors = createErrorRuntime({
  report(event) {
    const message =
      event.error instanceof Error ? event.error.message : String(event.error)
    console.log('错误记录:', event.context.source, '←', message)
  },
})
const removeRule = errors.addRule(
  {
    match() {
      return true
    },
    handle(event) {
      console.log(
        '页面提示:',
        event.error instanceof DesignerException
          ? event.error.userMessage
          : '操作失败，请重试或联系管理员',
      )
      return { handled: true }
    },
  },
  { prepend: true },
)
const studio = createDesigner({ errors, storage: false })
try {
  try {
    studio.document.loadJson('{invalid json')
  } catch (error) {
    await errors.capture(error, { source: 'business.import' })
  }
  console.log('领域异常已转换为用户提示并记录；导入未完成，允许用户重新选择文件')
} finally {
  removeRule() // 规则可在任意时机移除
  studio.dispose()
}

// —— 输出告警不等于异常 ——
// 表达式缺数据时 toHTML 仍成功返回，警告挂在结果上
const preview = createDesigner({ storage: false })
try {
  const page = preview.page.active
  const notice = page.elements.add({
    type: 'text',
    x: 20,
    y: 20,
    width: 120,
    height: 12,
    props: { content: { format: 'plain', value: '您好，{{ customer.name }}' } },
  })
  const result = await preview.toHTML({})
  document.body.innerHTML = result.html
  console.log('输出仍返回结果；告警', result.warnings.length, '条')
  for (const warning of result.warnings) {
    console.log('⚠', warning)
  }
  console.log('仅以 Promise 成功判断输出完整会漏掉以上提示')
} finally {
  preview.dispose()
}
`,
    },
    id: 'errors',
    label: '错误与告警',
  },
]

export function findEditorExample(id: string): EditorExample | undefined {
  return editorExamples.find((item) => item.id === id)
}
