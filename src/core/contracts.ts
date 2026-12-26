import { parseAbi, type Address, type Hex } from "viem";
import { TTSwapError } from "./errors";

export const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000" as Address;

/** EIP-7528 canonical native ETH sentinel (matches TTSwapV2Gateway.ETH_ADDRESS). */
export const ETH_ADDRESS = "0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE" as Address;
export const LEGACY_ETH_ADDRESS = "0x0000000000000000000000000000000000000001" as Address;

export interface ContractAddresses {
  market: Address;
  previewer: Address;
  gateway: Address;
  valueGoodGateway: Address;
}

export interface ChainDeployment {
  chainId: number;
  chainName: string;
  blockExplorerUrl: string;
  defaultRpcUrl: string;
  contracts: ContractAddresses;
}

export const CHAIN_DEPLOYMENTS: Record<number, ChainDeployment> = {
  11155111: {
    chainId: 11155111,
    chainName: "Sepolia",
    blockExplorerUrl: "https://sepolia.etherscan.io",
    defaultRpcUrl: "https://ethereum-sepolia-rpc.publicnode.com",
    contracts: {
      market: "0xeDcA7319d7846E6BEeF5c6374288607b92F0812e",
      previewer: "0x11fDd2F41134606ccA50ebA03407D90fcd04F10A",
      gateway: "0xE506F6d5167E13d921f85c186e3bdd04bDF4816f",
      valueGoodGateway: "0x0511891F60e90A61C3E2202e45c4fCEB433A5F6c",
    },
  },
  1: {
    chainId: 1,
    chainName: "Ethereum",
    blockExplorerUrl: "https://etherscan.io",
    defaultRpcUrl: "https://ethereum-rpc.publicnode.com",
    contracts: {
      market: ZERO_ADDRESS,
      previewer: ZERO_ADDRESS,
      gateway: ZERO_ADDRESS,
      valueGoodGateway: ZERO_ADDRESS,
    },
  },
};

export interface PreparedTransaction {
  to: Address;
  data: Hex;
  value: bigint;
}

export function isNativeEthAddress(address: string | undefined | null): boolean {
  if (!address) return false;
  const lower = address.toLowerCase();
  return lower === ETH_ADDRESS.toLowerCase() || lower === LEGACY_ETH_ADDRESS;
}

export function isConfiguredAddress(address: string | undefined | null): address is Address {
  return Boolean(address && /^0x[0-9a-fA-F]{40}$/.test(address) && !/^0x0{40}$/.test(address));
}

export function resolveContracts(
  chainId: number,
  overrides?: Partial<ContractAddresses>,
): ContractAddresses {
  const base = CHAIN_DEPLOYMENTS[chainId]?.contracts;
  const merged: ContractAddresses = {
    market: overrides?.market ?? base?.market ?? ZERO_ADDRESS,
    previewer: overrides?.previewer ?? base?.previewer ?? ZERO_ADDRESS,
    gateway: overrides?.gateway ?? base?.gateway ?? ZERO_ADDRESS,
    valueGoodGateway: overrides?.valueGoodGateway ?? base?.valueGoodGateway ?? ZERO_ADDRESS,
  };
  if (!isConfiguredAddress(merged.market) || !isConfiguredAddress(merged.gateway)) {
    throw new TTSwapError(
      "INVALID_CONFIG",
      `Contracts not configured for chainId ${chainId}. Pass explicit contracts overrides.`,
      { chainId },
    );
  }
  return merged;
}

export const marketAbi = parseAbi([
  "function extsload(bytes32 slot) view returns (bytes32)",
  "function balanceOf(address owner,uint256 id) view returns (uint256)",
  "function getGoodKey(uint256 id) view returns ((uint8 version,uint8 ercType,address contractAddress,uint256 uid))",
  "function isOperator(address owner,address spender) view returns (bool)",
  "function setOperator(address spender,bool approved) returns (bool)",
]);

