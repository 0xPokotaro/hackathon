import type { Client, SubmittableTransaction, Wallet } from "xrpl";

/** よく出るエラーコードを日本語にする。 */
const RESULT_MESSAGES: Record<string, string> = {
  tecNO_PERMISSION:
    "実行できる時刻になっていないか、期限を過ぎています(Escrow の時刻条件)。",
  tecNO_LINE: "トラストラインがありません。",
  tecNO_LINE_INSUF_RESERVE: "XRP の準備金が足りずトラストラインを作れません。",
  tecUNFUNDED_PAYMENT: "残高が足りません。",
  tecINSUFFICIENT_FUNDS: "残高が足りません。",
  tecUNFUNDED: "残高が足りません。",
  tecNO_TARGET: "対象の Escrow が見つかりません(処理済みの可能性があります)。",
  tecNO_DST: "送り先のアカウントが存在しません。",
  tecDUPLICATE: "同じ資格がすでにあります。",
  tecNO_ENTRY: "対象の資格が見つかりません。",
  tecEXPIRED: "期限切れです。",
  tecPATH_DRY: "送金経路がありません(トラストラインを確認してください)。",
};

export class TxFailedError extends Error {
  constructor(
    readonly code: string,
    readonly hash: string,
  ) {
    super(RESULT_MESSAGES[code] ? `${RESULT_MESSAGES[code]}(${code})` : code);
  }
}

/** 署名・送信して検証済みになるまで待つ。tesSUCCESS 以外は例外にする。 */
export async function submitTx(
  client: Client,
  wallet: Wallet,
  tx: SubmittableTransaction,
): Promise<string> {
  const res = await client.submitAndWait(tx, { autofill: true, wallet });
  const meta = res.result.meta;
  const code =
    typeof meta === "object" && meta !== null
      ? meta.TransactionResult
      : "unknown";
  if (code !== "tesSUCCESS") throw new TxFailedError(code, res.result.hash);
  return res.result.hash;
}
