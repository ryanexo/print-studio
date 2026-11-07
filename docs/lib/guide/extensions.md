# 插件与注册表扩展

## 设计器插件

通过 `PrintDesigner` 的 `plugins` 属性或 `ctx.plugins.use(plugin)` 安装。插件 `setup(ctx)` 返回清理函数，卸载时释放事件与命令。

```ts
import type { DesignerPlugin } from 'print-studio/vue'

export const alignPlugin: DesignerPlugin = {
  name: 'business:align',
  setup(ctx) {
    const off = ctx.events.on('selection:changed', ({ nodes }) => {
      console.log('选中元素数量', nodes.length)
    })
    const removeCommands = ctx.commands.registerScoped([
      {
        id: 'business.alignLeft',
        title: '向左对齐',
        group: 'edit',
        order: 30,
        shortcut: 'Ctrl+Shift+L',
        enabled: () => ctx.getSelection().nodes.length > 0,
        run(context) {
          if (context.getSelection().nodes.length === 0) {
            return
          }
          context.store().element.align('left')
        },
      },
    ])

    return () => {
      removeCommands()
      off()
    }
  },
}
```

同名插件重复安装会跳过；`ctx.plugins.dispose(name)` 卸载指定插件。`registerScoped` 可覆盖同 ID 命令，清理时恢复之前定义，并保留后来扩展的覆盖项。

命令 `group` 为 `file` / `edit` / `view` / `page` / `data` / `export`，未设置分组时不进入顶部菜单。`enabled` 控制界面禁用态，`run` 内仍需检查业务前置条件。

`await ctx.commands.execute(id, ...args)` 返回 `boolean`：找到并执行成功为 `true`；未知命令或运行失败为 `false`。运行异常通过 `command:error` 汇入统一错误处理，不继续向调用方抛出。

## 事件与状态

使用 `ctx.events.on('selection:changed', listener)` 等语义事件，返回值为解绑函数。`'*'` 支持观察全部事件；状态 action 的泛化事件名为 `action:<子域>.<动作>`，例如 `action:history.undo`。查询不会派发 action 事件。

读取使用 `ctx.store()` 和 `ctx.getSelection()`；修改通过命名空间 action。不要直接写入文档或另建事件通道。连续编辑使用现有 action 支持的 `{ transient: true }`，结束时调用 `ctx.store().history.commit()`。

## 自定义元素

定义从 `print-studio/core` 导入，通过实例 `elements` 选项注册。下例定义固定红色标记，不包含输入文本：

```ts
import { defineElement } from 'print-studio/core'

export const markElement = defineElement({
  type: 'business-mark',
  label: '业务标记',
  icon: 'rect',
  order: 100,
  defaultSize: { width: 20, height: 10 },
  createProps() {
    return {}
  },
  inspectorSections: [],
  toHtml() {
    return '<div style="width:100%;height:100%;background:#ff0000"></div>'
  },
  toPdf({ pdf, node }) {
    pdf.setFillColor('#ff0000')
    pdf.rect(node.x, node.y, node.width, node.height, 'F')
  },
})
```

```ts
import { createPrintStudio } from 'print-studio'
import { createElement } from 'print-studio/core'

const studio = createPrintStudio({ elements: [markElement] })
const node = createElement('business-mark', {}, studio.elements)
```

设计器中还应配置 `previewComponent`（可使用 Vue 的 `markRaw` 包装组件），并通过 `PrintDesigner.elements` 传入。单独创建的打印实例也需要注册纯输出定义，设计器的注册不会同步到打印实例。

`toHtml` 返回内部 XHTML 片段，外壳定位、旋转、层级及不透明度由解析器负责。输出动态文本时必须转义。`toPdf` 处理无旋转绘制，单位为 mm；旋转由 PDF 解析器统一处理。

可选能力包括 `normalizeProps`、`measureSize`、`getMinSize`、`resolveBindings`、`paginate`、`pointBased`、`inlineEditable`、`fileDrop` 与 `worker`；详情见生成参考中的 `ElementDefinition`。

## 注册表操作

`studio.elements` / `ctx.elements` 提供 `register`、`unregister`、`get`、`list`、`subscribe`、`toolItems`。`ElementRegistry` 与全局 `elementRegistry` 从 `core` 导出。独立新建的注册表默认为空。

`studio.parsers` / `ctx.parsers` 提供 `register`、`unregister`、`get`、`list`。两个注册表在运行中 `register` 重复标识都会抛错，替换前应先 `unregister`；工厂的 `elements` / `parsers` 选项已处理覆盖逻辑。

## 自定义解析器

```ts
import type { DocumentParser } from 'print-studio'
import { createPrintStudio } from 'print-studio'

const jsonParser: DocumentParser<string> = {
  id: 'json',
  label: '文档 JSON',
  async parse(document) {
    return JSON.stringify(document)
  },
}

const studio = createPrintStudio({ parsers: [jsonParser] })
const parser = studio.parsers.get<string>('json')
if (!parser) {
  throw new Error('JSON 解析器未注册')
}
const json = await parser.parse(template)
console.log(json)
studio.dispose()
```

该示例直接序列化原始文档。直接调用解析器不会自动展开数据或分页，也不经过实例输出方法的统一错误处理。公开包入口不提供内部 `prepareDocument` 或 `expandDocument` 函数。

替换 `html` / `pdf` ID 后，`toHTML` / `toPDF` 仍负责前置展开，再调用替换后的解析器。HTML 解析器须返回字符串，PDF 解析器须返回 `Blob`，自定义实现使用主线程。新增其他 ID 后按注册表调用，并通过插件增加相应导出命令。
