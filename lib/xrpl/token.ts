/**
 * デモ用に自前で発行する RLUSD 相当のテストトークン。
 * クライアントコンポーネントからも読むので、xrpl パッケージは import しない。
 */
export const TOKEN_CODE = "RLUSD";

/** 3文字を超える通貨コードは 40 桁の 16 進で表す。 */
export const TOKEN_CURRENCY_HEX = Array.from(
  new TextEncoder().encode(TOKEN_CODE),
  (b) => b.toString(16).padStart(2, "0"),
)
  .join("")
  .padEnd(40, "0")
  .toUpperCase();

/** トラストラインの上限。実質無制限として扱う。 */
export const TRUST_LIMIT = "1000000000";

export function tokenAmount(issuer: string, value: string) {
  return { currency: TOKEN_CURRENCY_HEX, issuer, value };
}
