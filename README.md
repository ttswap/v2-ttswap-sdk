<p align="center"><img src="assets/logo.png" width="80" alt="TTSwap"></p>

# TTSwap V2 SDK (`@ttswap/v2-sdk`)

**English** · [简体中文](README_CN.md)

Framework-agnostic TypeScript SDK for **TTSwap V2** — a single-token concentrated liquidity DEX protocol supporting ERC-20, native ETH (EIP-7528), ERC-1155, ERC-6909, and protocol Value (`V`) receipts.

**Runtime** · Node.js 18+ · Browser · Cloudflare Workers · React / Vue / Next.js<br>
**Peer dependency** · `viem >= 2.0.0` (zero React, zero bundler-specific env coupling)<br>
**Output** · ESM + CJS + TypeScript `.d.ts` · `"sideEffects": false` (6 tree-shakeable subpath entries)

[Install](#installation) · [Quick start](#quick-start) · [Modules](#subpath-modules) · [Liquidity](#liquidity-examples) · [Deployments](#supported-networks) · [Errors](#error-handling)

---

## Key Features

- **Zero framework lock-in**: Every write helper returns a plain `{ to, data, value }` transaction object, ready to sign with `viem`, `ethers`, `wagmi`, Safe multisigs, or backend bots.
- **Gas-optimized selector-less calldata**: Built-in encoder for all 14 `L_GatewayCodec.sol` compact calldata opcodes (`L % 32 != 4`), with automatic fallback to standard ABI for ERC-1155 / ERC-6909 multi-tokens.
- **Unified multi-asset identity**: Deterministic `goodId` encoding (`ERC-20` / `EIP-7528 ETH` / `ERC-1155` / `ERC-6909`), balance & allowance checks, and multi-chain + symbol fallback logo URLs.
- **Custom Gateway revenue share**: Pass your own deployed `gateway` contract address via `contracts.gateway` to capture the protocol's 10% gateway commission share (default flat 6-way split: `70 / 2 / 10 / 8 / 8 / 2`).
- **Lightweight data clients**: Built-in `fetch`-based GraphQL clients for `v2-ttswap-indexer` and `v2-ttswap-openprice` with zero extra GraphQL dependencies.

---

## Installation

Install directly from GitHub (runs `prepare` build automatically):

```bash
npm install github:ttswap/v2-ttswap-sdk viem
```

Or once published on npm:

```bash
npm install @ttswap/v2-sdk viem
```

---

## Quick Start

### 1. Quote and Execute a Swap (10 Lines)

```ts
import { createTTSwapClient, NATIVE_ETH_ASSET } from "@ttswap/v2-sdk";

const ttswap = createTTSwapClient({
  chainId: 11155111, // Ethereum Sepolia
  // Optional: override with your own RPC or custom Gateway for 10% commission share
  // rpcUrl: "https://ethereum-sepolia-rpc.publicnode.com",
  // contracts: { gateway: "0xYourGatewayAddress" },
});

const WBTC = { address: "0x2b944f8E2383E94668D008F76A4611B0541fb155" as const };

// 1. On-chain Previewer quote
const quote = await ttswap.quoteSwap({
  tokenIn: NATIVE_ETH_ASSET,
  tokenOut: WBTC,
  amountIn: 100_000_000_000_000_000n, // 0.1 ETH
  slippageBps: 50, // 0.5%
});

// 2. Build transaction ({ to, data, value }) using compact calldata automatically
const tx = ttswap.buildSwapTx({
  tokenIn: quote.tokenIn,
  tokenOut: quote.tokenOut,
  amountIn: quote.amountIn,
  minAmountOut: quote.minAmountOut,
});

// Send `tx` via viem walletClient / ethers signer / wagmi / Safe
// await walletClient.sendTransaction(tx);
```

### 2. ERC-20 / ERC-1155 / ERC-6909 Approval Check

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

## Subpath Modules

Import only what you need for optimal bundle size:

| Entrypoint | Purpose | Key Exports |
| :--- | :--- | :--- |
| `@ttswap/v2-sdk` | Unified high-level client + re-exports | `createTTSwapClient`, `TTSwapClient`, `TTSwapClientConfig` |
| `@ttswap/v2-sdk/core` | Deployments, ABIs, compact calldata, errors | `CHAIN_DEPLOYMENTS`, `resolveContracts`, `ETH_ADDRESS`, `marketAbi`, `gatewayAbi`, `previewerAbi`, `GATEWAY_OP`, `encodeCompact*`, `TTSwapError` |
| `@ttswap/v2-sdk/math` | Pure protocol math (zero RPC) | `MIN_TIER`, `MAX_TIER`, `alignTier`, `isTierAligned`, `applySlippageMin`, `applySlippageMax`, `DEFAULT_COMMISSION`, `allocateFee`, `encodeProofKey`, `decodeProofKey` |
| `@ttswap/v2-sdk/assets` | Multi-asset identity, balances, approvals, icons | `goodIdFor`, `assetGoodId`, `readAssetBalance`, `readAssetAllowance`, `readMarketOperator`, `buildApprovalTx`, `buildMarketOperatorTx`, `remoteTokenIconUrls` |
| `@ttswap/v2-sdk/swap` | Swap routing, quotes & tx builders | `NATIVE_ETH_ASSET`, `resolveSwapRoute`, `quoteSwap`, `buildSwapTx` |
| `@ttswap/v2-sdk/liquidity` | Concentrated liquidity invest, divest & fees | `quoteInvest`, `buildInvestTx`, `quoteDivest`, `buildDivestTx`, `readPendingProofFees` |
| `@ttswap/v2-sdk/data` | Indexer & OpenPrice GraphQL clients | `createIndexerClient`, `createOpenpriceClient` |

Example of tree-shaken subpath import:

```ts
import { allocateFee, DEFAULT_COMMISSION, alignTier } from "@ttswap/v2-sdk/math";
import { encodeCompactSwap, ETH_ADDRESS } from "@ttswap/v2-sdk/core";
```

---

## Liquidity Examples

### Invest with Budget Token

```ts
const WBTC = { address: "0x2b944f8E2383E94668D008F76A4611B0541fb155" as const };
const USDT = { address: "0xa2f59bdb96793cDd1a88d808b301f10ecF6eFD48" as const };

const preview = await ttswap.quoteInvest({
  asset: WBTC,
  floor: -256,
  ceiling: 256,
  quantityMax: 10_000_000n, // 0.1 WBTC (8 decimals)
  budgetAsset: USDT,
  budgetAmount: 5_000_000_000n, // 5,000 USDT (6 decimals)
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

### Divest Position

```ts
const divestTx = ttswap.buildDivestTx({
  asset: WBTC,
  floor: -256,
  ceiling: 256,
  burnShare: 50_000_000n,
  minQuantity: 0n,
  receiveAsset: WBTC, // Optional: convert withdrawn Value into target token
  minReceiveAmount: 0n,
  deadline: BigInt(Math.floor(Date.now() / 1000) + 1200),
});
```

---

## Supported Networks

| Network | Chain ID | Market | Gateway | Previewer | ValueGoodGateway |
| :--- | :---: | :--- | :--- | :--- | :--- |
| **Ethereum Sepolia** | `11155111` | `0xeDcA7319d7846E6BEeF5c6374288607b92F0812e` | `0xE506F6d5167E13d921f85c186e3bdd04bDF4816f` | `0x11fDd2F41134606ccA50ebA03407D90fcd04F10A` | `0x0511891F60e90A61C3E2202e45c4fCEB433A5F6c` |
| **Ethereum Mainnet** | `1` | *Pass via `contracts` override upon mainnet launch* | — | — | — |

---

## Error Handling

All validation and request errors throw a structured `TTSwapError` with a stable `code` field:

| Error Code | Meaning |
| :--- | :--- |
| `INVALID_CONFIG` | Missing or zero contract address for the selected `chainId` |
| `INVALID_ASSET` | Invalid `GoodKey` or multi-token missing `uid` |
| `INVALID_AMOUNT` | Non-positive amount, `uint64` overflow for Value, or invalid deadline |
| `INVALID_SLIPPAGE` | `slippageBps` outside `[0, 9999]` |
| `INVALID_RANGE` | `floor >= ceiling` |
| `INVALID_SWAP_PAIR` | Both `tokenIn` and `tokenOut` are Value (`V`) |
| `ENDPOINT_NOT_CONFIGURED` | Empty GraphQL endpoint passed to Indexer/OpenPrice client |
| `REQUEST_FAILED` | Non-2xx HTTP status or GraphQL execution error |

---

## Related Repositories

- **Core Contracts**: [ttswap/v2-ttswap-core](https://github.com/ttswap/v2-ttswap-core)
- **Indexer**: [ttswap/v2-ttswap-indexer](https://github.com/ttswap/v2-ttswap-indexer)
- **OpenPrice**: [ttswap/v2-ttswap-openprice](https://github.com/ttswap/v2-ttswap-openprice)
- **Frontend**: [ttswap/v2-ttswap-frontend](https://github.com/ttswap/v2-ttswap-frontend) (supports `?embed=swap` iframe mode)
- **Token Assets**: [ttswap/v2-ttswap-assets](https://github.com/ttswap/v2-ttswap-assets)
- **Documentation**: [docs.ttswap.io](https://docs.ttswap.io)

## Development & Testing

```bash
npm install
npm run typecheck
npm run build
npm test
```

## License

[MIT](LICENSE)

### Withdrawals and fee settlement

Pass `portal` per call to `buildDivestTx` or `buildCollectFeesTx`. Omission encodes the zero address and directs the portal share to the platform. The new Gateway rejects legacy withdrawal selectors and compact frames.

Partial exits reserve fees. Full exits and explicit claims split fees at settlement and credit LPs with ERC-6909 receipts. Use `previewFeeSettlement` for `grossN`, `lpReceipts` and `settles`. An omitted or zero `burnShare` previews a claim. Claims through Gateway require the proof owner to approve Gateway as a Market operator.
