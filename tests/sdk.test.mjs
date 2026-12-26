import test from "node:test";
import assert from "node:assert/strict";
import { size } from "viem";
import {
  CHAIN_DEPLOYMENTS,
  ETH_ADDRESS,
  GATEWAY_OP,
  TTSwapError,
  encodeCompactSwap,
  resolveContracts,
} from "../dist/core/index.js";
import {
  DEFAULT_COMMISSION,
  alignTier,
  allocateFee,
  applySlippageMin,
  decodeProofKey,
  encodeProofKey,
  isTierAligned,
} from "../dist/math/index.js";
import {
  assetGoodId,
  buildApprovalTx,
  remoteTokenIconUrls,
} from "../dist/assets/index.js";
import { NATIVE_ETH_ASSET, buildSwapTx, resolveSwapRoute } from "../dist/swap/index.js";
import { buildDivestTx, buildInvestTx } from "../dist/liquidity/index.js";
import { createIndexerClient, createOpenpriceClient } from "../dist/data/index.js";
import { createTTSwapClient } from "../dist/index.js";

const WBTC = { address: "0x2b944f8E2383E94668D008F76A4611B0541fb155" };
const USDT = { address: "0xa2f59bdb96793cDd1a88d808b301f10ecF6eFD48" };
const SEPOLIA_CONTRACTS = CHAIN_DEPLOYMENTS[11155111].contracts;

test("core: resolveContracts & compact calldata encoding", () => {
  const c = resolveContracts(11155111);
  assert.equal(c.gateway, SEPOLIA_CONTRACTS.gateway);
  assert.throws(() => resolveContracts(1), TTSwapError);

  const compact = encodeCompactSwap(ETH_ADDRESS, WBTC.address, 1000n, 900n);
  assert.ok(compact);
  assert.equal(size(compact), 73);
  assert.equal(compact.slice(0, 4), `0x0${GATEWAY_OP.SWAP}`);
});

test("math: flat 6-way commission, tier alignment, slippage, and proofKey roundtrip", () => {
  const withoutRef = allocateFee(DEFAULT_COMMISSION, 1000n, false);
  assert.deepEqual(withoutRef, {
    lpShare: 700n,
    opShare: 20n,
    gateShare: 180n,
    referShare: 0n,
    platformShare: 100n,
  });

  const withRef = allocateFee(DEFAULT_COMMISSION, 1000n, true);
  assert.deepEqual(withRef, {
    lpShare: 780n,
    opShare: 20n,
    gateShare: 100n,
    referShare: 80n,
    platformShare: 20n,
  });

  assert.equal(isTierAligned(256, 16), true);
  assert.equal(alignTier(25, 16, "floor"), 16);
  assert.equal(applySlippageMin(10000n, 50), 9950n);

  const owner = "0x1111111111111111111111111111111111111111";
  const key = encodeProofKey(owner, -256, 512, true);
  const decoded = decodeProofKey(key);
  assert.deepEqual(decoded, { owner, floor: -256, ceiling: 512, isDebt: true });
});

test("assets: goodId encoding, approval tx, and multi-chain + symbol icon fallback", () => {
  assert.equal(assetGoodId(WBTC), BigInt(WBTC.address));
  assert.equal(assetGoodId({ address: WBTC.address, kind: "value" }), 0n);
  assert.equal(buildApprovalTx(NATIVE_ETH_ASSET, SEPOLIA_CONTRACTS.gateway, 100n), null);

  const erc20Approve = buildApprovalTx(WBTC, SEPOLIA_CONTRACTS.gateway, 1000n);
  assert.ok(erc20Approve && erc20Approve.to === WBTC.address && erc20Approve.value === 0n);

  assert.deepEqual(
    remoteTokenIconUrls({ symbol: "SOL", address: "SOL", chainId: 0 }, "ttswap.io", 11155111),
    [
      "//assets.ttswap.io/assets/ttswap/blockchains/sepolia/assets/SOL/logo.png",
      "//assets.ttswap.io/assets/ttswap/blockchains/solana/info/logo.png",
      "//assets.ttswap.io/assets/blockchains/solana/info/logo.png",
    ],
  );
});

test("swap: buildSwapTx prefers compact calldata and handles native ETH value", () => {
  assert.equal(resolveSwapRoute(NATIVE_ETH_ASSET, WBTC), "tokenSwap");
  const tx = buildSwapTx(SEPOLIA_CONTRACTS, {
    tokenIn: NATIVE_ETH_ASSET,
    tokenOut: WBTC,
    amountIn: 500n,
    minAmountOut: 400n,
  });
  assert.equal(tx.to, SEPOLIA_CONTRACTS.gateway);
  assert.equal(tx.value, 500n);
  assert.equal(size(tx.data), 73);

  const stdTx = buildSwapTx(SEPOLIA_CONTRACTS, {
    tokenIn: WBTC,
    tokenOut: USDT,
    amountIn: 500n,
    minAmountOut: 400n,
    preferCompact: false,
  });
  assert.equal(stdTx.value, 0n);
  assert.ok(size(stdTx.data) > 73);
});

