# 跨页对账单

## 业务场景

财务核对经销流水，含退款冲销；每页需要便于手工校对的小计。

## 运行效果

96 条记录跨 4 页，包含品牌页眉、重复表头、每页小计、页码和末页期内合计。

<CodeDemo id="multi-page-report" />

## 在 Playground 中试一试

把 `rowsPerPage` 从 24 改成 12，比较每页小计与不受分页影响的期内合计。 `template.json` 定义打印版式，`data.ts` 提供业务数据，`main.ts` 加载两者并运行。
