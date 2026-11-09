<script setup>
import ExampleFrame from '../.vitepress/components/example-frame.vue'
</script>

# 属性、分页与面板扩展

先完成[插件与自定义元素](./customization)。本课创建“分页色带”：在属性面板修改数量和配色，按纸张可用高度分页，输出 HTML 与 PDF，再安装业务选区面板和布局规则。全部示例从公共入口导入，并参与文档类型检查。

<ExampleFrame example="extension" title="分页色带与业务面板" />

## 第一步：纯元素定义

创建 `src/paginated-bands.ts`：

<<< ../examples/paginated-bands.ts

### 属性面板 schema

`inspectorSections` 按分区声明字段，普通 `key` 读取和修改 `node.props`，不会修改同名节点几何字段。`type` 使用已注册控件，本例只用 `number/select`。`min/max/step/unit` 表达输入限制；外部导入的数据仍需元素自己归一化。

| 能力 | 契约与适用场景 |
| --- | --- |
| `showIf(props)` | 按当前属性控制显隐 |
| `advanced` / `tab` | 高级字段与元素设置中的标签分组 |
| `value.get/set` | 将一个字段映射为节点补丁；setter 返回 `Partial<ElementNode>`，不直接修改节点 |
| `bindable` / `binding` | 表达式或结构化路径绑定；普通文本用表达式，集合需显式绑定策略 |
| `feedback(node, previousNode)` | 返回字段 error/help/info，适合就地校验反馈 |

增加新控件类型还需要设计器控件适配注册。当前包未公开该注册函数；公共入口教程使用现有字段类型，不承诺仅扩充 TypeScript 类型即可渲染新控件。

### 自定义分页

`paginate` 在文档展开阶段接收求值后的 `props`、`node` 和页面布局；`getPage(index)` 可取得不同延续页布局。本例从当前 y 算首块容量，延续页从顶部边距开始，每块返回完整 `props`、高度和 y。`props` 是替换值，需保留 `...ctx.props`。

返回 `null` 表示保持原元素；本例必须保证每轮消耗至少一条，放不下时抛领域异常，避免死循环。不要修改原节点或新增 store 状态。静态分页可能在延续页复制其他静态元素；与循环区块共存、双面页面和跟随区块时，需分别验证最终排版。

### HTML 与 PDF

`toHtml` 返回内部 XHTML 片段，位置、旋转和不透明度由解析器处理。本例颜色由枚举映射、尺寸转为有限数值；输出用户文本时另做 HTML 转义。

`toPdf` 使用 `ctx.draw` 绘制，坐标与尺寸为 mm；`ctx.pdf` 为 jsPDF。这里绘制等高矩形，HTML 与 PDF 都保留 1mm 白色间隔。无旋转时调用 PDF 钩子，旋转元素由解析器通过 HTML 光栅化。中文、业务字体、图片和旋转应另做视觉验收；不要在元素中重复处理外壳变换。

### 自定义元素的字体资源

自定义元素包含文本时，通过 `ElementDefinition.getResources({ node, props })` 声明字体请求。运行时在绑定求值后、测量和分页前调用该钩子；不要等到 `toHtml/toPdf` 才加载字体。钩子应保持同步、无副作用，返回根入口导出的 `RenderResources`，其中 `fonts` 为 `FontRequest[]`：

```ts
getResources({ props }) {
  return {
    fonts: [{
      family: String(props.fontFamily || 'Microsoft YaHei'),
      text: String(props.text ?? ''),
      weight: String(props.fontWeight || '400'),
      style: String(props.fontStyle || 'normal'),
    }],
  }
},
```

将该方法加入元素定义；`family/text` 必填，`weight/style` 可选。声明实际渲染文本和相应样式，字体文件通过实例的 `rendering.fonts` 或宿主 `@font-face` 提供。内置文本、表格已实现该契约。自定义 `toPdf` 需要异步读取资源时，使用 `ctx.signal` 响应取消并让失败向上抛出，沿用统一错误出口。

## 第二步：面板与布局规则

创建 `src/business-panel.ts`：

<<< ../examples/business-panel.ts

插件用 `ctx.store().panel.register` 注册 Vue 面板，用 `ctx.store().layout.register` 注册纯计算规则；两者都返回卸载函数。面板从上下文读取选区，不复制全局状态。生产项目的界面文案应接入宿主国际化。

布局规则接收文档和移动元素 ID，返回 `{ id, patch }[]`，不得在规则里递归调用元素 action。本例将未锁定的定界框元素限制在页面顶部边距下方，点驱动元素交给自身几何能力处理。规则在相关元素 action 中参与计算，不会在插件注册时自动对所有节点执行，也不会替代输出时的分页与绑定展开。不要同时安装互相争夺同一坐标的规则。

卸载规则不会回滚已经产生的文档修改。面板定义卸载后，布局中可保留该面板的占位配置，以支持重新安装；不能假设卸载等于重置整个面板布局。

## 第三步：接入页面并验证

将下面内容作为 `src/App.vue`。两个 TS 文件与它同目录：

<<< ../examples/advanced-designer.vue

画布预览只显示配色与几何范围，分页以实际输出为准。设计侧添加 `previewComponent`，纯输出侧只传入 `paginatedBands`，保持定义可脱离 Vue 组件使用。

示例先 `studio.template.detach(page)` 解除默认空白模板，再设置自定义纸张尺寸与边距；关联页面模板时，有效纸张布局由模板决定。纯元素创建不传 `props`，保留 `createProps` 默认值，后续通过属性面板或 `updateProps` 调整。

1. 初始 12 条，每条 10mm；100×120mm 页面、上下边距各 10mm，首条 y=20，首块 9 条、延续页 3 条。
2. 将数量改为 1，导出应为 1 页；改为 25，应为 3 页。
3. 修改配色，检查画布和 PDF 一致；业务选区面板应显示选中数量。
4. 将元素拖到顶部边距上方，应回到边距处；撤销验证文档历史。
5. 在外部上下文中显式卸载插件，确认面板定义与规则清理；资源所有权见[插件与自定义元素](./customization#上下文和资源所有权)。
