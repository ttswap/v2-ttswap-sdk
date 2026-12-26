import { encodePacked, zeroAddress, type Address, type Hex } from "viem";
import { ETH_ADDRESS, isNativeEthAddress } from "./contracts";

/**
 * 14 selector-less compact calldata opcodes matching `L_GatewayCodec.sol`.
 * Every payload length satisfies `L % 32 != 4` so it is disjoint from 4-byte Solidity ABI selectors.
 */
export const GATEWAY_OP = {
  SWAP: 0x01,
  SWAP_TO: 0x02,
  SWAP_6909: 0x03,
  INVEST: 0x04,
  DIVEST: 0x05,
  INVEST_6909: 0x06,
  DIVEST_6909: 0x07,
  DIVEST_REPAY: 0x08,
  SELL_VALUE: 0x09,
  BUY_VALUE: 0x0a,
  DEPOSIT_6909: 0x0b,
  WITHDRAW_6909: 0x0c,
  INVEST_DEBT: 0x0d,
  DIVEST_DEBT: 0x0e,
} as const;

export const MAX_UINT32 = (1n << 32n) - 1n;
export const MAX_UINT64 = (1n << 64n) - 1n;
export const MAX_UINT128 = (1n << 128n) - 1n;
export const MIN_INT24 = -(1 << 23);
export const MAX_INT24 = (1 << 23) - 1;
export const MIN_INT64 = -(1n << 63n);
export const MAX_INT64 = (1n << 63n) - 1n;

export interface CompactAssetLike {
  address: Address;
  ercType?: number;
  version?: number;
  uid?: bigint;
  isNative?: boolean;
}

const fitsUint128 = (v: bigint) => v >= 0n && v <= MAX_UINT128;
const fitsUint64 = (v: bigint) => v >= 0n && v <= MAX_UINT64;
const fitsNonZeroUint32 = (v: bigint) => v > 0n && v <= MAX_UINT32;
const fitsInt24 = (v: number) => Number.isInteger(v) && v >= MIN_INT24 && v <= MAX_INT24;
const fitsInt64 = (v: bigint) => v >= MIN_INT64 && v <= MAX_INT64;

/** Standard ERC-20 and EIP-7528 native ETH only (`version == 0, ercType == 1, uid == 0`). */
export function compactTokenAddress(asset: CompactAssetLike): Address | null {
  if ((asset.ercType ?? 1) !== 1 || (asset.version ?? 0) !== 0 || (asset.uid ?? 0n) !== 0n) {
    return null;
  }
  return asset.isNative || isNativeEthAddress(asset.address) ? ETH_ADDRESS : asset.address;
}

export function encodeCompactSwap(
  tokenIn: Address,
  tokenOut: Address,
  amountIn: bigint,
  minAmountOut: bigint,
): Hex | null {
  if (!fitsUint128(amountIn) || !fitsUint128(minAmountOut)) return null;
  return encodePacked(
    ["uint8", "address", "address", "uint128", "uint128"],
    [GATEWAY_OP.SWAP, tokenIn, tokenOut, amountIn, minAmountOut],
  );
}

export function encodeCompactSwapTo(
  tokenIn: Address,
  tokenOut: Address,
  amountIn: bigint,
  minAmountOut: bigint,
  recipient: Address,
): Hex | null {
  if (!fitsUint128(amountIn) || !fitsUint128(minAmountOut)) return null;
  return encodePacked(
    ["uint8", "address", "address", "uint128", "uint128", "address"],
    [GATEWAY_OP.SWAP_TO, tokenIn, tokenOut, amountIn, minAmountOut, recipient],
  );
}

export function encodeCompactSwap6909(
  tokenIn: Address,
  tokenOut: Address,
  amountIn: bigint,
  minAmountOut: bigint,
): Hex | null {
  if (!fitsUint128(amountIn) || !fitsUint128(minAmountOut)) return null;
  return encodePacked(
    ["uint8", "address", "address", "uint128", "uint128"],
    [GATEWAY_OP.SWAP_6909, tokenIn, tokenOut, amountIn, minAmountOut],
  );
}

export function encodeCompactSellForValueReceipt(
  token: Address,
  amountIn: bigint,
  minValOut: bigint,
): Hex | null {
  if (!fitsUint128(amountIn) || !fitsUint64(minValOut)) return null;
  return encodePacked(
    ["uint8", "address", "uint128", "uint64"],
    [GATEWAY_OP.SELL_VALUE, token, amountIn, minValOut],
  );
}

export function encodeCompactBuyWithValueReceipt(
  token: Address,
  valueIn: bigint,
  minAmountOut: bigint,
): Hex | null {
  if (!fitsUint64(valueIn) || !fitsUint128(minAmountOut)) return null;
  return encodePacked(
    ["uint8", "address", "uint64", "uint128"],
    [GATEWAY_OP.BUY_VALUE, token, valueIn, minAmountOut],
  );
}

