import {
  encodeFunctionData,
  zeroAddress,
  type Address,
  type PublicClient,
} from "viem";
import {
  gatewayAbi,
  isConfiguredAddress,
  isNativeEthAddress,
  previewerAbi,
  type ContractAddresses,
  type PreparedTransaction,
} from "../core/contracts";
import { TTSwapError } from "../core/errors";
import {
  compactTokenAddress,
  encodeCompactDivest,
  encodeCompactDivestDebt,
  encodeCompactInvest,
  encodeCompactInvestDebt,
} from "../core/gatewayCodec";
import { assetGoodId, type AssetSpec } from "../assets/index";
import { applySlippageMin, MAX_INTERNAL } from "../math/index";

export interface QuoteInvestParams {
  asset: AssetSpec;
  floor: number;
  ceiling: number;
  quantityMax: bigint;
  budgetAsset?: AssetSpec;
  budgetAmount?: bigint;
  isDebt?: boolean;
  slippageBps?: number;
  trader?: Address;
  blockNumber?: bigint;
}

export interface InvestQuoteResult {
  valid: boolean;
  shareV: bigint;
  minShare: bigint;
  quantityUsed: bigint;
  valueUsed: bigint;
  valueSurplus: bigint;
  budgetValueOut: bigint;
  budgetFeeQ: bigint;
}

export async function quoteInvest(
  client: PublicClient,
  contracts: Pick<ContractAddresses, "previewer">,
  params: QuoteInvestParams,
): Promise<InvestQuoteResult> {
  if (!isConfiguredAddress(contracts.previewer)) {
    throw new TTSwapError("INVALID_CONFIG", "previewer address is not configured");
  }
  if (params.floor >= params.ceiling) {
    throw new TTSwapError("INVALID_RANGE", "floor must be strictly less than ceiling");
  }
  const budgetGoodId = params.budgetAsset ? assetGoodId(params.budgetAsset) : 0n;
  const budgetAmount = params.budgetAmount ?? 0n;
  const res = await client.readContract({
    address: contracts.previewer,
    abi: previewerAbi,
    functionName: "previewInvest",
    args: [
      assetGoodId(params.asset),
      params.floor,
      params.ceiling,
      params.quantityMax,
      budgetGoodId,
      budgetAmount,
      Boolean(params.isDebt),
      params.trader ?? zeroAddress,
    ],
    blockNumber: params.blockNumber,
  });

  const slippageBps = params.slippageBps ?? 50;
  return {
    valid: res.valid,
    shareV: res.shareV,
    minShare: applySlippageMin(res.shareV, slippageBps),
    quantityUsed: res.quantityUsed,
    valueUsed: res.valueUsed,
    valueSurplus: res.valueSurplus,
    budgetValueOut: res.budgetValueOut,
    budgetFeeQ: res.budgetFeeQ,
  };
}

export interface BuildInvestTxParams {
  asset: AssetSpec;
  floor: number;
  ceiling: number;
  quantityMax: bigint;
  minShare: bigint;
  deadline: bigint;
  budgetAsset?: AssetSpec;
  budgetAmount?: bigint;
  valueMax6909?: bigint;
  isDebt?: boolean;
  useReceipt6909?: boolean;
  preferCompact?: boolean;
}

