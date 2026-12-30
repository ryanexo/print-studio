# 数据源

数据源为模板声明**业务数据的结构和字段**。设计人员配置绑定时从数据源中**选择真实存在的字段**，而不是依靠记忆手动输入字段路径——这是 Print Studio 与普通打印组件的核心差异之一：绑定不再是一段碰运气的字符串，而是有结构约束、可预览、可校验的契约。

## 解决什么问题

只靠字符串绑定时会遇到的问题，数据源逐一解决：

| 没有数据源 | 使用数据源后 |
| --- | --- |
| 字段路径靠记忆手输，`recipent.name` 这类拼写错误不会报错，输出为空 | 字段从树中点选，不存在输错路径 |
| 无法约束模板需要什么数据，后端字段一改模板就悄悄失效 | 「绑定预览」列出全部可用绑定路径，数据结构即契约 |
| 设计师看不到效果，每次都要联调后端 | 「示例数据」让画布直接预览真实感数据 |
| 数据结构和模板各改各的 | 数据源结构随模板 JSON 一起保存，模板与数据的对应关系可版本化 |

## 数据源的定义

一个数据源 = **键名 + 类型 + 结构（可选）+ 示例数据（可选）**：

| 属性 | 说明 |
| --- | --- |
| 键名 `key` | 打印数据（`input`）的**顶层键**，也是绑定路径的起点，如 `order`、`rows` |
| 名称 `label` | 界面中的显示标签，如「业务明细」，只影响界面 |
| 根类型 `type` | `string` / `number` / `boolean` / `date` / `object` / `array` |
| 结构 `schema` | 子字段列表，支持嵌套（`children`）；可从示例 JSON 自动推断 |
| 示例数据 `sampleData` | 设计时的预览数据；不传打印输入时也作为默认预览 |

同一份模板可以声明**多个数据源**（对象和数组并存），并额外内置一组 `$document` 文档变量（`pageNumber`、`pageCount`、`now`、`documentName`、`pageName`），用于页码、总页数和落款日期，无需自行声明。

## 界面操作：用快递面单练习

<a href="/designer/index.html?example=shipping-label" target="_blank" rel="noopener">打开可编辑的快递面单样张</a>，可以直接对照已有配置；练习从头设置时，准备一个含文本、条形码和表格的空白文档。

### 1. 从示例 JSON 创建数据源

1. 打开「数据 → 数据源管理」，点「新建」。在「基础信息」填写**键名**和**名称**。键名是打印数据的顶层键，名称只是界面中的显示标签。
2. 切到「示例数据」，粘贴下表中对应的值，点「从示例推断」。在「数据结构」确认根类型和子字段，再点「创建」。如果载入的是已有模板，直接选中同名数据源补上示例数据并点「保存」，不用重复创建。
3. 切到「绑定预览」，查看可用绑定路径和合并后的打印输入。

| 键名 / 名称 | 根类型 | 粘贴到「示例数据」的 JSON |
| --- | --- | --- |
| `shipment` / 运单 | 对象 | `{"tracking":"SF102600118","service":"次日达","route":"SHA-07"}` |
| `recipient` / 收件方 | 对象 | `{"name":"张女士","phone":"13800000000","address":"上海市浦东新区世纪大道 100 号"}` |
| `sender` / 寄件方 | 对象 | `{"name":"华东发货仓","city":"苏州"}` |
| `rows` / 包裹明细 | 数组 | 见下方两条明细 |

```json
[
  { "parcel": "01/02", "item": "热敏纸", "weight": 1.2 },
  { "parcel": "02/02", "item": "标签耗材", "weight": 0.6 }
]
```

「示例数据」只粘贴这个数据源的值。比如 `rows` 直接粘贴数组，不要包成 `{"rows": [...]}`；但在打印预览的「打印数据」里，需要提供完整输入：用 `shipment`、`recipient`、`sender` 和 `rows` 作顶层键。

![数据源管理：左侧列出对象和数组数据源，右侧为包裹明细的示例 JSON](/images/designer-guide/data-source-management.png)

### 2. 绑定面单上的文本和码图

选中文本元素，在「内容」里输入下面的表达式。也可以先输入「收件」，再用光标旁的「插入变量」按钮从「收件方」下选取字段：

```text
收件  {{ recipient.name }}  {{ recipient.phone }}
```

也可以在画布上双击文本，点击光标旁的「插入变量」。按钮跟随输入光标移动，画布缩放时按钮大小保持不变。编辑时文本临时显示在同页其他元素上方，退出编辑后恢复原有图层顺序。

