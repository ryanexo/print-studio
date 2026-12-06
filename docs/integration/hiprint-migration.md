# hiprint 模板迁移

<script setup>
import ConverterDirectory from '../.vitepress/components/converter-directory.vue'
</script>

Print Studio 的可编辑打印模板是一份 `PrintDocument` 对象（通常序列化为 JSON 保存）。迁移其他打印设计器的存量模板时，只需将源格式转换为 `PrintDocument`，即可在设计器中继续编辑或交由打印器输出。

::: tip 区分 DocumentParser 与模板迁移
`DocumentParser` 是**输出解析器**（将本系统文档输出为 HTML / PDF 等结果），不负责读取第三方设计器格式。迁移外部模板只需编写格式转换函数或使用内置转换器，无需注册 `DocumentParser`。
:::

## PrintDocument JSON 结构

```text
PrintDocument
├─ name、version、parserVersion
├─ pages[]                         页面列表及其 elements[]、guides[]
├─ dataSources[]                   数据源结构与示例数据
├─ templates[]                     多页面共用的页面模板（页眉、页脚、背景）
├─ repeatGroups[]、followBlocks[]  循环区块与跟随块
└─ elementGroups[]                 图层组成员关系（仅编辑期分组，不改变输出）
```

| 对象 | 迁移时核心字段 |
| --- | --- |
| 文档 `PrintDocument` | `name`、`version`（当前 `'1.0'`）、非空 `pages[]`；`parserVersion` 省略时默认 `'1.0.0'` |
| 页面 `PageNode` | `id`、`name`、`width`、`height`、`background`、`elements`、`guides`；横竖版由宽高决定 |
| 元素 `ElementNode` | `id`、`type`、`name`、`x`、`y`、`width`、`height`、`rotation`、`opacity`、`visible`、`locked`、`props`；可选 `bindings`、`points` |
| 数据源 `DataSource` | `key`（对应 `input` 顶层键）、`type`、`schema`、`sampleData` |
| 循环区块 `RepeatGroup` | `pageId`、`elementIds`（同页元素 ID）、`collection`（裸数组路径） |

## 坐标、单位与元素映射规则

- **像素换算毫米**：Print Studio 统一使用 **mm**（坐标、尺寸、边距、线宽）、**pt**（字号）与**度**（旋转）。源数据为像素时，必须按源设计器实际 DPI 换算：`mm = px * 25.4 / dpi`、`pt = px * 72 / dpi`。
- **线条几何换算**：`line` 为点驱动元素，必须将源起点与终点换算为页面坐标 `points: [{ x, y }, { x, y }]`（`rotation` 恒为 `0`）。
- **页面独立尺寸**：若不希望页面套用内置空白页面模板的默认尺寸与背景，请显式设置 `page.templateId = 'template-none'`。
- **表达式与表格绑定**：文本绑定转为 <span v-pre>`{{ path }}`</span>，表格动态行转为 `bindings: { rows: 'items' }`，勿原样照搬第三方设计器的私有脚本。

## 校验迁移后的模板

把转换产物保存为独立 JSON，再用 `studio.document.normalize()` 读取。未注册的元素类型会出现在 `skippedTypes` 中，应先核对后再使用。示例模板可取自[快递面单](/examples/shipping-label)。

```ts
import { createDesigner } from '@printstack/print-studio'
import template from './template.json'

const studio = createDesigner({ storage: false })
try {
  const { document, skippedTypes } = studio.document.normalize(template)
  if (skippedTypes.length)
    throw new Error(`存在未注册元素：${skippedTypes.join(', ')}`)
  studio.document.load(document)
} finally {
  studio.dispose()
}
```

## hiprint 模板转换

`@printstack/print-studio` 内置 `convertHiprintTemplate()`，可将 `vue-plugin-hiprint` 的 `getJson()` 或 `getJsonTid()` 结果转换为 `PrintDocument`（不依赖 hiprint 运行时）。

### 在线转换器

<ConverterDirectory />

### 代码批量转换 API

```ts
import {
  convertHiprintTemplate,
  createDesigner,
} from '@printstack/print-studio'
import { DesignerException } from '@printstack/print-studio'

export function migrateHiprintJson(
  hiprintJson: string | Record<string, unknown>,
): void {
  const studio = createDesigner({ storage: false })

  try {
    const { document, warnings } = convertHiprintTemplate(hiprintJson, {
      name: '迁移后的订单模板',
      types: {
        'myProvider.customer': {
          type: 'text',
          title: '客户',
          field: 'customer',
        },
      },
    })

    if (warnings.length > 0) {
      console.warn('迁移告警（请按 path 逐项复核）：', warnings)
    }

    studio.document.load(document)
  } catch (error) {
    if (error instanceof DesignerException) {
      console.error('hiprint 模板解析失败：', error.code, error.message)
    } else {
      throw error
    }
  } finally {
    studio.dispose()
  }
}
```

### hiprint 转换范围与复核要点

| 源内容 | 转换行为 |
| --- | --- |
| `panels[]` | 每个 panel 转为独立页面；`width`/`height` 为 mm，元素坐标与尺寸按磅转 mm（`25.4 / 72`） |
| 文本、长文本、图片、线条、矩形、椭圆、条码、二维码、表格 | 转为对应内置元素并保留叠放顺序；文本 `textType` 中的条码自动识别 |
| 字段与表格列 | 字段转为绑定表达式，表格 `field` 转为 `bindings.rows`，并自动推断生成 `dataSources`；表头超过 128 行或 256 列时告警并降级 |
| 页码 | 转为页面模板中的文本元素以在续页重复显示；隐藏页码的 panel 不生成 |

::: warning 迁移后必须人工验收
HTML 片段、自定义渲染函数、动态表格合并、脚本逻辑、水印及复杂分页布局无法保证完全等价；转换不会自动生成循环区块。请务必在设计器加载后使用真实业务数据分别核对 HTML、PDF 与实际打印输出。
:::