export const gatewayAbi = parseAbi([
  "function market() view returns (address)",
  "function swap(uint256 tokenInId,uint256 tokenOutId,uint256 amountIn,uint256 minAmountOut) payable",
  "function sellForValueReceipt(uint256 id,uint256 amountIn,uint64 minValOut) payable returns (uint64 valueMinted)",
  "function buyWithValueReceipt(uint256 id,uint64 valueIn,uint256 minAmountOut) returns (uint256 amountOut)",
  "function invest(uint256 id,int24 floor,int24 ceiling,uint256 quantityMax,uint256 budgetGoodId,uint256 budgetAmount,uint64 minShare,uint256 deadline) payable returns (uint256 proofKey,uint64 shareV,uint256 quantityUsed,uint64 valueUsed,uint64 valueSurplus)",
  "function invest6909(uint256 id,int24 floor,int24 ceiling,uint256 quantityMax,uint64 valueMax,uint64 minShare,uint256 deadline) returns (uint256 proofKey,uint64 shareV,uint256 quantityUsed,uint64 valueUsed)",
  "function investDebt(uint256 id,int24 floor,int24 ceiling,uint256 quantityMax,uint64 minShare,uint256 deadline) payable returns (uint256 proofKey,uint64 shareV,uint256 quantityUsed)",
  "function invest6909Debt(uint256 id,int24 floor,int24 ceiling,uint256 quantityMax,uint64 minShare,uint256 deadline) returns (uint256 proofKey,uint64 shareV,uint256 quantityUsed)",
  "function divest(uint256 id,int24 floor,int24 ceiling,uint64 burn,uint256 minQuantity,uint256 receiveGoodId,uint256 minReceiveAmount,uint256 deadline,address portal) returns (uint256 remainingQ,uint64 remainingV,uint256 convertedOut)",
  "function divest6909(uint256 id,int24 floor,int24 ceiling,uint64 burn,uint256 minQuantity,uint64 minValue,uint256 deadline,address portal) returns (uint256 remainingQ,uint64 remainingV)",
  "function divestDebt(uint256 id,int24 floor,int24 ceiling,uint64 burn,uint256 minQuantity,uint64 maxDebt,uint256 deadline,address portal) returns (uint256 remainingQ,uint64 debt)",
  "function divest6909Debt(uint256 id,int24 floor,int24 ceiling,uint64 burn,uint256 minQuantity,uint64 maxDebt,uint256 deadline,address portal) returns (uint256 remainingQ,uint64 debt)",
  "function divestAndRepay(uint256 id,int24 floor,int24 ceiling,uint64 burn,uint256 sellQuantity,uint256 minNetQuantity,int64 minNetValue,uint256 deadline,address portal) returns (uint256 netQuantity,uint64 debt,uint64 valueRaised)",
  "function collectFees(uint256 id,uint256 proofKey,address portal) returns (uint64)",
  "function deposit6909(uint256 id,uint256 amount) payable",
  "function withdraw6909(uint256 id,uint256 amount) payable",
]);

export const previewerAbi = parseAbi([
  "function market() view returns (address)",
  "function previewSell(uint256 id,uint256 quantity,uint32 maxCross,uint256 tradeInfo,address trader) view returns(uint64 valueOut,uint256 feeQ,uint256 gasEstimate)",
  "function previewBuy(uint256 id,uint256 valueIn,uint32 maxCross,uint256 tradeInfo,address trader) view returns(uint256 quantityOut,uint256 feeQ,uint256 executeFee,uint256 gasEstimate)",
  "function _previewSwap(uint256 tokenInId,uint256 tokenOutId,uint256 amountIn,uint32 maxCross,uint256 tradeInfo,address trader) view returns(uint256 amountOut,uint256 feeIn,uint256 feeOut,uint16 feeRateIn,uint16 feeRateOut,int256 tokeninhookFee,int256 tokenouthookFee,uint256 gasEstimate)",
  "function _previewSwapExactOutput(uint256 tokenInId,uint256 tokenOutId,uint256 amountOut,uint32 maxCross,uint256 tradeInfo,address trader) view returns(uint256 amountIn,uint256 feeIn,uint256 feeOut,uint16 feeRateIn,uint16 feeRateOut,int256 tokeninhookFee,int256 tokenouthookFee,uint256 gasEstimate)",
  "function previewInvest(uint256 id,int24 floor,int24 ceiling,uint256 quantityMax,uint256 budgetGoodId,uint256 budgetAmount,bool isDebt,address trader) view returns((bool valid,uint64 shareV,uint256 quantityUsed,uint64 valueUsed,uint64 valueSurplus,uint64 budgetValueOut,uint256 budgetFeeQ))",
  "function previewDivest(uint256 id,uint256 proofKey,uint64 burnShare,uint256 receiveGoodId,address trader) view returns ((bool valid,bool isDebt,uint256 tokenOut,uint256 tokenFeeQ,uint64 valueOut,uint256 convertedOut,uint256 convertFeeQ))",
  "function previewFeeSettlement(uint256 id,uint256 proofKey,uint64 burnShare) view returns (uint64 grossN,uint256 lpReceipts,bool settles)",
  "function previewProofFees(uint256 id,uint256 proofKey) view returns (uint64 pendingFee)",
]);

export const multiTokenAbi = parseAbi([
  "function balanceOf(address owner,uint256 id) view returns (uint256)",
  "function isApprovedForAll(address owner,address operator) view returns (bool)",
  "function setApprovalForAll(address operator,bool approved)",
  "function allowance(address owner,address spender,uint256 id) view returns (uint256)",
  "function isOperator(address owner,address spender) view returns (bool)",
  "function approve(address spender,uint256 id,uint256 amount) returns (bool)",
]);
