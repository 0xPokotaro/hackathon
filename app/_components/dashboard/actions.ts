"use server";

/**
 * ダッシュボードから呼ぶ Server Action。
 * seed はブラウザの localStorage にあり、署名が必要な操作では引数で受け取る(Testnet 専用)。
 */
import {
  AccountSetAsfFlags,
  type Client,
  dropsToXrp,
  LedgerEntry,
  rippleTimeToUnixTime,
  unixTimeToRippleTime,
  Wallet,
} from "xrpl";
import { withTestnetClient } from "@/lib/xrpl/client";
import { submitTx } from "@/lib/xrpl/submit";
import {
  TOKEN_CODE,
  TOKEN_CURRENCY_HEX,
  TRUST_LIMIT,
  tokenAmount,
} from "@/lib/xrpl/token";
import type {
  AccountState,
  ActionResult,
  DashboardData,
  EscrowRecord,
  StoredWallet,
  WalletRole,
} from "./types";

async function run<T>(
  label: string,
  fn: () => Promise<T>,
): Promise<ActionResult<T>> {
  try {
    return { ok: true, data: await fn() };
  } catch (error) {
    console.error(`${label} failed`, error);
    const message = error instanceof Error ? error.message : String(error);
    return { ok: false, error: `${label}に失敗しました: ${message}` };
  }
}

/** 発行者アカウントに、DefaultRipple とトークン Escrow の許可を設定する。 */
async function configureIssuer(client: Client, issuer: Wallet) {
  await submitTx(client, issuer, {
    TransactionType: "AccountSet",
    Account: issuer.address,
    SetFlag: AccountSetAsfFlags.asfDefaultRipple,
  });
  await submitTx(client, issuer, {
    TransactionType: "AccountSet",
    Account: issuer.address,
    SetFlag: AccountSetAsfFlags.asfAllowTrustLineLocking,
  });
}

async function getTokenBalance(
  client: Client,
  address: string,
  issuer: string,
): Promise<string | null> {
  const res = await client.request({
    command: "account_lines",
    account: address,
    peer: issuer,
    ledger_index: "validated",
  });
  const line = res.result.lines.find((l) => l.currency === TOKEN_CURRENCY_HEX);
  return line ? line.balance : null;
}

async function ensureTrustLine(client: Client, holder: Wallet, issuer: string) {
  if ((await getTokenBalance(client, holder.address, issuer)) !== null) return;
  await submitTx(client, holder, {
    TransactionType: "TrustSet",
    Account: holder.address,
    LimitAmount: tokenAmount(issuer, TRUST_LIMIT),
  });
}

/**
 * ウォレットを生成して Testnet フォーセットから XRP を受け取る。
 * 発行者なら Escrow 用のフラグも設定し、発行者が分かっていればトラストラインも張る。
 */
export async function createWallet(input: {
  role: WalletRole;
  issuer: string | null;
}): Promise<ActionResult<StoredWallet>> {
  return run("ウォレットの生成", () =>
    withTestnetClient(async (client) => {
      const { wallet } = await client.fundWallet();
      if (!wallet.seed) throw new Error("seed を取得できませんでした。");
      if (input.role === "issuer") {
        await configureIssuer(client, wallet);
      } else if (input.issuer) {
        await ensureTrustLine(client, wallet, input.issuer);
      }
      return {
        address: wallet.address,
        seed: wallet.seed,
        role: input.role,
        createdAt: new Date().toISOString(),
      };
    }),
  );
}

/** 既存の発行者にフラグを設定し直す。 */
export async function setupIssuer(input: {
  issuerSeed: string;
}): Promise<ActionResult<null>> {
  return run("発行者の設定", () =>
    withTestnetClient(async (client) => {
      await configureIssuer(client, Wallet.fromSeed(input.issuerSeed));
      return null;
    }),
  );
}

/** 保有者のトラストラインを張る。 */
export async function setTrustLine(input: {
  holderSeed: string;
  issuer: string;
}): Promise<ActionResult<null>> {
  return run("トラストラインの設定", () =>
    withTestnetClient(async (client) => {
      await ensureTrustLine(
        client,
        Wallet.fromSeed(input.holderSeed),
        input.issuer,
      );
      return null;
    }),
  );
}

