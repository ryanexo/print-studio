# 资产盘点标签

## 业务场景

年末盘点时，标签同时保留仓库枪扫所需的资产编号和盘点应用识别键。

## 运行效果

A4 两列跨页；标签注明归属部门，条码与二维码字段独立。

<CodeDemo id="batch-codes" />

## 在 Playground 中试一试

只修改 `assetKey`，确认二维码变化而资产编号不变。 `template.json` 定义打印版式，`data.ts` 提供业务数据，`main.ts` 加载两者并运行。