运单号文本、条形码或二维码的值可使用 <span v-pre>`{{ shipment.tracking }}`</span>。表达式里的 `shipment` 是数据源键名，不是界面显示的「运单」。表达式还支持[格式化器](/guide/advanced/data-binding#内置格式化器与文档变量)，例如两位小数 <span v-pre>`{{ price | number:2 }}`</span>、人民币大写 <span v-pre>`{{ price | rmbUppercase }}`</span>、Excel 自定义格式、日期及大小写。

### 3. 绑定表格的行与列

1. 右键「业务明细」表格，选择「元素设置」，进入「基础与布局 → 基本信息」。
2. 在「数据来源」选择「动态数据」，选中 `rows` 并点「应用」。默认选中的是根数组时可直接应用；如果静态表体已有内容，在弹窗顶部确认切换。已绑定时，可在数据路径旁点「更换」。行绑定是数组路径 `rows`，**不带双花括号**。
3. 在「从数据源配置列」中选择「仅绑定，保留原列」。打开「结构与尺寸 → 行与列」，选中要配置的列，点击网格下方「绑定字段」输入框右侧的链接图标：包裹选 `parcel`、内件选 `item`、重量（kg）选 `weight`。列字段相对于**当前行**，因此用 `item`，不是 `rows.item`。完成后点「确认保存」。

![业务明细表选用动态数据，绑定 rows，右侧实时效果显示两条示例明细](/images/designer-guide/table-data-source.png)

### 4. 先检查字段，再检查打印成品

- 在选项栏开启「数据预览」，检查画布上的收件人是否为「张女士」、运单号是否为 `SF102600118`。画布里的动态表格仍显示设计结构，不用它判断实际行数。
- 打开「文件 → 打印预览」，确认表格里有「热敏纸」和「标签耗材」两条明细。要试另一组数据，可在预览中打开「打印数据」修改完整输入；这不会改写模板的示例数据。

![开启数据预览后，画布用示例数据显示运单号和收件人](/images/designer-guide/data-preview.png)

<CodeDemo id="data-binding" title="快递面单：数据源与表达式绑定" />

## 运行时传入实际数据

模板保存的是数据源**声明**；实际打印时由业务代码传入同结构的 `input`。键名对上，数据即生效：

```ts
import { createPrinter } from '@printstack/print-studio'
import template from './shipping-label.json' // 含 dataSources 声明

const printer = createPrinter()
try {
  // input 的顶层键与数据源键名一一对应
  const input = {
    shipment: { tracking: 'SF102600118', service: '次日达', route: 'SHA-07' },
    recipient: {
      name: '张女士',
      phone: '13800000000',
      address: '上海市浦东新区世纪大道 100 号',
    },
    sender: { name: '华东发货仓', city: '苏州' },
    rows: [
      { parcel: '01/02', item: '热敏纸', weight: 1.2 },
      { parcel: '02/02', item: '标签耗材', weight: 0.6 },
    ],
  }
  const { blob, warnings } = await printer.toPDF(template, input)
  if (warnings.length > 0) console.warn('渲染告警：', warnings)
  // 保存或下载 blob…
} finally {
  printer.dispose()
}
```

注意区分两类取值：

- **显式传 `{}` 表示空输入**，不会与数据源 `sampleData` 自动合并；需要按示例数据预览时**省略** `input`。
- 绑定取值失败不会中断输出，而是记入返回的 `warnings`。始终检查 `warnings`，字段为空时先比对键名和字段路径。

## 编程配置数据源

不经过界面时，模板 JSON 的 `dataSources` 字段或实例 API 都可以维护数据源：

```ts
const studio = createDesigner({ storage: false })
studio.dataSource.upsert({
  key: 'items',
  label: '商品明细',
  type: 'array',
  schema: [
    { name: 'name', label: '商品名', type: 'string' },
    { name: 'spec', label: '规格', type: 'string' },
    { name: 'price', label: '售价', type: 'number' },
  ],
  sampleData: [{ name: '精品咖啡 1', spec: '250g', price: 45 }],
})
```

完整方法与参数见[数据与布局 API](/api/data-and-layout)；数据结构在模板 JSON 中的位置见[hiprint 模板迁移](/integration/hiprint-migration#printdocument-json-结构)。

## 常见问题

**字段为空**：先比对输入的键名和字段路径；没有填写示例数据时，默认预览可能显示按结构生成的占位值。更多排查见 [FAQ：模板与数据](/guide/faq/template-data)。

**表格只有表头**：在打印预览中确认 `rows` 确实是数组，再检查各列的行内字段；绑定到非数组时不会回退到静态数据。

**键名重名**：数据源管理器会拒绝重复键名（「键名「{key}」已存在」），修改键名后记得同步更新已有表达式、表格行绑定与循环区块的数组路径。

## 相关功能

- [循环区块](./repeat-groups)：把数组数据源展开成整组重复元素。
- [表格跨页与附页](./table-overflow)：数组数据源的表格形态与分页。
- [数据与布局 API](/api/data-and-layout)：`dataSource` 与绑定的完整编程接口。
- [嵌入设计器](/integration/print-studio)：把数据源与 `onSave` 保存流程接入业务后端。