/** 発行者から保有者へトークンを発行する(トラストラインが無ければ先に張る)。 */
export async function issueToken(input: {
  issuerSeed: string;
  holderSeed: string;
  value: string;
}): Promise<ActionResult<string>> {
  return run(`${TOKEN_CODE} の発行`, () =>
    withTestnetClient(async (client) => {
      const issuer = Wallet.fromSeed(input.issuerSeed);
      const holder = Wallet.fromSeed(input.holderSeed);
      await ensureTrustLine(client, holder, issuer.address);
      return submitTx(client, issuer, {
        TransactionType: "Payment",
        Account: issuer.address,
        Destination: holder.address,
        Amount: tokenAmount(issuer.address, input.value),
      });
    }),
  );
}

/**
 * トークンを Escrow に入れて配分する。
 * FinishAfter 以降に受益者へ給付でき、CancelAfter を過ぎると寄付者へ返還できる。
 * 時刻は送信直前に決める(過去の時刻だと tecNO_PERMISSION になる)。
 */
export async function createEscrow(input: {
  donorSeed: string;
  destination: string;
  issuer: string;
  value: string;
  finishAfterSec: number;
  cancelAfterSec: number;
}): Promise<ActionResult<string>> {
  return run("Escrow の作成", async () => {
    const value = Number(input.value);
    if (!Number.isFinite(value) || value <= 0) {
      throw new Error("金額は 0 より大きい数で指定してください。");
    }
    // 送信からレジャー確定まで数秒かかるので、受取開始は最低 15 秒後にする
    const finishAfterSec = Math.max(input.finishAfterSec, 15);
    if (input.cancelAfterSec <= finishAfterSec) {
      throw new Error("期限は受取開始より後にしてください。");
    }
    return withTestnetClient(async (client) => {
      const donor = Wallet.fromSeed(input.donorSeed);
      const now = unixTimeToRippleTime(Date.now());
      return submitTx(client, donor, {
        TransactionType: "EscrowCreate",
        Account: donor.address,
        Destination: input.destination,
        Amount: tokenAmount(input.issuer, input.value),
        FinishAfter: now + finishAfterSec,
        CancelAfter: now + input.cancelAfterSec,
      });
    });
  });
}

/** 受取可能になった Escrow を受益者へ給付する。 */
export async function finishEscrow(input: {
  seed: string;
  owner: string;
  sequence: number;
}): Promise<ActionResult<string>> {
  return run("給付", () =>
    withTestnetClient((client) => {
      const wallet = Wallet.fromSeed(input.seed);
      return submitTx(client, wallet, {
        TransactionType: "EscrowFinish",
        Account: wallet.address,
        Owner: input.owner,
        OfferSequence: input.sequence,
      });
    }),
  );
}

/** 期限切れの Escrow を寄付者へ返還する。 */
export async function cancelEscrow(input: {
  seed: string;
  owner: string;
  sequence: number;
}): Promise<ActionResult<string>> {
  return run("返還", () =>
    withTestnetClient((client) => {
      const wallet = Wallet.fromSeed(input.seed);
      return submitTx(client, wallet, {
        TransactionType: "EscrowCancel",
        Account: wallet.address,
        Owner: input.owner,
        OfferSequence: input.sequence,
      });
    }),
  );
}

async function getAccountState(
  client: Client,
  address: string,
  issuer: string | null,
): Promise<AccountState> {
  try {
    const info = await client.request({
      command: "account_info",
      account: address,
      ledger_index: "validated",
    });
    const token =
      issuer && issuer !== address
        ? await getTokenBalance(client, address, issuer)
        : null;
    return {
      address,
      exists: true,
      xrp: String(dropsToXrp(info.result.account_data.Balance)),
      token,
      allowTrustLineLocking:
        (info.result.account_data.Flags &
          LedgerEntry.AccountRootFlags.lsfAllowTrustLineLocking) !==
        0,
    };
  } catch {
    // Testnet のリセットなどでアカウントが消えている場合
    return {
      address,
      exists: false,
      xrp: "0",
      token: null,
      allowTrustLineLocking: false,
    };
  }
}

