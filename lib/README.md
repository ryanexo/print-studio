### **Print Studio** —— Web 打印，从此简单。

---

轻量级 Web 打印解决方案：可视化设计模板、绑定业务数据，即可预览、打印并导出 HTML / PDF。支持独立使用或嵌入业务系统，无需额外部署服务端。适用于在 ERP、CMS、OA 等第三方业务系统中嵌入打印能力。

> **完整文档（API 参考、教程、示例、演练场）请访问 [https://print-studio-docs.github.io](https://print-studio-docs.github.io)**。

---

## 安装

```bash
npm install @printstack/print-studio
```

```bash
pnpm add @printstack/print-studio
```

```bash
yarn add @printstack/print-studio
```

### 环境要求与兼容范围

- **浏览器**：Chrome / Edge / Firefox / Safari 现代版本；系统打印行为由浏览器决定，建议按目标浏览器实际验收。
- **模块格式**：纯 ESM 包，不提供 CommonJS 接入。Vue、Pinia 等运行时依赖随包自动安装，非 Vue 项目无需编写 Vue 组件；样式已随隔离 iframe 内联加载，无需手动导入。
- **Node.js / SSR**：模板渲染依赖浏览器 DOM / Canvas，不在服务端直接运行；服务端输出需以无头浏览器等宿主承载。
- **PDF / 图片 / 字体**：浏览器资源加载与跨域策略参与输出结果，需用实际资源验证。
- **移动端**：可打开文档；设计器需要足够的容器宽高。

## 选择接入方式

按业务场景二选一，两种方式可同时使用：

| 接入方式 | 适用场景 | 需要的能力 |
| --- | --- | --- |
| **嵌入设计器** | 让用户在系统内可视化设计、维护模板 | `PrintDesigner` 组件（Vue）或 `studio.mount()`（任意技术栈） |
| **仅输出，不嵌设计器** | 只在业务页面用已有模板渲染数据、预览打印 | 仅 `createPrintStudio()`，不调用 `mount()`；或更轻量的 `createPrintRenderer()` |

不嵌入设计器时，设计器视图与相关插件代码不会加载（视图运行时按需加载）。

### 方式一：嵌入设计器（Vue 应用）

```vue
<script setup lang="ts">
import { PrintDesigner, usePrintStudio } from '@printstack/print-studio/vue'

const studio = usePrintStudio({
  storage: false, // 关闭自动草稿，见下文「配置偏好与草稿」
  onSave: async (document) => {
    await fetch('/api/templates', {
      method: 'POST',
      body: JSON.stringify(document),
    })
  },
})
</script>

<template>
  <!-- 容器需要有明确高度 -->
  <div style="height: 80vh">
    <PrintDesigner :studio="studio" />
  </div>
</template>
```

要点：

- `usePrintStudio()` 在 setup 作用域中创建实例，页面卸载时自动 `dispose()`；组件与界面操作同一份文档。
- 通过 `studio.mount()` 也可把设计器挂载到任意容器（支持元素或 CSS 选择器），一个工作区同时只挂载一个设计器，可用 `unmount()` 移除后重新挂载。非 Vue 技术栈用这种方式。

### 方式二：不嵌设计器，只做输出

```ts
import { createPrintStudio } from '@printstack/print-studio'

const studio = createPrintStudio()

// 加载系统已有模板数据（不挂载设计器）
studio.document.loadJson(templateJson)

// 业务数据渲染 + 输出
await studio.print({ orderNo: 'A001' })
const { blob } = await studio.toPDF({ orderNo: 'A001' })
```

不需要界面时直接用 `createPrintStudio()`，即可完成加载模板、注入数据、预览、打印、导出。不需要任何编辑 UI 时，可用更轻量的纯输出运行时 `createPrintRenderer()`，详见 [createPrintRenderer() 参考](https://print-studio-docs.github.io/reference/renderer)。

## 模板保存到自己的系统

模板在设计器中就是一份 JSON 文档（`PrintDocument`），接入点是 `onSave` 回调：

```ts
const studio = usePrintStudio({
  onSave: async (document) => {
    // document 为完整模板 JSON，存到你的数据库 / 接口
    await saveToMySystem(templateId, JSON.stringify(document))
  },
})
```

- 触发途径：界面「保存」按钮、文件菜单的保存命令，或代码调用 `studio.document.save()`。`save()` 返回只表示回调执行完成。
- 若未提供 `onSave`，界面保存能力不可用（`studio.document.dirty` 仍正常）。
- 程序化获取当前文档：`studio.document.data`；导出 JSON 字符串：`studio.export.json()`。
- 文档有未保存修改时 `studio.document.dirty` 为 `true`，可用于自己的保存提示；挂载方式可另传 `onDirtyChange` 监听脏状态。

## 加载系统已有模板

文本元素使用 `props.content: { format: 'plain', value: '内容' }`，旧模板的 `props.text` 需迁移至 `content.value`。`format: 'rich'` 将字符串作为 HTML 富文本解析，`props.paginate: true` 开启按行自动分页；表格通过 `props.richText: true` 解析单元格 HTML。

富文本元素使用浏览器盒模型保留白名单样式，自动高度与分页按实际行盒测量，PDF 使用带透明通道的 PNG 输出。表格富文本仍使用结构化共享行布局。

两种途径：

**代码加载**（嵌入与非嵌入方式都适用）：

```ts
// 字符串 JSON
studio.document.loadJson(json)
// 对象
studio.document.load(document)
```

创建实例时直接带入初始模板：

```ts
const studio = usePrintStudio({ initialDocument: myTemplate })
```

**接入模板库**（让用户在设计器「文件 > 模板库」中浏览、选用、上传、维护系统模板）：

```ts
import { definePlugin } from '@printstack/print-studio'
import { createRemoteTemplateProvider } from '@printstack/print-studio/designer'

const myTemplateLibrary = definePlugin({
  manifest: {
    apiVersion: '1.0',
    id: 'my-company:templates',
    version: '1.0.0',
    permissions: ['templates'],
  },
  setup(ctx) {
    return ctx.templateLibrary.register(
      createRemoteTemplateProvider({
        id: 'my-company:remote',
        manifestUrl: '/api/templates/manifest',
        title: () => '系统模板',
        headers: { Authorization: `Bearer ${token}` },
      }),
    )
  },
})

const studio = usePrintStudio()
studio.use(myTemplateLibrary)
```

- Provider 支持 `create` / `update` / `remove` 时，用户可在模板库中把当前文档存入你的系统、更新或删除已有模板。
- 不需要模板库时也可用 `studio.template.import()` 程序化导入模板对象。

## 配置偏好与草稿

两类自动持久化默认都写入 `localStorage`，均有开关和自定义存储接口：

| 配置项 | 默认行为 | 关闭 | 自定义存储 |
| --- | --- | --- | --- |
| **草稿（未保存的模板数据）** | 修改自动写入 `localStorage`（键 `print-studio:document`），下次打开自动恢复 | `storage: false` | `storage: { get(): string \| null, set(json) }`，实现 `DocumentStorage` 接口 |
| **偏好设置（主题等界面偏好）** | 变更时写入 `localStorage` | `persistPreferences: false` | `preferenceStorage: { get(key), set(key, value) }`，实现 `PreferenceStorage` 接口 |

典型配置：宿主系统统一管理模板，关闭本地草稿，只信任 `onSave`：

```ts
usePrintStudio({ storage: false, onSave })
```

需要把草稿/偏好存到服务端或 IndexedDB 时，实现对应接口传入即可。

## 在业务场景中预览与打印

拿到模板和业务数据后，输出入口都接受 `input`（数据源值，键需与模板中的数据绑定一致）：

```ts
// 预览：打开成品视图，返回句柄，用完 dispose()
const handle = await studio.preview({ orderNo: 'A001' })
handle.dispose()

// 打印：提交浏览器打印任务；resolve 表示任务已提交，不代表用户确认或设备出纸
await studio.print({ orderNo: 'A001' })

// 导出
const { blob } = await studio.toPDF({ orderNo: 'A001' })
const { html } = await studio.toHTML({ orderNo: 'A001' })
```

批量打印、PDF 批量导出等进阶输出见教程 [批量打印与批量导出](https://print-studio-docs.github.io/tutorial/batch)。

---

## 更多功能与完整文档

> 更多高级功能、详细配置说明及完整 API 文档，请访问 [Print Studio 官方文档](https://print-studio-docs.github.io)。

- [循序渐进教程](https://print-studio-docs.github.io/tutorial/)：模板设计、页面尺寸、元素绘制、数据绑定、保存加载、批量打印
- [API 参考](https://print-studio-docs.github.io/reference/studio)：`createPrintStudio()` 与工作区 API
- [数据绑定参考](https://print-studio-docs.github.io/reference/data-binding)：数据源声明、表达式与格式化器
- [预览 / 打印 / 导出 API](https://print-studio-docs.github.io/reference/output)：输出选项、取消与超时、批量输出
- [Vue 集成](https://print-studio-docs.github.io/reference/vue-designer)：组件 props、事件与上下文
- [插件与扩展](https://print-studio-docs.github.io/reference/plugins)：自定义元素、解析器、命令、面板
- [业务案例](https://print-studio-docs.github.io/examples/product-label)：商品标签、快递面单、出入库单、批量导出等完整示例
- [常见问题](https://print-studio-docs.github.io/guide/troubleshooting)：安装、渲染与打印排查
- [在线演练场](https://print-studio-docs.github.io/playground/index.html)：浏览器内直接运行全部示例
