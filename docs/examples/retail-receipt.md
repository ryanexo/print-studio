# 零售小票

## 业务场景

零售门店收银后，为含促销折扣的交易打印小票和电子凭证查询码。

## 运行效果

80 mm 小票包含商品明细、原价、优惠、实收和售后二维码。

<CodeDemo id="retail-receipt" />

## 在 Playground 中试一试

将 `discount` 改成 `0`，核对实收与原价一致。 `template.json` 定义打印版式，`data.ts` 提供业务数据，`main.ts` 加载两者并运行。
