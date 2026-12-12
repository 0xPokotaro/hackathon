"use server";

/**
 * ダッシュボードから呼ぶ Server Action。
 * seed はブラウザの localStorage にあり、署名が必要な操作では引数で受け取る(Testnet 専用)。
 */
import { createHash } from "node:crypto";
import {
  AccountSetAsfFlags,
  type Client,
  convertHexToString,
  convertStringToHex,
  dropsToXrp,
  LedgerEntry,
  rippleTimeToUnixTime,
  unixTimeToRippleTime,
  Wallet,
} from "xrpl";
import {
  type CredentialInfo,
  checkEligibility,
  disasterCredential,
  isCredentialValid,
  KYC_CREDENTIAL,
  KYC_VALID_DAYS,
} from "@/lib/credentials";
import { zoneSeverity } from "@/lib/damage-oracle";
import { type Disaster, findDisaster } from "@/lib/disasters";
import {
  DONOR_PROGRAMS,
  type DonorProgramId,
  isDonorProgram,
  programRule,
} from "@/lib/donor-programs";
import type { MockIdentity } from "@/lib/mock-identity";
import {
  allocatedAmount,
  describeEntitlement,
  isRepeatHousehold,
  type PayoutQuote,
  quotePayout,
  roundAmount,
} from "@/lib/payout-rules";
import {
  describeCondition,
  OUTCOME_LABELS,
  sameCondition,
  targetHourProblem,
} from "@/lib/weather-market";
import { readDetermination } from "@/lib/weather-market-server";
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
  PayoutBasis,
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
  /** 寄付者の種類(寄付者のときだけ) */
  program?: DonorProgramId;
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
        ...(input.role === "donor" && input.program
          ? { program: input.program }
          : {}),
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
 *
 * 金額は寄付者の種類ごとの給付ルール(lib/donor-programs.ts)で検証する。受給資格の被害区分と、
 * 繰り返し被災かどうかをチェーンから読み、この世帯に同じ種類の寄付者が配分済みの額を
 * 引いた残りを超える配分は受け付けない。寄付者の種類と給付額の根拠は Memo に記録する。
 */
export async function createEscrow(input: {
  donorSeed: string;
  /** 寄付者の種類(国・県・NGO) */
  program: DonorProgramId;
  destination: string;
  issuer: string;
  value: string;
  finishAfterSec: number;
  cancelAfterSec: number;
  disasterId: string;
  /** 寄付者が信頼する KYC 機関と自治体。Escrow の Memo に記録し、給付時もこれで判定する。 */
  kycIssuer: string;
  municipality: string;
}): Promise<ActionResult<string>> {
  return run("Escrow の作成", async () => {
    const value = Number(input.value);
    if (!Number.isFinite(value) || value <= 0) {
      throw new Error("金額は 0 より大きい数で指定してください。");
    }
    if (
      !Number.isFinite(input.finishAfterSec) ||
      !Number.isFinite(input.cancelAfterSec)
    ) {
      throw new Error("受取開始と期限は秒数で指定してください。");
    }
    const disaster = findDisaster(input.disasterId);
    if (!disaster) throw new Error("災害が見つかりません。");
    if (!isDonorProgram(input.program)) {
      throw new Error("寄付者の種類が正しくありません。");
    }
    const programLabel = DONOR_PROGRAMS[input.program].label;
    // 送信からレジャー確定まで数秒かかるので、受取開始は最低 15 秒後にする
    const finishAfterSec = Math.max(input.finishAfterSec, 15);
    if (input.cancelAfterSec <= finishAfterSec) {
      throw new Error("期限は受取開始より後にしてください。");
    }
    return withTestnetClient(async (client) => {
      const quote = await quoteForBeneficiary(client, {
        disaster,
        program: input.program,
        destination: input.destination,
        kycIssuer: input.kycIssuer,
        municipality: input.municipality,
        tokenIssuer: input.issuer,
      });
      if (quote.amount <= 0) {
        throw new Error(
          `この世帯は${programLabel}のルールでは対象外です(${DONOR_PROGRAMS[input.program].description})。`,
        );
      }
      if (quote.remaining <= 0) {
        throw new Error(
          `この世帯への${programLabel}からの配分は上限に達しています(給付額 ${quote.amount}、配分済み ${quote.allocated})。`,
        );
      }
      if (roundAmount(value) > quote.remaining) {
        throw new Error(
          `金額が${programLabel}の給付ルールを超えています。この世帯に配分できるのはあと ${quote.remaining} です(${describeEntitlement(quote)}、配分済み ${quote.allocated})。`,
        );
      }
      const donor = Wallet.fromSeed(input.donorSeed);
      const now = unixTimeToRippleTime(Date.now());
      return submitTx(client, donor, {
        TransactionType: "EscrowCreate",
        Account: donor.address,
        Destination: input.destination,
        Amount: tokenAmount(input.issuer, input.value),
        FinishAfter: now + finishAfterSec,
        CancelAfter: now + input.cancelAfterSec,
        // どの災害の配分で、どの発行者の資格を求めるかをオンチェーンに残す
        Memos: [
          {
            Memo: {
              MemoType: toHex(POLICY_MEMO_TYPE),
              MemoData: toHex(
                JSON.stringify({
                  disaster: input.disasterId,
                  program: input.program,
                  kyc: input.kycIssuer,
                  municipality: input.municipality,
                  payout: {
                    severity: quote.severity,
                    repeat: quote.repeat,
                    entitlement: quote.amount,
                  },
                } satisfies PolicyMemo),
              ),
            },
          },
        ],
      });
    });
  });
}