export function encodeCompactInvest(
  token: Address,
  floor: number,
  ceiling: number,
  quantityMax: bigint,
  valueMax: bigint,
  minShare: bigint,
  deadline: bigint,
  useReceipt6909 = false,
): Hex | null {
  if (
    !fitsInt24(floor) ||
    !fitsInt24(ceiling) ||
    floor >= ceiling ||
    !fitsUint128(quantityMax) ||
    !fitsUint64(valueMax) ||
    !fitsUint64(minShare) ||
    !fitsNonZeroUint32(deadline)
  ) {
    return null;
  }
  return encodePacked(
    ["uint8", "address", "int24", "int24", "uint128", "uint64", "uint64", "uint32"],
    [
      useReceipt6909 ? GATEWAY_OP.INVEST_6909 : GATEWAY_OP.INVEST,
      token,
      floor,
      ceiling,
      quantityMax,
      valueMax,
      minShare,
      Number(deadline),
    ],
  );
}

export function encodeCompactInvestDebt(
  token: Address,
  floor: number,
  ceiling: number,
  quantityMax: bigint,
  minShare: bigint,
  deadline: bigint,
): Hex | null {
  if (
    !fitsInt24(floor) ||
    !fitsInt24(ceiling) ||
    floor >= ceiling ||
    !fitsUint128(quantityMax) ||
    !fitsUint64(minShare) ||
    !fitsNonZeroUint32(deadline)
  ) {
    return null;
  }
  return encodePacked(
    ["uint8", "address", "int24", "int24", "uint128", "uint64", "uint32"],
    [GATEWAY_OP.INVEST_DEBT, token, floor, ceiling, quantityMax, minShare, Number(deadline)],
  );
}

export function encodeCompactDivest(
  token: Address,
  floor: number,
  ceiling: number,
  burn: bigint,
  minQuantity: bigint,
  minValue: bigint,
  deadline: bigint,
  useReceipt6909 = false,
  portal: Address = zeroAddress,
): Hex | null {
  if (
    !fitsInt24(floor) ||
    !fitsInt24(ceiling) ||
    floor >= ceiling ||
    !fitsUint64(burn) ||
    !fitsUint128(minQuantity) ||
    !fitsUint64(minValue) ||
    !fitsNonZeroUint32(deadline)
  ) {
    return null;
  }
  return encodePacked(
    ["uint8", "address", "int24", "int24", "uint64", "uint128", "uint64", "uint32", "address"],
    [
      useReceipt6909 ? GATEWAY_OP.DIVEST_6909 : GATEWAY_OP.DIVEST,
      token,
      floor,
      ceiling,
      burn,
      minQuantity,
      minValue,
      Number(deadline),
      portal,
    ],
  );
}

export function encodeCompactDivestDebt(
  token: Address,
  floor: number,
  ceiling: number,
  burn: bigint,
  minQuantity: bigint,
  maxDebt: bigint,
  deadline: bigint,
  portal: Address = zeroAddress,
): Hex | null {
  if (
    !fitsInt24(floor) ||
    !fitsInt24(ceiling) ||
    floor >= ceiling ||
    !fitsUint64(burn) ||
    !fitsUint128(minQuantity) ||
    !fitsUint64(maxDebt) ||
    !fitsNonZeroUint32(deadline)
  ) {
    return null;
  }
  return encodePacked(
    ["uint8", "address", "int24", "int24", "uint64", "uint128", "uint64", "uint32", "address"],
    [GATEWAY_OP.DIVEST_DEBT, token, floor, ceiling, burn, minQuantity, maxDebt, Number(deadline), portal],
  );
}

export function encodeCompactDivestAndRepay(
  token: Address,
  floor: number,
  ceiling: number,
  burn: bigint,
  sellQuantity: bigint,
  minNetQuantity: bigint,
  minNetValue: bigint,
  deadline: bigint,
  portal: Address = zeroAddress,
): Hex | null {
  if (
    !fitsInt24(floor) ||
    !fitsInt24(ceiling) ||
    floor >= ceiling ||
    !fitsUint64(burn) ||
    !fitsUint128(sellQuantity) ||
    !fitsUint128(minNetQuantity) ||
    !fitsInt64(minNetValue) ||
    !fitsNonZeroUint32(deadline)
  ) {
    return null;
  }
  return encodePacked(
    ["uint8", "address", "int24", "int24", "uint64", "uint128", "uint128", "int64", "uint32", "address"],
    [
      GATEWAY_OP.DIVEST_REPAY,
      token,
      floor,
      ceiling,
      burn,
      sellQuantity,
      minNetQuantity,
      minNetValue,
      Number(deadline),
      portal,
    ],
  );
}

export function encodeCompactReceiptTransfer(
  op: typeof GATEWAY_OP.DEPOSIT_6909 | typeof GATEWAY_OP.WITHDRAW_6909,
  tokenOrZero: Address,
  amount: bigint,
): Hex | null {
  if (!fitsUint128(amount)) return null;
  return encodePacked(["uint8", "address", "uint128"], [op, tokenOrZero, amount]);
}

export function encodeCompactDeposit6909(token: Address, amount: bigint): Hex | null {
  return encodeCompactReceiptTransfer(GATEWAY_OP.DEPOSIT_6909, token, amount);
}

export function encodeCompactWithdraw6909(token: Address, amount: bigint): Hex | null {
  return encodeCompactReceiptTransfer(GATEWAY_OP.WITHDRAW_6909, token, amount);
}

export const COMPACT_VALUE_ADDRESS: Address = zeroAddress;
export const VALUE_RECEIPT_COMPACT_ADDRESS = zeroAddress;