type RawTx = {
  hash?: string;
  close_time_iso?: string;
  tx_json?: Record<string, unknown>;
  meta?: unknown;
};

function isSuccess(meta: unknown) {
  return (
    typeof meta === "object" &&
    meta !== null &&
    (meta as { TransactionResult?: string }).TransactionResult === "tesSUCCESS"
  );
}

function parseAmount(amount: unknown): { value: string; currency: string } {
  if (typeof amount === "string") {
    return { value: String(dropsToXrp(amount)), currency: "XRP" };
  }
  const a = amount as { value?: string; currency?: string };
  return {
    value: a.value ?? "0",
    currency:
      a.currency === TOKEN_CURRENCY_HEX ? TOKEN_CODE : (a.currency ?? "?"),
  };
}

/** アカウントの取引履歴を新しい順に取る(最大 1,000 件)。 */
async function getAccountTxs(client: Client, address: string) {
  const txs: RawTx[] = [];
  let marker: unknown;
  for (let page = 0; page < 5; page++) {
    const res = await client.request({
      command: "account_tx",
      account: address,
      limit: 200,
      ...(marker ? { marker } : {}),
    });
    txs.push(...(res.result.transactions as RawTx[]));
    marker = res.result.marker;
    if (!marker) break;
  }
  return txs;
}

/**
 * Escrow 所有者(寄付者)の取引履歴から Escrow を組み立てる。
 * 受益者が送った EscrowFinish も、所有者のアカウントを変更するので所有者の履歴に載る。
 */
async function getEscrows(
  client: Client,
  owner: string,
): Promise<EscrowRecord[]> {
  const txs = (await getAccountTxs(client, owner)).filter((t) =>
    isSuccess(t.meta),
  );
  const closes = new Map<
    number,
    { kind: "finished" | "cancelled"; tx: RawTx }
  >();
  for (const t of txs) {
    const j = t.tx_json ?? {};
    if (
      (j.TransactionType === "EscrowFinish" ||
        j.TransactionType === "EscrowCancel") &&
      j.Owner === owner
    ) {
      closes.set(Number(j.OfferSequence), {
        kind: j.TransactionType === "EscrowFinish" ? "finished" : "cancelled",
        tx: t,
      });
    }
  }

  const escrows: EscrowRecord[] = [];
  for (const t of txs) {
    const j = t.tx_json ?? {};
    if (j.TransactionType !== "EscrowCreate" || j.Account !== owner) continue;
    const sequence = Number(j.TicketSequence ?? j.Sequence);
    const close = closes.get(sequence);
    const { value, currency } = parseAmount(j.Amount);
    escrows.push({
      owner,
      sequence,
      destination: String(j.Destination),
      value,
      currency,
      finishAfter:
        typeof j.FinishAfter === "number"
          ? rippleTimeToUnixTime(j.FinishAfter)
          : null,
      cancelAfter:
        typeof j.CancelAfter === "number"
          ? rippleTimeToUnixTime(j.CancelAfter)
          : null,
      createdAt: t.close_time_iso ?? "",
      createHash: t.hash ?? "",
      outcome: close?.kind ?? "active",
      closedAt: close?.tx.close_time_iso ?? null,
      closeHash: close?.tx.hash ?? null,
    });
  }
  return escrows;
}

/** ダッシュボードに出す残高と Escrow をまとめてチェーンから読む。 */
export async function fetchDashboard(input: {
  addresses: string[];
  issuer: string | null;
  escrowOwners: string[];
}): Promise<ActionResult<DashboardData>> {
  return run("チェーンの読み込み", () =>
    withTestnetClient(async (client) => {
      const accounts = await Promise.all(
        input.addresses.map((a) => getAccountState(client, a, input.issuer)),
      );
      const existing = new Set(
        accounts.filter((a) => a.exists).map((a) => a.address),
      );
      const escrows = (
        await Promise.all(
          input.escrowOwners
            .filter((o) => existing.has(o))
            .map((o) => getEscrows(client, o)),
        )
      )
        .flat()
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      return { accounts, escrows };
    }),
  );
}
