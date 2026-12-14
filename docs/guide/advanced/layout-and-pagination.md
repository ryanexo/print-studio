# 页面模板、循环与分页

面对多页报表、批量标签、跨页明细单据和动态签字区，手工计算每页高度既脆弱又难以维护。Print Studio 提供四类声明式布局与分页机制：**页面模板（母版）**、**循环区块（RepeatGroup）**、**跟随块（FollowBlock）** 和 **表格跨页与溢出延续**。

## 机制选型

| 需求 | 推荐机制 | 核心作用 |
| --- | --- | --- |
| 多页共用页眉、页脚、公司抬头与页码 | 页面模板（`studio.template`） | 一次设计、多页复用，支持模板继承与奇偶双面页 |
| 价签网格平铺、货架列表、每条数据一页 | 循环区块（`studio.repeatGroup`） | 按数组克隆一组成员元素，超出页高自动追加分页 |
| 签字区或说明栏始终紧跟动态明细末尾 | 跟随块（`studio.followBlock`） | 动态追踪表格、循环区块或其他跟随块的最终底边 |
| 长明细表跨页续排、固定行数补空行与合计 | 表格分页与汇总（`table`） | 自动跨页重复表头、补齐空白行、每页小计或末页总计 |

## 页面模板（母版）

页面模板是文档内部的主页机制（不同于整份模板库）：模板中的元素在渲染时位于页面正文元素之下，并自动出现在跨页产生的新页面中。

销售订单模板在 `templates` 中定义页眉，在 `pages[].templateId` 中引用它。见下方可运行示例。

- **模板继承**：通过 `studio.template.update(ref, { baseTemplateId })` 建立母版继承链（内置环形引用检测）。
- **双面奇偶页**：开启 `facingPages: true` 后，可分别在 `templateHandle.page` 与 `templateHandle.evenPage` 中设计奇偶页版式。
- **解除关联**：调用 `studio.template.detach(page)` 可解除母版绑定，使页面独立控制尺寸与背景色。页面菜单中的「分离页面模板」仅在目标页面应用了模板时可用。

## 循环区块（RepeatGroup）

将一组元素纳入循环区块，按 `collection` 数组展开。支持三种排布方向：

- `'grid'`：按 `columns` 列数网格平铺（商品价签、资产条码），支持 `gapX` / `gapY` 间距。
- `'vertical'`：逐条纵向列表排布（货架标签明细）。
- `'page'`：每条数组数据独占一页并保持设计位置（每户一份通知单 / 快递面单）。

[商品价签](/examples/product-label)的 `template.json` 使用 `repeatGroups[0]` 将明细按三列展开；调整 `columns` 和 `gapX` 可比较版式。

## 跟随块（FollowBlock）

跟随块可将签字区、备注栏等元素组绑定在表格、循环区块或另一个跟随块之后，始终保持固定间距 `gap`（mm），无论上方内容展开为 1 页还是多页都不会重叠：

销售订单的 `followBlocks` 指向表格元素，签字栏在表格结束后按 `gap` 排布。

<CodeDemo id="layout" title="页面母版与跟随区块" :height="540" />

## 表格跨页、补空行与溢出延续

表格是唯一支持跨页切块的内置元素，配置集中在 `props.pagination` 与 `props.summary`：

- **自动跨页**：设置 `heightMode: 'auto'` 及 `pagination: { crossPage: true, repeatHeader: true }`，首页受表格框高度限制，续页按各页可用空间续排完整行，并重复表头。
- **固定行数与补空行**：在 `pagination` 中设置 `fixedRows: true`、`rowsPerPage: 12`、`fillEmptyRows: true`，数据不足时自动补齐空白行，保持固定单据版式。
- **小计与合计**：在 `summary` 中设置 `scope: 'eachPage'`（每页小计）或 `scope: 'lastPage'`（末页全量合计）。
- **表尾溢出延续**：需要把主票面放不下的长明细延续到不同尺寸的清单页（如发票主票面 + A4 清单页）时，配置 `overflow: { templateId }` 指向 `owner: { purpose: 'overflow' }` 的专属页面模板。

<CodeDemo id="table-fill" title="出入库单：固定行数与自动补空行演示" :height="720" />

## 限制与注意事项

- 表格启用自动跨页必须配合 `heightMode: 'auto'`；`heightMode: 'fixed'` 会把全部行压缩在固定高度框内。
- 删除循环区块时 `repeatGroup.remove(ref, deleteElements?)` 默认仅解除分组关系并保留成员元素；传入 `true` 才会连同成员元素一起删除。
- 详细字段定义见 [数据与布局 API](/api/data-and-layout) 与 [表格元素 API](/api/elements/table)。
