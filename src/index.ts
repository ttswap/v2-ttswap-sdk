import { createPublicClient, http, type Address, type PublicClient } from "viem";
import {
  CHAIN_DEPLOYMENTS,
  resolveContracts,
  type ContractAddresses,
} from "./core/contracts";
import {
  buildApprovalTx,
  buildMarketOperatorTx,
  readAssetAllowance,
  readAssetBalance,
  readMarketOperator,
  remoteTokenIconUrls,
  type AssetSpec,
  type TokenIconInput,
} from "./assets/index";
import {
  buildSwapTx,
  quoteSwap,
  type BuildSwapTxParams,
  type QuoteSwapParams,
} from "./swap/index";
import {
  buildDivestTx,
  buildCollectFeesTx,
  previewFeeSettlement,
  buildInvestTx,
  quoteDivest,
  quoteInvest,
  readPendingProofFees,
  type BuildDivestTxParams,
  type BuildInvestTxParams,
  type QuoteDivestParams,
  type QuoteInvestParams,
} from "./liquidity/index";
import { createIndexerClient, createOpenpriceClient } from "./data/index";

export * from "./core/index";
export * from "./math/index";
export * from "./assets/index";
export * from "./swap/index";
export * from "./liquidity/index";
export * from "./data/index";

export interface TTSwapClientConfig {
  chainId: number;
  rpcUrl?: string;
  publicClient?: PublicClient;
  contracts?: Partial<ContractAddresses>;
  indexerUrl?: string;
  openpriceUrl?: string;
  assetsDomain?: string;
}

export interface TTSwapClient {
  readonly chainId: number;
  readonly contracts: ContractAddresses;
  readonly publicClient: PublicClient;
  readonly indexer?: ReturnType<typeof createIndexerClient>;
  readonly openprice?: ReturnType<typeof createOpenpriceClient>;
  quoteSwap: (params: QuoteSwapParams) => ReturnType<typeof quoteSwap>;
  buildSwapTx: (params: BuildSwapTxParams) => ReturnType<typeof buildSwapTx>;
  quoteInvest: (params: QuoteInvestParams) => ReturnType<typeof quoteInvest>;
  buildInvestTx: (params: BuildInvestTxParams) => ReturnType<typeof buildInvestTx>;
  quoteDivest: (params: QuoteDivestParams) => ReturnType<typeof quoteDivest>;
  buildDivestTx: (params: BuildDivestTxParams) => ReturnType<typeof buildDivestTx>;
  buildCollectFeesTx: (params: Parameters<typeof buildCollectFeesTx>[1]) => ReturnType<typeof buildCollectFeesTx>;
  previewFeeSettlement: (params: Parameters<typeof previewFeeSettlement>[2]) => ReturnType<typeof previewFeeSettlement>;
  readPendingProofFees: (asset: AssetSpec, proofKey: bigint, blockNumber?: bigint) => Promise<bigint>;
  readBalance: (asset: AssetSpec, owner: Address, blockNumber?: bigint) => Promise<bigint>;
  readAllowance: (asset: AssetSpec, owner: Address, spender?: Address, blockNumber?: bigint) => Promise<bigint>;
  readMarketOperator: (owner: Address, operator?: Address, blockNumber?: bigint) => Promise<boolean>;
  buildApprovalTx: (asset: AssetSpec, amount: bigint, maxApproval?: boolean, spender?: Address) => ReturnType<typeof buildApprovalTx>;
  buildMarketOperatorTx: (approved?: boolean, operator?: Address) => ReturnType<typeof buildMarketOperatorTx>;
  getTokenIconUrls: (asset: Omit<TokenIconInput, "chainId"> & { chainId?: number }) => string[];
}

export function createTTSwapClient(config: TTSwapClientConfig): TTSwapClient {
  const contracts = resolveContracts(config.chainId, config.contracts);
  const rpcUrl = config.rpcUrl ?? CHAIN_DEPLOYMENTS[config.chainId]?.defaultRpcUrl;
  const publicClient =
    config.publicClient ??
    createPublicClient({
      transport: http(rpcUrl),
    });
  const assetsDomain = config.assetsDomain ?? "ttswap.io";

  const indexer = config.indexerUrl ? createIndexerClient({ endpoint: config.indexerUrl }) : undefined;
  const openprice = config.openpriceUrl ? createOpenpriceClient({ endpoint: config.openpriceUrl }) : undefined;

  return {
    chainId: config.chainId,
    contracts,
    publicClient,
    indexer,
    openprice,

    // Swap
    quoteSwap: (params: QuoteSwapParams) => quoteSwap(publicClient, contracts, params),
    buildSwapTx: (params: BuildSwapTxParams) => buildSwapTx(contracts, params),

    // Liquidity
    quoteInvest: (params: QuoteInvestParams) => quoteInvest(publicClient, contracts, params),
    buildInvestTx: (params: BuildInvestTxParams) => buildInvestTx(contracts, params),
    quoteDivest: (params: QuoteDivestParams) => quoteDivest(publicClient, contracts, params),
    buildDivestTx: (params: BuildDivestTxParams) => buildDivestTx(contracts, params),
    buildCollectFeesTx: params => buildCollectFeesTx(contracts, params),
    previewFeeSettlement: params => previewFeeSettlement(publicClient, contracts, params),
    readPendingProofFees: (asset: AssetSpec, proofKey: bigint, blockNumber?: bigint) =>
      readPendingProofFees(publicClient, contracts, asset, proofKey, blockNumber),

    // Assets & Approvals
    readBalance: (asset: AssetSpec, owner: Address, blockNumber?: bigint) =>
      readAssetBalance(publicClient, asset, owner, contracts.market, blockNumber),
    readAllowance: (asset: AssetSpec, owner: Address, spender: Address = contracts.gateway, blockNumber?: bigint) =>
      readAssetAllowance(publicClient, asset, owner, spender, blockNumber),
    readMarketOperator: (owner: Address, operator: Address = contracts.gateway, blockNumber?: bigint) =>
      readMarketOperator(publicClient, contracts.market, owner, operator, blockNumber),
    buildApprovalTx: (asset: AssetSpec, amount: bigint, maxApproval = false, spender: Address = contracts.gateway) =>
      buildApprovalTx(asset, spender, amount, maxApproval),
    buildMarketOperatorTx: (approved = true, operator: Address = contracts.gateway) =>
      buildMarketOperatorTx(contracts.market, operator, approved),
    getTokenIconUrls: (asset: Omit<TokenIconInput, "chainId"> & { chainId?: number }) =>
      remoteTokenIconUrls({ ...asset, chainId: asset.chainId ?? config.chainId }, assetsDomain, config.chainId),
  };
}
