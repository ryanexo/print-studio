# 2. 创建打印模板

打印模板 = 一份 `PrintDocument`。推荐经工作区 facade 逐层构建：文档 → 页面 → 元素。

## 三层结构

```text
PrintDocument（文档）
 ├── pages: PageNode[]（页面）
 │     └── elements: ElementNode[]（元素，索引 0 最底层）
 ├── dataSources: DataSource[]（数据源声明）
 ├── templates: PageTemplate[]（页面模板 / 主页）
 └── repeatGroups / followBlocks（循环与跟随布局）
```

## 用 facade 创建

```ts
import { createPrintStudio } from 'print-studio'

const studio = createPrintStudio({ storage: false })
try {
  // 1. 文档
  studio.document.rename('客户通知单')

  // 2. 页面（无 initialDocument 时新实例默认打开内置欢迎模板）
  const page = studio.page.active ?? studio.page.create()
  page.update({ name: '通知单', width: 210, height: 297 })

  // 3. 元素
  page.elements.add({
    type: 'text',
    x: 20,
    y: 30,
    width: 170,
    height: 20,
    props: { text: '尊敬的客户，您的订单已发货。', fontSize: 14 },
  })

  console.log(studio.document.data) // 完整文档快照
} finally {
  studio.dispose()
}
```

## 关键语义

- **句柄**：`studio.page.create()` 返回页面句柄 `{ id, data, update, remove, elements }`；元素同理。
- **props 按类型补全**：`elements.add` 只写关心的字段，其余由元素定义的 `createProps()` 补全。
- **id 自动生成**：`el-<uuidv7>` / `page-<uuidv7>`；一般不需要手动指定。
- **快照只读**：`studio.document.data` 拿到的对象直接修改不生效，一律走句柄。

## 纯函数路线（不建工作区）

`print-studio/core` 提供框架无关的构造函数，适合批量生成或在 Worker 中组装文档：

```ts
import { createElement, createPage } from 'print-studio/core'

const node = createElement('barcode', { x: 5, y: 5, props: { value: '6901234' } })
const page = createPage(100, 150) // 默认 210×297
page.elements.push(node)
```

注意：`core` 入口的注册表不自带内置元素定义，需主入口模块加载后才包含内置类型；业务代码推荐 facade 路线。

## 声明数据源（可选但推荐）

```ts
studio.dataSource.upsert({
  key: 'customer',
  label: '客户信息',
  sampleData: { name: '张女士' },
  schema: [{ name: 'name', type: 'string', label: '姓名' }],
})
```

数据源让设计器字段面板可点选绑定，也为「省略 input」时提供示例数据（见[第 6 课](./data-binding)）。

下一课：[设置页面尺寸与方向](./page-size)。