test("liquidity: buildInvestTx and buildDivestTx produce valid transactions", () => {
  const investTx = buildInvestTx(SEPOLIA_CONTRACTS, {
    asset: WBTC,
    floor: -256,
    ceiling: 256,
    quantityMax: 1000n,
    budgetAsset: USDT,
    budgetAmount: 5000n,
    minShare: 100n,
    deadline: 1800000000n,
  });
  assert.equal(investTx.to, SEPOLIA_CONTRACTS.gateway);
  assert.equal(investTx.value, 0n);

  const divestTx = buildDivestTx(SEPOLIA_CONTRACTS, {
    asset: WBTC,
    floor: -256,
    ceiling: 256,
    burnShare: 50n,
    minQuantity: 10n,
    deadline: 1800000000n,
  });
  assert.equal(divestTx.to, SEPOLIA_CONTRACTS.gateway);
  assert.equal(size(divestTx.data), 83);
});

test("data: createIndexerClient & createOpenpriceClient use custom fetchFn cleanly", async () => {
  const mockFetch = async () =>
    new Response(JSON.stringify({ data: { goodStates: [{ id: "1", tokensymbol: "WBTC" }], tokens: [{ tokenName: "BTC" }] } }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });

  const indexer = createIndexerClient({ endpoint: "https://mock/indexer", fetchFn: mockFetch });
  const goods = await indexer.listGoods(10, 0);
  assert.equal(goods[0].tokensymbol, "WBTC");

  const openprice = createOpenpriceClient({ endpoint: "https://mock/openprice", fetchFn: mockFetch });
  const tokens = await openprice.listTokens(11155111);
  assert.equal(tokens[0].tokenName, "BTC");

  const client = createTTSwapClient({ chainId: 11155111, assetsDomain: "tt-swap.com" });
  assert.equal(client.contracts.gateway, SEPOLIA_CONTRACTS.gateway);
});

test("portal recipient survives every divest route and claim defaults to platform", async () => {
  const { decodeFunctionData, zeroAddress } = await import("viem");
  const { gatewayAbi } = await import("../dist/core/index.js");
  const { buildCollectFeesTx, previewFeeSettlement } = await import("../dist/liquidity/index.js");
  const portal = "0x1111111111111111111111111111111111111111";
  const decode = tx => decodeFunctionData({ abi: gatewayAbi, data: tx.data });
  for (const isDebt of [true,false]) for (const useReceipt6909 of [true,false]) {
    const decoded = decode(buildDivestTx(SEPOLIA_CONTRACTS, {
      asset: WBTC, floor: 0, ceiling: 256, burnShare: 1n, minQuantity: 0n, deadline: 9n,
      portal, isDebt, useReceipt6909, preferCompact:false,
    }));
    assert.equal(decoded.functionName, "divest"+(useReceipt6909?"6909":"")+(isDebt?"Debt":""));
    assert.equal(decoded.args.at(-1), portal);
  }
  const params = { asset: WBTC, proofKey: 10n };
  assert.equal(decode(buildCollectFeesTx(SEPOLIA_CONTRACTS, params)).args[2], zeroAddress);
  assert.equal(decode(buildCollectFeesTx(SEPOLIA_CONTRACTS, {...params,portal})).args[2], portal);
  assert.equal(allocateFee(DEFAULT_COMMISSION,1000n,false,false).platformShare,280n);
  const result = await previewFeeSettlement({readContract: async call => {
    assert.equal(call.args[2],0n);
    return [1000n,700n,true];
  }},SEPOLIA_CONTRACTS,params);
  assert.deepEqual(result,{grossN:1000n,lpReceipts:700n,settles:true});
});

test("compact withdrawals include the mandatory 20-byte portal suffix", async () => {
  const { encodeCompactDivest, encodeCompactDivestDebt, encodeCompactDivestAndRepay } =
    await import("../dist/core/index.js");
  const portal = "0x1234567890123456789012345678901234567890";
  const args = [SEPOLIA_CONTRACTS.gateway, 0, 256, 1n, 0n, 0n, 9n];
  for (const [data, bytes] of [
    [encodeCompactDivest(...args, false, portal), 83],
    [encodeCompactDivest(...args, true, portal), 83],
    [encodeCompactDivestDebt(...args, portal), 83],
    [encodeCompactDivestAndRepay(...args, 10n, portal), 99],
  ]) {
    assert.equal(data.length, 2 + bytes * 2);
    assert.equal(data.slice(-40), portal.slice(2));
  }
  assert.equal(encodeCompactDivest(...args).slice(-40), "0".repeat(40));
});