export function buildInvestTx(
  contracts: Pick<ContractAddresses, "gateway">,
  params: BuildInvestTxParams,
): PreparedTransaction {
  if (!isConfiguredAddress(contracts.gateway)) {
    throw new TTSwapError("INVALID_CONFIG", "gateway address is not configured");
  }
  if (params.floor >= params.ceiling) {
    throw new TTSwapError("INVALID_RANGE", "floor must be strictly less than ceiling");
  }
  if (params.minShare < 0n || params.minShare > MAX_INTERNAL || params.deadline <= 0n) {
    throw new TTSwapError("INVALID_AMOUNT", "Invalid minShare or deadline");
  }

  const preferCompact = params.preferCompact ?? true;
  const isNative =
    (params.asset.ercType ?? 1) === 1 && Boolean(params.asset.isNative || isNativeEthAddress(params.asset.address));
  const budgetNative =
    params.budgetAsset &&
    (params.budgetAsset.ercType ?? 1) === 1 &&
    Boolean(params.budgetAsset.isNative || isNativeEthAddress(params.budgetAsset.address))
      ? (params.budgetAmount ?? 0n)
      : 0n;

  if (params.isDebt) {
    const value = params.useReceipt6909 ? 0n : isNative ? params.quantityMax : 0n;
    if (preferCompact && !params.useReceipt6909) {
      const compactAddr = compactTokenAddress(params.asset);
      const compactData = compactAddr
        ? encodeCompactInvestDebt(compactAddr, params.floor, params.ceiling, params.quantityMax, params.minShare, params.deadline)
        : null;
      if (compactData) return { to: contracts.gateway, data: compactData, value };
    }
    return {
      to: contracts.gateway,
      data: encodeFunctionData({
        abi: gatewayAbi,
        functionName: params.useReceipt6909 ? "invest6909Debt" : "investDebt",
        args: [assetGoodId(params.asset), params.floor, params.ceiling, params.quantityMax, params.minShare, params.deadline],
      }),
      value,
    };
  }

  if (params.useReceipt6909) {
    const valueMax = params.valueMax6909 ?? 0n;
    if (preferCompact) {
      const compactAddr = compactTokenAddress(params.asset);
      const compactData = compactAddr
        ? encodeCompactInvest(compactAddr, params.floor, params.ceiling, params.quantityMax, valueMax, params.minShare, params.deadline, true)
        : null;
      if (compactData) return { to: contracts.gateway, data: compactData, value: 0n };
    }
    return {
      to: contracts.gateway,
      data: encodeFunctionData({
        abi: gatewayAbi,
        functionName: "invest6909",
        args: [assetGoodId(params.asset), params.floor, params.ceiling, params.quantityMax, valueMax, params.minShare, params.deadline],
      }),
      value: 0n,
    };
  }

  const budgetGoodId = params.budgetAsset ? assetGoodId(params.budgetAsset) : 0n;
  const budgetAmount = params.budgetAmount ?? 0n;
  const value = (isNative ? params.quantityMax : 0n) + budgetNative;

  if (preferCompact && !params.budgetAsset) {
    const compactAddr = compactTokenAddress(params.asset);
    const compactData = compactAddr
      ? encodeCompactInvest(compactAddr, params.floor, params.ceiling, params.quantityMax, budgetAmount, params.minShare, params.deadline, false)
      : null;
    if (compactData) return { to: contracts.gateway, data: compactData, value };
  }

  return {
    to: contracts.gateway,
    data: encodeFunctionData({
      abi: gatewayAbi,
      functionName: "invest",
      args: [
        assetGoodId(params.asset),
        params.floor,
        params.ceiling,
        params.quantityMax,
        budgetGoodId,
        budgetAmount,
        params.minShare,
        params.deadline,
      ],
    }),
    value,
  };
}

export interface QuoteDivestParams {
  asset: AssetSpec;
  proofKey: bigint;
  burnShare: bigint;
  receiveAsset?: AssetSpec;
  trader?: Address;
  blockNumber?: bigint;
}

export async function quoteDivest(
  client: PublicClient,
  contracts: Pick<ContractAddresses, "previewer">,
  params: QuoteDivestParams,
) {
  if (!isConfiguredAddress(contracts.previewer)) {
    throw new TTSwapError("INVALID_CONFIG", "previewer address is not configured");
  }
  return client.readContract({
    address: contracts.previewer,
    abi: previewerAbi,
    functionName: "previewDivest",
    args: [
      assetGoodId(params.asset),
      params.proofKey,
      params.burnShare,
      params.receiveAsset ? assetGoodId(params.receiveAsset) : 0n,
      params.trader ?? zeroAddress,
    ],
    blockNumber: params.blockNumber,
  });
}

export interface BuildDivestTxParams {
  /** Omit to direct the portal share to the platform. */
  portal?: Address;
  asset: AssetSpec;
  floor: number;
  ceiling: number;
  burnShare: bigint;
  minQuantity: bigint;
  deadline: bigint;
  receiveAsset?: AssetSpec;
  minReceiveAmount?: bigint;
  minValue6909?: bigint;
  maxDebt?: bigint;
  isDebt?: boolean;
  useReceipt6909?: boolean;
  preferCompact?: boolean;
}

