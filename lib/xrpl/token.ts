import { convertStringToHex } from "xrpl";

/**
 * デモ用に自前で発行する RLUSD 相当のテストトークン。
 * 3文字を超える通貨コードは 40 桁の 16 進で表す必要がある。
 */
export const TOKEN_CODE = "RLUSD";
export const TOKEN_CURRENCY_HEX = convertStringToHex(TOKEN_CODE)
  .padEnd(40, "0")
  .toUpperCase();

/** トラストラインの上限。実質無制限として扱う。 */
export const TRUST_LIMIT = "1000000000";

export function tokenAmount(issuer: string, value: string) {
  return { currency: TOKEN_CURRENCY_HEX, issuer, value };
}
