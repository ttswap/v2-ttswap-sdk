import { TTSwapError } from "../core/errors";

export const MIN_TIER = -367360;
export const MAX_TIER = 367360;
export const DEFAULT_ZONE_SIZE = 16;
export const Q128 = 1n << 128n;
export const MAX_INTERNAL = (1n << 64n) - 1n;
export const VALUE_DECIMALS = 6;

export function isValidZoneSize(zoneSize: number): boolean {
  if (!Number.isInteger(zoneSize) || zoneSize < 1 || zoneSize > 256) return false;
  return (zoneSize & (zoneSize - 1)) === 0;
}

export function isTierAligned(tier: number, zoneSize: number): boolean {
  if (!Number.isInteger(tier)) return false;
  if (!zoneSize || zoneSize <= 0) return true;
  return (tier & (zoneSize - 1)) === 0;
}

export function alignTier(
  tier: number,
  zoneSize: number,
  mode: "nearest" | "floor" | "ceil" = "nearest",
): number {
  if (!zoneSize || zoneSize <= 0) return tier;
  let result =
    mode === "floor"
      ? Math.floor(tier / zoneSize) * zoneSize
      : mode === "ceil"
        ? Math.ceil(tier / zoneSize) * zoneSize
        : Math.round(tier / zoneSize) * zoneSize;
  if (result < MIN_TIER) result = Math.ceil(MIN_TIER / zoneSize) * zoneSize;
  if (result > MAX_TIER) result = Math.floor(MAX_TIER / zoneSize) * zoneSize;
  return result;
}

/** Apply slippage tolerance in basis points (e.g., 50 = 0.5%). */
export function applySlippageMin(amount: bigint, slippageBps: number): bigint {
  if (!Number.isInteger(slippageBps) || slippageBps < 0 || slippageBps >= 10000) {
    throw new TTSwapError("INVALID_SLIPPAGE", `Slippage bps must be in [0, 9999], got ${slippageBps}`, {
      slippageBps,
    });
  }
  if (amount <= 0n) return 0n;
  const min = (amount * BigInt(10000 - slippageBps)) / 10000n;
  return min > 0n ? min : 1n;
}

export function applySlippageMax(amount: bigint, slippageBps: number): bigint {
  if (!Number.isInteger(slippageBps) || slippageBps < 0 || slippageBps >= 10000) {
    throw new TTSwapError("INVALID_SLIPPAGE", `Slippage bps must be in [0, 9999], got ${slippageBps}`, {
      slippageBps,
    });
  }
  if (amount <= 0n) return 0n;
  return (amount * BigInt(10000 + slippageBps) + 9999n) / 10000n;
}

export interface CommissionConfig {
  liquid: number;
  operator: number;
  gate: number;
  refer: number;
  customer: number;
  platform: number;
}

/** Matches v2-ttswap-core L_Commission.DEFAULT_COMMISSION (flat 6-way sum = 100%). */
export const DEFAULT_COMMISSION: CommissionConfig = {
  liquid: 70,
  operator: 2,
  gate: 10,
  refer: 8,
  customer: 8,
  platform: 2,
};

export interface AllocatedFeeShares {
  lpShare: bigint;
  opShare: bigint;
  gateShare: bigint;
  referShare: bigint;
  platformShare: bigint;
}

/** Flat 6-way commission split summing to 100%, with rounding dust routed to platformShare. */
export function allocateFee(
  config: CommissionConfig,
  profit: bigint,
  hasReferral: boolean,
  hasPortal = true,
): AllocatedFeeShares {
  if (profit <= 0n) {
    return { lpShare: 0n, opShare: 0n, gateShare: 0n, referShare: 0n, platformShare: 0n };
  }
  const liquidFee = (profit * BigInt(config.liquid)) / 100n;
  const opFee = (profit * BigInt(config.operator)) / 100n;
  const gateFee = (profit * BigInt(config.gate)) / 100n;
  const referFee = (profit * BigInt(config.refer)) / 100n;
  const custFee = (profit * BigInt(config.customer)) / 100n;
  const platformFee = profit - liquidFee - opFee - gateFee - referFee - custFee;

  if (hasReferral) {
    return {
      lpShare: liquidFee + custFee,
      opShare: opFee,
      gateShare: hasPortal ? gateFee : 0n,
      referShare: referFee,
      platformShare: platformFee + (hasPortal ? 0n : gateFee),
    };
  }
  return {
    lpShare: liquidFee,
    opShare: opFee,
    gateShare: hasPortal ? gateFee + referFee : 0n,
    referShare: 0n,
    platformShare: platformFee + custFee + (hasPortal ? 0n : gateFee + referFee),
  };
}

export interface DecodedProofKey {
  owner: `0x${string}`;
  floor: number;
  ceiling: number;
  isDebt: boolean;
}

function toSignedInt24(raw: number): number {
  return raw >= 0x800000 ? raw - 0x1000000 : raw;
}

export function decodeProofKey(proofKey: bigint): DecodedProofKey {
  const ownerHex = `0x${(proofKey >> 96n).toString(16).padStart(40, "0")}` as `0x${string}`;
  const tierB = toSignedInt24(Number((proofKey >> 64n) & 0xffffffn));
  const tierA = toSignedInt24(Number((proofKey >> 32n) & 0xffffffn));
  const isDebt = tierA > tierB;
  return {
    owner: ownerHex,
    floor: isDebt ? tierB : tierA,
    ceiling: isDebt ? tierA : tierB,
    isDebt,
  };
}

export function encodeProofKey(owner: `0x${string}`, floor: number, ceiling: number, isDebt = false): bigint {
  if (floor >= ceiling) {
    throw new TTSwapError("INVALID_RANGE", "floor must be strictly less than ceiling", { floor, ceiling });
  }
  const tierA = BigInt((isDebt ? ceiling : floor) & 0xffffff);
  const tierB = BigInt((isDebt ? floor : ceiling) & 0xffffff);
  return (BigInt(owner) << 96n) | (tierB << 64n) | (tierA << 32n);
}