export function buildDivestTx(
  contracts: Pick<ContractAddresses, "gateway">,
  params: BuildDivestTxParams,
): PreparedTransaction {
  if (!isConfiguredAddress(contracts.gateway)) {
    throw new TTSwapError("INVALID_CONFIG", "gateway address is not configured");
  }
  const portal = params.portal ?? zeroAddress;
  const preferCompact = params.preferCompact ?? true;

  if (params.isDebt) {
    const maxDebt = params.maxDebt ?? MAX_INTERNAL;
    if (preferCompact && !params.useReceipt6909) {
      const compactAddr = compactTokenAddress(params.asset);
      const compactData = compactAddr
        ? encodeCompactDivestDebt(compactAddr, params.floor, params.ceiling, params.burnShare, params.minQuantity, maxDebt, params.deadline, portal)
        : null;
      if (compactData) return { to: contracts.gateway, data: compactData, value: 0n };
    }
    return {
      to: contracts.gateway,
      data: encodeFunctionData({
        abi: gatewayAbi,
        functionName: params.useReceipt6909 ? "divest6909Debt" : "divestDebt",
        args: [assetGoodId(params.asset), params.floor, params.ceiling, params.burnShare, params.minQuantity, maxDebt, params.deadline, portal],
      }),
      value: 0n,
    };
  }

  if (params.useReceipt6909) {
    const minVal = params.minValue6909 ?? 0n;
    if (preferCompact) {
      const compactAddr = compactTokenAddress(params.asset);
      const compactData = compactAddr
        ? encodeCompactDivest(compactAddr, params.floor, params.ceiling, params.burnShare, params.minQuantity, minVal, params.deadline, true, portal)
        : null;
      if (compactData) return { to: contracts.gateway, data: compactData, value: 0n };
    }
    return {
      to: contracts.gateway,
      data: encodeFunctionData({
        abi: gatewayAbi,
        functionName: "divest6909",
        args: [assetGoodId(params.asset), params.floor, params.ceiling, params.burnShare, params.minQuantity, minVal, params.deadline, portal],
      }),
      value: 0n,
    };
  }

  const receiveGoodId = params.receiveAsset ? assetGoodId(params.receiveAsset) : 0n;
  const minReceive = params.minReceiveAmount ?? 0n;
  if (preferCompact && !params.receiveAsset) {
    const compactAddr = compactTokenAddress(params.asset);
    const compactData = compactAddr
      ? encodeCompactDivest(compactAddr, params.floor, params.ceiling, params.burnShare, params.minQuantity, minReceive, params.deadline, false, portal)
      : null;
    if (compactData) return { to: contracts.gateway, data: compactData, value: 0n };
  }

  return {
    to: contracts.gateway,
    data: encodeFunctionData({
      abi: gatewayAbi,
      functionName: "divest",
      args: [
        assetGoodId(params.asset),
        params.floor,
        params.ceiling,
        params.burnShare,
        params.minQuantity,
        receiveGoodId,
        minReceive,
        params.deadline,
        portal,
      ],
    }),
    value: 0n,
  };
}

export async function readPendingProofFees(
  client: PublicClient,
  contracts: Pick<ContractAddresses, "previewer">,
  asset: AssetSpec,
  proofKey: bigint,
  blockNumber?: bigint,
): Promise<bigint> {
  if (!isConfiguredAddress(contracts.previewer)) {
    throw new TTSwapError("INVALID_CONFIG", "previewer address is not configured");
  }
  return client.readContract({
    address: contracts.previewer,
    abi: previewerAbi,
    functionName: "previewProofFees",
    args: [assetGoodId(asset), proofKey],
    blockNumber,
  });
}

export interface FeeSettlementParams {
  asset: AssetSpec;
  proofKey: bigint;
}

export function buildCollectFeesTx(
  contracts: Pick<ContractAddresses, "gateway">,
  params: FeeSettlementParams & { portal?: Address },
): PreparedTransaction {
  if (!isConfiguredAddress(contracts.gateway)) throw new TTSwapError("INVALID_CONFIG", "gateway address is not configured");
  return {
    to: contracts.gateway,
    data: encodeFunctionData({
      abi: gatewayAbi, functionName: "collectFees",
      args: [assetGoodId(params.asset), params.proofKey, params.portal ?? zeroAddress],
    }),
    value: 0n,
  };
}

export async function previewFeeSettlement(
  client: PublicClient,
  contracts: Pick<ContractAddresses, "previewer">,
  params: FeeSettlementParams & { burnShare?: bigint; blockNumber?: bigint },
) {
  if (!isConfiguredAddress(contracts.previewer)) throw new TTSwapError("INVALID_CONFIG", "previewer address is not configured");
  const [grossN, lpReceipts, settles] = await client.readContract({
    address: contracts.previewer, abi: previewerAbi, functionName: "previewFeeSettlement",
    args: [assetGoodId(params.asset), params.proofKey, params.burnShare ?? 0n],
    blockNumber: params.blockNumber,
  });
  return { grossN, lpReceipts, settles };
}
