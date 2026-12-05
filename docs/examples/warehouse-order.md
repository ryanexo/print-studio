# 出入库单

## 业务场景

库管员打印有统一签字位置的入库单，需要为现场补录预留空行。

## 运行效果

A4 固定 12 行，9 条入库记录就位，剩余空行留给现场补录。

<CodeDemo id="warehouse-order" />

## 在 Playground 中试一试

在 `data.ts` 增添一行，确认空行减少而签字栏不移动。 `template.json` 定义打印版式，`data.ts` 提供业务数据，`main.ts` 加载两者并运行。
