# 商品价签

## 业务场景

门店换季调价，按商品名称、规格、单价、会员价和 SKU 批量打印价签。

## 运行效果

A4 每行 3 张；48 条商品跨 3 页，价格统一保留两位小数。

<CodeDemo id="product-label" />

## 在 Playground 中试一试

将 `repeatGroups[0].columns` 改成 `2`，观察每行数量和页数。 `template.json` 定义打印版式，`data.ts` 提供业务数据，`main.ts` 加载两者并运行。
