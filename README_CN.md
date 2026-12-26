<p align="center"><img src="assets/logo.png" width="80" alt="TTSwap"></p>

# TTSwap V2 SDK（`@ttswap/v2-sdk`）

[English](README.md) · **简体中文**

无框架依赖的 **TTSwap V2** TypeScript SDK —— 面向单币集中流动性去中心化交易所（DEX），原生支持 ERC-20、原生 ETH（EIP-7528）、ERC-1155、ERC-6909 以及协议价值凭证（`V`）。

**运行环境** · Node.js 18+ · 浏览器 · Cloudflare Workers · React / Vue / Next.js<br>
**Peer 依赖** · 仅依赖 `viem >= 2.0.0`（零 React 耦合、零 Vite 环境变量耦合）<br>
**构建产物** · ESM + CJS + TypeScript `.d.ts` · `"sideEffects": false`（6 个按需 Tree-shaking 子模块）

[安装](#安装) · [快速开始](#快速开始) · [子模块参考](#6-个独立子模块tree-shaking) · [做市示例](#做市与撤资示例) · [网络与合约](#支持网络与默认合约地址) · [错误码](#错误处理)

---

## 核心特性

- **零框架与钱包库绑定**：所有写操作均返回标准交易对象 `{ to, data, value }`，可直接通过 `viem`、`ethers.js`、`wagmi`、Safe 多签或 Node.js 机器人签名发送。
- **零 Selector 紧凑 Calldata（省 Gas）**：内置 `L_GatewayCodec.sol` 全部 14 个紧凑 Opcode 编解码器（载荷长度均满足 `L % 32 != 4`），ERC-20 / 原生 ETH 自动优先使用紧凑 calldata，ERC-1155 / ERC-6909 自动回退标准 ABI。
- **统一多资产身份与图标**：内置确定性 `goodId` 编码、多资产余额/授权检查、以及多链 + `symbol` 兜底远程图标 URL 解析。
- **支持自定义网关分佣**：接入方可通过 `contracts.gateway` 传入自己部署的 Gateway 合约地址，接入 TTSwap V2 六方平级分佣体系（默认 `70 / 2 / 10 / 8 / 8 / 2`，网关享 10% 分佣）。
- **轻量数据客户端**：基于标准 `fetch` 封装 `v2-ttswap-indexer` 与 `v2-ttswap-openprice` GraphQL 查询客户端，不引入任何额外 GraphQL 依赖。

---

## 安装

直接从 GitHub 安装（安装时通过 `prepare` 自动编译产物）：

```bash
npm install github:ttswap/v2-ttswap-sdk viem
```

发布至 npm 后可直接安装：

```bash
npm install @ttswap/v2-sdk viem
```

---

## 快速开始

### 1. 10 行代码完成报价与构造 Swap 交易

```ts
import { createTTSwapClient, NATIVE_ETH_ASSET } from "@ttswap/v2-sdk";

const ttswap = createTTSwapClient({
  chainId: 11155111, // Ethereum Sepolia
  // 可选：指定自定义 RPC 或自定义 Gateway 合约地址
  // rpcUrl: "https://ethereum-sepolia-rpc.publicnode.com",
  // contracts: { gateway: "0xYourGatewayAddress" },
});

const WBTC = { address: "0x2b944f8E2383E94668D008F76A4611B0541fb155" as const };

// 1. 链上 Previewer 报价
const quote = await ttswap.quoteSwap({
  tokenIn: NATIVE_ETH_ASSET,
  tokenOut: WBTC,
  amountIn: 100_000_000_000_000_000n, // 0.1 ETH
  slippageBps: 50, // 0.5% 滑点保护
});

// 2. 构造标准交易对象 { to, data, value }（自动优先紧凑 calldata）
const tx = ttswap.buildSwapTx({
  tokenIn: quote.tokenIn,
  tokenOut: quote.tokenOut,
  amountIn: quote.amountIn,
  minAmountOut: quote.minAmountOut,
});

// 使用项目现有的 viem / ethers / wagmi / Safe 发送交易
// await walletClient.sendTransaction(tx);
```

### 2. 检查并构造多资产授权（ERC-20 / ERC-1155 / ERC-6909）

```ts
const allowance = await ttswap.readAllowance(WBTC, userAddress);
if (allowance < amountIn) {
  const approveTx = ttswap.buildApprovalTx(WBTC, amountIn);
  if (approveTx) {
    // await walletClient.sendTransaction(approveTx);
  }
}
```

---

## 6 个独立子模块（Tree-shaking）

支持按子入口精确导入，仅打包实际使用的代码：

| 子入口 | 用途 | 主要导出 |
| :--- | :--- | :--- |
| `@ttswap/v2-sdk` | 统一客户端入口 + 全量复导出 | `createTTSwapClient`, `TTSwapClient`, `TTSwapClientConfig` |
| `@ttswap/v2-sdk/core` | 链部署清单、ABI、紧凑 Calldata、错误码 | `CHAIN_DEPLOYMENTS`, `resolveContracts`, `ETH_ADDRESS`, `marketAbi`, `gatewayAbi`, `previewerAbi`, `GATEWAY_OP`, `encodeCompact*`, `TTSwapError` |
| `@ttswap/v2-sdk/math` | 纯协议数学工具（零 RPC 依赖） | `MIN_TIER`, `MAX_TIER`, `alignTier`, `isTierAligned`, `applySlippageMin`, `applySlippageMax`, `DEFAULT_COMMISSION`, `allocateFee`, `encodeProofKey`, `decodeProofKey` |
| `@ttswap/v2-sdk/assets` | 多资产身份、余额、授权与图标 URL | `goodIdFor`, `assetGoodId`, `readAssetBalance`, `readAssetAllowance`, `readMarketOperator`, `buildApprovalTx`, `buildMarketOperatorTx`, `remoteTokenIconUrls` |
| `@ttswap/v2-sdk/swap` | 兑换路由、报价与交易构造 | `NATIVE_ETH_ASSET`, `resolveSwapRoute`, `quoteSwap`, `buildSwapTx` |
| `@ttswap/v2-sdk/liquidity` | 集中流动性入资、撤资与手续费查询 | `quoteInvest`, `buildInvestTx`, `quoteDivest`, `buildDivestTx`, `readPendingProofFees` |
| `@ttswap/v2-sdk/data` | Indexer 与 OpenPrice 轻量客户端 | `createIndexerClient`, `createOpenpriceClient` |

按需导入示例：

```ts
import { allocateFee, DEFAULT_COMMISSION, alignTier } from "@ttswap/v2-sdk/math";
import { encodeCompactSwap, ETH_ADDRESS } from "@ttswap/v2-sdk/core";
```

---

## 做市与撤资示例

### 使用预算代币提供流动性

```ts
const WBTC = { address: "0x2b944f8E2383E94668D008F76A4611B0541fb155" as const };
const USDT = { address: "0xa2f59bdb96793cDd1a88d808b301f10ecF6eFD48" as const };

const preview = await ttswap.quoteInvest({
  asset: WBTC,
  floor: -256,
  ceiling: 256,
  quantityMax: 10_000_000n, // 0.1 WBTC（8 位精度）
  budgetAsset: USDT,
  budgetAmount: 5_000_000_000n, // 5,000 USDT（6 位精度）
  slippageBps: 50,
});

const investTx = ttswap.buildInvestTx({
  asset: WBTC,
  floor: -256,
  ceiling: 256,
  quantityMax: 10_000_000n,
  budgetAsset: USDT,
  budgetAmount: 5_000_000_000n,
  minShare: preview.minShare,
  deadline: BigInt(Math.floor(Date.now() / 1000) + 1200),
});
```

### 撤出仓位（支持将撤回的 Value 自动兑换为目标代币）

```ts
const divestTx = ttswap.buildDivestTx({
  asset: WBTC,
  floor: -256,
  ceiling: 256,
  burnShare: 50_000_000n,
  minQuantity: 0n,
  receiveAsset: WBTC,
  minReceiveAmount: 0n,
  deadline: BigInt(Math.floor(Date.now() / 1000) + 1200),
});
```

---

## 支持网络与默认合约地址

| 网络 | Chain ID | Market | Gateway | Previewer | ValueGoodGateway |
| :--- | :---: | :--- | :--- | :--- | :--- |
| **Ethereum Sepolia** | `11155111` | `0xeDcA7319d7846E6BEeF5c6374288607b92F0812e` | `0xE506F6d5167E13d921f85c186e3bdd04bDF4816f` | `0x11fDd2F41134606ccA50ebA03407D90fcd04F10A` | `0x0511891F60e90A61C3E2202e45c4fCEB433A5F6c` |
| **Ethereum 主网** | `1` | *主网上线后通过 `contracts` 覆盖或升级 SDK* | — | — | — |

---

## 错误处理

SDK 统一抛出带有稳定错误码的 `TTSwapError`（前端或业务方可根据 `err.code` 映射本地化提示）：

| 错误码 | 说明 |
| :--- | :--- |
| `INVALID_CONFIG` | 目标链未配置核心合约地址（需通过 `contracts` 显式传入） |
| `INVALID_ASSET` | 商品身份无效或多资产缺少 `uid` |
| `INVALID_AMOUNT` | 金额非法、Value 超过 `uint64` 上限或 `deadline` 无效 |
| `INVALID_SLIPPAGE` | `slippageBps` 超出 `[0, 9999]` |
| `INVALID_RANGE` | 做市区间 `floor >= ceiling` |
| `INVALID_SWAP_PAIR` | 支付与收取资产同时为协议价值凭证 `Value` |
| `ENDPOINT_NOT_CONFIGURED` | Indexer 或 OpenPrice 未配置 GraphQL 地址 |
| `REQUEST_FAILED` | HTTP 请求失败或 GraphQL 返回业务错误 |

---

## 关联生态仓库

- **核心合约**：[ttswap/v2-ttswap-core](https://github.com/ttswap/v2-ttswap-core)
- **链上索引器**：[ttswap/v2-ttswap-indexer](https://github.com/ttswap/v2-ttswap-indexer)
- **外部行情服务**：[ttswap/v2-ttswap-openprice](https://github.com/ttswap/v2-ttswap-openprice)
- **官方前端**：[ttswap/v2-ttswap-frontend](https://github.com/ttswap/v2-ttswap-frontend)（内置 `?embed=swap` 极简 iframe 嵌入模式）
- **代币图标资产库**：[ttswap/v2-ttswap-assets](https://github.com/ttswap/v2-ttswap-assets)
- **协议文档**：[docs.ttswap.io](https://docs.ttswap.io)

## 本地开发与测试

```bash
npm install
npm run typecheck
npm run build
npm test
```

## 许可证

[MIT](LICENSE)

### 撤资与手续费结算

`buildDivestTx` 和 `buildCollectFeesTx` 可逐笔指定 `portal`，省略时编码零地址，门户份额归平台。新 Gateway 不接受旧撤资签名或旧长度的紧凑交易。

部分撤资仅暂存手续费。全部撤资或主动领取时按结算时配置分佣，做市者收益计入 ERC-6909 收据。用 `previewFeeSettlement` 查询分佣前金额 `grossN`、预计做市者收据 `lpReceipts` 与是否结算 `settles`。省略 `burnShare` 或传零表示预览主动领取。领取交易需由凭证所有者发起并授权 Gateway 为 Market 操作员。