/**
 * 受取可能になった Escrow を受益者へ給付する。
 * 給付の直前に、受益者と給付条件(災害・KYC 機関・自治体)をチェーン上の Escrow から読み直し、
 * 受給資格がまだ有効かを確かめる。呼び出し側から条件は受け取らない。
 */
export async function finishEscrow(input: {
  seed: string;
  owner: string;
  sequence: number;
}): Promise<ActionResult<string>> {
  return run("給付", () =>
    withTestnetClient(async (client) => {
      const { destination, policy } = await readEscrowFromLedger(
        client,
        input.owner,
        input.sequence,
      );
      if (policy) {
        await requireEligible(client, {
          subject: destination,
          kycIssuer: policy.kycIssuer,
          municipality: policy.municipality,
          disasterId: policy.disasterId,
        });
      }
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
  } catch (error) {
    // アカウントが無いとき(Testnet のリセットなど)だけ「存在しない」とする。
    // 通信エラーなどは上に投げ、古い表示を残す
    if (rippledErrorCode(error) !== "actNotFound") throw error;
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

function parseAmount(amount: unknown): {
  value: string;
  currency: string;
  issuer: string | null;
} {
  if (typeof amount === "string") {
    return { value: String(dropsToXrp(amount)), currency: "XRP", issuer: null };
  }
  const a = amount as { value?: string; currency?: string; issuer?: string };
  return {
    value: a.value ?? "0",
    currency:
      a.currency === TOKEN_CURRENCY_HEX ? TOKEN_CODE : (a.currency ?? "?"),
    issuer: a.issuer ?? null,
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

function escrowKey(owner: string, sequence: number) {
  return `${owner}:${sequence}`;
}

/**
 * アカウントの取引履歴から、そのアカウントが作った Escrow と、そのアカウント宛ての Escrow を組み立てる。
 * Escrow の作成・給付・返還は、所有者と受け取り先の両方のアカウントに影響するので、どちらの履歴にも載る。
 */
async function getEscrows(
  client: Client,
  account: string,
): Promise<EscrowRecord[]> {
  const txs = (await getAccountTxs(client, account)).filter((t) =>
    isSuccess(t.meta),
  );
  const closes = new Map<
    string,
    { kind: "finished" | "cancelled"; tx: RawTx }
  >();
  for (const t of txs) {
    const j = t.tx_json ?? {};
    if (
      j.TransactionType === "EscrowFinish" ||
      j.TransactionType === "EscrowCancel"
    ) {
      closes.set(escrowKey(String(j.Owner), Number(j.OfferSequence)), {
        kind: j.TransactionType === "EscrowFinish" ? "finished" : "cancelled",
        tx: t,
      });
    }
  }

  const escrows: EscrowRecord[] = [];
  for (const t of txs) {
    const j = t.tx_json ?? {};
    if (j.TransactionType !== "EscrowCreate") continue;
    if (j.Account !== account && j.Destination !== account) continue;
    const owner = String(j.Account);
    const sequence = Number(j.TicketSequence ?? j.Sequence);
    const close = closes.get(escrowKey(owner, sequence));
    const { value, currency, issuer } = parseAmount(j.Amount);
    escrows.push({
      owner,
      sequence,
      destination: String(j.Destination),
      value,
      currency,
      tokenIssuer: issuer,
      ...policyFields(readEscrowPolicy(j.Memos)),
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
  /** この一覧のアカウントが作った Escrow と、宛てられた Escrow を読む */
  escrowAccounts: string[];
  credentialSubjects: string[];
}): Promise<ActionResult<DashboardData>> {
  return run("チェーンの読み込み", () =>
    withTestnetClient(async (client) => {
      const accounts = await Promise.all(
        input.addresses.map((a) => getAccountState(client, a, input.issuer)),
      );
      const existing = new Set(
        accounts.filter((a) => a.exists).map((a) => a.address),
      );
      // 寄付者と受益者の両方の履歴に同じ Escrow が載るので、所有者と Sequence で重複を除く
      const unique = new Map<string, EscrowRecord>();
      const lists = await Promise.all(
        input.escrowAccounts
          .filter((a) => existing.has(a))
          .map((a) => getEscrows(client, a)),
      );
      for (const e of lists.flat()) {
        unique.set(escrowKey(e.owner, e.sequence), e);
      }
      const escrows = [...unique.values()].sort((a, b) =>
        b.createdAt.localeCompare(a.createdAt),
      );
      const credentials = (
        await Promise.all(
          input.credentialSubjects
            .filter((a) => existing.has(a))
            .map((a) => getCredentials(client, a)),
        )
      ).flat();
      return { accounts, escrows, credentials };
    }),
  );
}

// ---------------------------------------------------------------------------
// KYC と災害ごとの受給資格(Credential)
// ---------------------------------------------------------------------------

/** EscrowCreate の Memo。旧形式は災害 ID だけを入れていた。 */
const POLICY_MEMO_TYPE = "relief-policy";
const LEGACY_DISASTER_MEMO_TYPE = "disaster";
const DAY_SEC = 86400;

type PolicyMemo = {
  disaster: string;
  /** 寄付者の種類。この項目が無い Memo は国として扱う */
  program?: DonorProgramId;
  kyc: string;
  municipality: string;
  /** 作成時に決めた給付額の根拠。後から監査できるように残す */
  payout?: PayoutBasis;
};

/** Escrow の給付条件。発行者が分からない旧形式の Memo では null の項目がある。 */
type EscrowPolicy = {
  disasterId: string;
  program: DonorProgramId | null;
  kycIssuer: string | null;
  municipality: string | null;
  payout: PayoutBasis | null;
};

function rippledErrorCode(error: unknown): string | undefined {
  const data = (error as { data?: { error?: unknown } } | null)?.data;
  return typeof data?.error === "string" ? data.error : undefined;
}

function toHex(text: string) {
  return convertStringToHex(text).toUpperCase();
}

function readEscrowPolicy(memos: unknown): EscrowPolicy | null {
  if (!Array.isArray(memos)) return null;
  for (const m of memos) {
    const memo = (m as { Memo?: { MemoType?: string; MemoData?: string } })
      .Memo;
    if (!memo?.MemoType || !memo.MemoData) continue;
    const type = convertHexToString(memo.MemoType);
    const data = convertHexToString(memo.MemoData);
    if (type === LEGACY_DISASTER_MEMO_TYPE) {
      return {
        disasterId: data,
        program: null,
        kycIssuer: null,
        municipality: null,
        payout: null,
      };
    }
    if (type === POLICY_MEMO_TYPE) {
      try {
        const p = JSON.parse(data) as Partial<PolicyMemo>;
        if (typeof p.disaster === "string") {
          return {
            disasterId: p.disaster,
            program: isDonorProgram(p.program) ? p.program : null,
            kycIssuer: typeof p.kyc === "string" ? p.kyc : null,
            municipality:
              typeof p.municipality === "string" ? p.municipality : null,
            payout: readPayoutBasis(p.payout),
          };
        }
      } catch {
        // 読めない Memo は条件なしとして扱う
      }
    }
  }
  return null;
}

function readPayoutBasis(value: unknown): PayoutBasis | null {
  const p = value as Partial<PayoutBasis> | null | undefined;
  if (
    (p?.severity === "SEVERE" || p?.severity === "MODERATE") &&
    typeof p.repeat === "boolean" &&
    typeof p.entitlement === "number"
  ) {
    return {
      severity: p.severity,
      repeat: p.repeat,
      entitlement: p.entitlement,
    };
  }
  return null;
}

function policyFields(policy: EscrowPolicy | null) {
  return {
    disasterId: policy?.disasterId ?? null,
    program: policy?.program ?? null,
    kycIssuer: policy?.kycIssuer ?? null,
    municipality: policy?.municipality ?? null,
    payout: policy?.payout ?? null,
  };
}

/** Escrow の受け取り先と給付条件を、レジャー上の Escrow と作成トランザクションから読む。 */
async function readEscrowFromLedger(
  client: Client,
  owner: string,
  sequence: number,
) {
  let escrow: LedgerEntry.Escrow;
  try {
    const res = await client.request({
      command: "ledger_entry",
      escrow: { owner, seq: sequence },
      ledger_index: "validated",
    });
    escrow = res.result.node as LedgerEntry.Escrow;
  } catch (error) {
    if (rippledErrorCode(error) === "entryNotFound") {
      throw new Error(
        "対象の Escrow が見つかりません(処理済みの可能性があります)。",
      );
    }
    throw error;
  }
  // Escrow は作成後に変更されないので、PreviousTxnID が作成トランザクションになる
  const tx = await client.request({
    command: "tx",
    transaction: escrow.PreviousTxnID,
  });
  const memos = (tx.result.tx_json as { Memos?: unknown }).Memos;
  return { destination: escrow.Destination, policy: readEscrowPolicy(memos) };
}

/** 模擬 ID のハッシュ。チェーンにはこれだけを載せ、ID の中身は載せない。 */
function identityDigest(identity: MockIdentity) {
  const canonical = JSON.stringify([
    identity.residentId,
    identity.name,
    identity.birthDate,
    identity.area,
    identity.address,
  ]);
  return `sha256:${createHash("sha256").update(canonical).digest("hex")}`;
}

async function getCredentials(
  client: Client,
  subject: string,
): Promise<CredentialInfo[]> {
  const res = await client.request({
    command: "account_objects",
    account: subject,
    type: "credential",
    ledger_index: "validated",
  });
  return res.result.account_objects
    .filter((o) => o.LedgerEntryType === "Credential")
    .map((o) => {
      const c = o as LedgerEntry.Credential;
      const flags = typeof c.Flags === "number" ? c.Flags : 0;
      return {
        subject: c.Subject,
        issuer: c.Issuer,
        type: convertHexToString(c.CredentialType),
        accepted: (flags & LSF_ACCEPTED) !== 0,
        expiration:
          c.Expiration !== undefined
            ? rippleTimeToUnixTime(c.Expiration)
            : null,
        uri: c.URI ? convertHexToString(c.URI) : null,
      } satisfies CredentialInfo;
    })
    .filter((c) => c.subject === subject);
}

/** Credential の lsfAccepted フラグ */
const LSF_ACCEPTED = 0x00010000;

async function requireEligible(
  client: Client,
  input: {
    subject: string;
    kycIssuer: string | null;
    municipality: string | null;
    disasterId: string;
  },
) {
  const credentials = await getCredentials(client, input.subject);
  const result = checkEligibility({ credentials, now: Date.now(), ...input });
  if (!result.ok) throw new Error(`受給資格を確認できません: ${result.reason}`);
  return { severity: result.severity, credentials };
}

/**
 * 受益者の世帯に、この災害でこの種類の寄付者がこれから配分できる額をチェーンから求める。
 * 被害区分は受給資格から、繰り返し被災は過去の災害の受給資格から、配分済みの額は
 * 受益者宛ての Escrow(同じ種類のすべての寄付者)の Memo から読む。
 */
async function quoteForBeneficiary(
  client: Client,
  input: {
    disaster: Disaster;
    program: DonorProgramId;
    destination: string;
    kycIssuer: string;
    municipality: string;
    tokenIssuer: string;
  },
): Promise<PayoutQuote> {
  const { severity, credentials } = await requireEligible(client, {
    subject: input.destination,
    kycIssuer: input.kycIssuer,
    municipality: input.municipality,
    disasterId: input.disaster.id,
  });
  const repeat = isRepeatHousehold({
    credentials,
    subject: input.destination,
    municipality: input.municipality,
    disasterId: input.disaster.id,
  });
  const allocated = allocatedAmount({
    escrows: await getEscrows(client, input.destination),
    destination: input.destination,
    disasterId: input.disaster.id,
    program: input.program,
    tokenIssuer: input.tokenIssuer,
    now: Date.now(),
  });
  return quotePayout({
    rule: programRule(input.program, input.disaster),
    severity,
    repeat,
    allocated,
  });
}

/** 発行者が Credential を作り、受け取る人がそれを受け入れる。 */
async function issueCredential(
  client: Client,
  input: {
    issuer: Wallet;
    subject: Wallet;
    type: string;
    expirationSec: number;
    uri: string;
  },
) {
  // 同じ資格がすでにある場合: 有効なら重複としてエラー。
  // 期限切れ・未受け入れ(前回の受け入れが失敗した等)なら、消してから作り直す
  const existing = (await getCredentials(client, input.subject.address)).find(
    (c) => c.issuer === input.issuer.address && c.type === input.type,
  );
  if (existing && isCredentialValid(existing, Date.now())) {
    throw new Error("同じ資格がすでにあり、有効です。");
  }
  if (existing) {
    await submitTx(client, input.issuer, {
      TransactionType: "CredentialDelete",
      Account: input.issuer.address,
      Subject: input.subject.address,
      CredentialType: toHex(input.type),
    });
  }
  const now = unixTimeToRippleTime(Date.now());
  await submitTx(client, input.issuer, {
    TransactionType: "CredentialCreate",
    Account: input.issuer.address,
    Subject: input.subject.address,
    CredentialType: toHex(input.type),
    Expiration: now + input.expirationSec,
    URI: toHex(input.uri),
  });
  return submitTx(client, input.subject, {
    TransactionType: "CredentialAccept",
    Account: input.subject.address,
    Issuer: input.issuer.address,
    CredentialType: toHex(input.type),
  });
}

/** KYC 機関が本人確認済みの資格を発行する(すべての災害で使い回す)。 */
export async function issueKyc(input: {
  kycSeed: string;
  beneficiarySeed: string;
  identity: MockIdentity;
}): Promise<ActionResult<string>> {
  return run("KYC 資格の発行", () =>
    withTestnetClient((client) =>
      issueCredential(client, {
        issuer: Wallet.fromSeed(input.kycSeed),
        subject: Wallet.fromSeed(input.beneficiarySeed),
        type: KYC_CREDENTIAL,
        expirationSec: KYC_VALID_DAYS * DAY_SEC,
        uri: identityDigest(input.identity),
      }),
    ),
  );
}

/**
 * 気象条件の判定が「条件を満たした」で確定していることを、判定元に問い合わせて確かめる。
 * 条件・対象時刻・ラベルは判定元が返した値で照合し、確認できない項目があれば通さない。
 * 1回の熱波を1件の判定で表すので、同じ判定 ID を同じ災害の受益者全員で使うのは想定どおり。
 */
async function requireWeatherTriggerMet(
  disaster: Disaster,
  determinationId: string | undefined,
) {
  const trigger = disaster.weatherTrigger;
  if (!trigger) return;
  const label = describeCondition(trigger);
  if (!determinationId) {
    throw new Error(`気象条件(${label})の判定がまだありません。`);
  }
  const det = await readDetermination(determinationId);
  if (!det.condition) {
    throw new Error("判定元が条件を返さなかったため、確認できません。");
  }
  if (!sameCondition(det.condition, trigger)) {
    throw new Error("判定の条件が災害の条件と一致しません。");
  }
  if (det.label !== null && det.label !== disaster.id) {
    throw new Error("別の災害のために依頼された判定です。");
  }
  if (det.status !== "resolved" || det.outcome === null) {
    throw new Error(`気象条件(${label})の判定がまだ出ていません。`);
  }
  const problem = targetHourProblem(det.targetHour, {
    now: Date.now(),
    maxAgeDays: disaster.supportDays,
    allowFuture: false,
  });
  if (problem) throw new Error(problem);
  if (det.outcome !== "met") {
    throw new Error(
      `気象条件(${label})の判定が「${OUTCOME_LABELS[det.outcome]}」のため、受給資格を出せません。`,
    );
  }
}

/**
 * 災害への申請。自治体が、KYC 済みであることと、住所のエリアが被害オラクルで被災と
 * 判定されていることを確かめ、被害区分つきの受給資格を発行する。
 */
export async function applyForDisaster(input: {
  municipalitySeed: string;
  beneficiarySeed: string;
  kycIssuer: string;
  disasterId: string;
  identity: MockIdentity;
  /** 気象条件のある災害では、条件を満たした Weather Data Market の判定 ID が必要 */
  determinationId?: string;
}): Promise<ActionResult<string>> {
  return run("災害への申請", async () => {
    const disaster = findDisaster(input.disasterId);
    if (!disaster) throw new Error("災害が見つかりません。");
    await requireWeatherTriggerMet(disaster, input.determinationId);
    // エリアは住所から確かめる(エリア欄だけ書き換えた申請を防ぐ。ハッシュにもエリアを含めている)
    if (!input.identity.address.startsWith(`架空市${input.identity.area}`)) {
      throw new Error("住所とエリアが一致しません。");
    }
    // 被害区分は被害オラクルの判定(複数データの統合スコア)で決める
    const severity = zoneSeverity(disaster, input.identity.area);
    if (!severity) {
      throw new Error(`${input.identity.area}は${disaster.name}の対象外です。`);
    }
    return withTestnetClient(async (client) => {
      const subject = Wallet.fromSeed(input.beneficiarySeed);
      const credentials = await getCredentials(client, subject.address);
      const now = Date.now();
      const kyc = credentials.find(
        (c) =>
          c.issuer === input.kycIssuer &&
          c.type === KYC_CREDENTIAL &&
          c.accepted &&
          (c.expiration === null || c.expiration > now),
      );
      if (!kyc) throw new Error("先に KYC 資格が必要です。");
      if (kyc.uri !== identityDigest(input.identity)) {
        throw new Error("KYC を受けた ID と申請の ID が一致しません。");
      }
      return issueCredential(client, {
        issuer: Wallet.fromSeed(input.municipalitySeed),
        subject,
        type: disasterCredential(disaster.id, severity),
        expirationSec: disaster.supportDays * DAY_SEC,
        uri: identityDigest(input.identity),
      });
    });
  });
}

/** 発行者が Credential を取り消す。 */
export async function revokeCredential(input: {
  issuerSeed: string;
  subject: string;
  type: string;
}): Promise<ActionResult<string>> {
  return run("資格の取り消し", () =>
    withTestnetClient((client) => {
      const issuer = Wallet.fromSeed(input.issuerSeed);
      return submitTx(client, issuer, {
        TransactionType: "CredentialDelete",
        Account: issuer.address,
        Subject: input.subject,
        CredentialType: toHex(input.type),
      });
    }),
  );
}
