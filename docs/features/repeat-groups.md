# 循环区块

循环区块把**一组设计元素**与**一个数组数据源**关联：打印时按数组条目把整组元素重复展开成多张卡片、多列标签甚至一页一张，页数随数据自动增长。它不只是"循环显示一个字段"，而是把版式片段变成可复用的模板单元——这是普通打印组件通常需要写循环拼接 HTML 才能做到的事。

## 普通元素与循环区块的区别

|  | 普通元素 | 循环区块成员 |
| --- | --- | --- |
| 输出次数 | 一次 | 每条数组数据一次 |
| 绑定取值 | 完整路径 <span v-pre>`{{ items.0.name }}`</span> | **当前项**字段 <span v-pre>`{{ name }}`</span> |
| 跨页 | 不自动分页 | 超出页高自动续排到新页 |
| 典型用途 | 标题、页眉、固定说明 | 价签、卡片、一户一页通知单 |

一条数据对应**表格的一行**、需要表头或汇总时，用[表格](./table-overflow)而不是循环区块。

## 界面操作：48 条商品价签排成 3 列

<a href="/designer/index.html?example=product-label" target="_blank" rel="noopener">打开可编辑的商品价签样张</a>可直接检查 items 数据源与现有配置；下面的步骤适用于新建自己的循环区块。

### 1. 准备数组和一张价签

1. 按[数据源](./data-source)的步骤新建 `items` 数组数据源。每项包含 `name`、`spec`、`price`、`memberPrice`、`sku`。要使用下面 Demo 的 48 条记录，可以打开 Playground，在 `main.ts` 中临时加上 `console.log(JSON.stringify(input.items, null, 2))`，运行后从「控制台」复制数组 JSON 到「示例数据」。
2. 在同一页面只设计**一张**价签，放入边框、标题底色、商品名、规格、售价和条码。若从 Demo 的 `template.json` 开始，版式和循环区块已配好，补上 `items` 数据源后可直接编辑已有区块。

### 2. 组合并设置网格

1. 在画布框选价签所有元素，或按住 `Shift` 逐个选中。右键选择「组合为循环区块」。
2. 填写名称「标签排版」，在「绑定数组」选择 `items`。
3. 将「排布方式」设为「网格排列」，列数填 `3`，水平间距填 `5 mm`，垂直间距填 `4 mm`，点击「确定」。
4. 在成员的文本内容中，分别填入下面三行；将条码值设为 <span v-pre>`{{ sku }}`</span>。

```text
{{ name }}
规格 {{ spec }}
¥{{ price | number:2 }}
```

绑定数组写 `items`；区块内部读取**当前项**，所以写 <span v-pre>`{{ name }}`</span>，不写 <span v-pre>`{{ items.name }}`</span>。也可以在区块成员的绑定选择器中选择「`items` 的子字段」。

![循环区块设置：绑定 items、网格排列、3 列，水平间距 5 mm、垂直间距 4 mm](/images/designer-guide/repeat-group-settings.png)

### 3. 检查首张和续页

- 开启画布的「数据预览」后，检查设计样板上的首条商品，例如「精品咖啡豆·耶加雪菲」。画布不会展开全部副本。
- 打开「文件 → 打印预览」，确认 48 条记录按顺序生成价签、每行最多 3 张，并翻到最后一页确认「桂花风味咖啡豆」存在。

![打印预览：三列价签跨 3 页承接 48 条记录](/images/designer-guide/repeat-group-preview.png)

<CodeDemo id="product-label" title="商品价签：48 条记录按三列排版" :height="540" />

## 模板与数据的对应关系

循环区块在模板 JSON 中是一段与元素同级的声明，成员元素照常放在页面里，由 `elementIds` 引用：

```json
{
  "dataSources": [
    {
      "key": "items",
      "label": "商品明细",
      "type": "array",
      "schema": [
        { "name": "name", "label": "商品名", "type": "string" },
        { "name": "price", "label": "售价", "type": "number" },
        { "name": "sku", "label": "商品编码", "type": "string" }
      ]
    }
  ],
  "repeatGroups": [
    {
      "name": "标签排版",
      "pageId": "page-1",
      "elementIds": ["frame", "title", "name-text", "barcode"],
      "collection": "items",
      "direction": "grid",
      "columns": 3,
      "gapX": 5,
      "gapY": 4
    }
  ]
}
```

打印时传入同结构的数组，每条记录生成一份成员副本：

```ts
const { blob, warnings } = await printer.toPDF(template, {
  items: [
    { name: '精品咖啡 1', spec: '250g', price: 45, sku: 'CF-0001' },
    { name: '精品咖啡 2', spec: '500g', price: 82, sku: 'CF-0002' },
    // …19 条
  ],
})
```

## 选择排布方式

| 设置 | 适用场景 | 打印结果 |
| --- | --- | --- |
| 纵向排列 | 货架标签、竖排卡片 | 各副本从上到下排列 |
| 网格排列 | 商品价签、资产标签 | 按列数平铺；页宽不足时自动减少列数 |
| 按页循环（每条数据一页） | 一户一页的通知单、批量套打 | 每条记录独占一页，保持设计位置 |

纵向或网格跨页时，用「续页位置」选「保持原位置」或「从上页边距续排」，配合[分页与复杂布局](./layout-and-pagination)检查续页效果。

## 空数据与异常

- **数组路径取不到值**（字段缺失或不是数组）：不生成任何副本，输出结果的 `warnings` 中会记录「循环数组缺失」类告警——始终检查 `warnings`。
- **数组为空**（`[]`）：合法输入，同样不生成副本且无告警；只打固定内容（页眉、页面模板元素）。需要"至少打一页空白票面"时，由业务侧判断空数组并改传占位数据。
- **成员同时属于跟随块**：不允许；循环成员不能作为[跟随块](./follow-blocks)的跟随元素，反之跟随块成员也不能归入循环区块。

## 管理与调整

- 在区块成员的右键菜单打开对应设置，或从「数据 → 循环区块管理」定位；「解除循环区块」会保留成员元素。
- 没有纳入区块的普通元素不会随循环重复；每页都需要的固定内容（页眉、页脚）应放在[页面模板](/guide/advanced/layout-and-pagination#页面模板-母版)中。
- 编程创建与修改见[数据与布局 API](/api/data-and-layout) 的 `repeatGroup` 部分。

循环区块在图层面板中是一行独立的组。整体移动、对齐与分布作用于设计页上的模板本体，不作用于展开后的跨页副本。

## 相关功能

- [数据源](./data-source)：先声明 `items` 数组结构，再绑定区块。
- [跟随块](./follow-blocks)：让合计、签字跟在**整批**循环副本之后。
- [分页与复杂布局](./layout-and-pagination)：续页位置、页面模板与分页检查。
- [套打](./overlay-printing)：按页循环 + 底单对位，实现成批套打。
