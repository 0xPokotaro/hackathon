"use client";

import { useState } from "react";
import { type CredentialInfo, checkEligibility } from "@/lib/credentials";
import { DISASTERS, findDisaster, SEVERITY_LABELS } from "@/lib/disasters";
import {
  DONOR_PROGRAMS,
  type DonorProgramId,
  programOf,
  programRule,
} from "@/lib/donor-programs";
import {
  allocatedAmount,
  isRepeatHousehold,
  type PayoutQuote,
  quotePayout,
  roundAmount,
} from "@/lib/payout-rules";
import { TOKEN_CODE } from "@/lib/xrpl/token";
import { cancelEscrow, createEscrow, finishEscrow } from "./actions";
import type { Perform } from "./dashboard";
import type { AccountState, EscrowRecord, StoredWallet } from "./types";
import {
  Address,
  Badge,
  formatAmount,
  formatRemaining,
  Panel,
  SmallButton,
  TxLink,
} from "./ui";

export type EscrowStatus =
  | "pending"
  | "claimable"
  | "expired"
  | "finished"
  | "cancelled";

/** 現在時刻から Escrow の状態を決める。 */
export function escrowStatus(e: EscrowRecord, now: number): EscrowStatus {
  if (e.outcome === "finished") return "finished";
  if (e.outcome === "cancelled") return "cancelled";
  if (e.cancelAfter !== null && now >= e.cancelAfter) return "expired";
  if (e.finishAfter !== null && now < e.finishAfter) return "pending";
  return "claimable";
}

/** レジャーの確定時刻の遅れを見込んだ余裕 */
const LEDGER_MARGIN_MS = 10_000;

const FINISH_OPTIONS = [
  { label: "すぐ(15秒後)", sec: 15 },
  { label: "1分後", sec: 60 },
  { label: "5分後", sec: 300 },
];

const CANCEL_OPTIONS = [
  { label: "1分後", sec: 60 },
  { label: "3分後", sec: 180 },
  { label: "10分後", sec: 600 },
  { label: "1時間後", sec: 3600 },
  { label: "1日後", sec: 86400 },
];

export function EscrowPanel({
  wallets,
  accounts,
  escrows,
  credentials,
  issuer,
  kycIssuer,
  municipality,
  now,
  busy,
  perform,
}: {
  wallets: StoredWallet[];
  accounts: Map<string, AccountState>;
  escrows: EscrowRecord[];
  credentials: CredentialInfo[];
  issuer: StoredWallet | null;
  kycIssuer: StoredWallet | null;
  municipality: StoredWallet | null;
  now: number;
  busy: string | null;
  perform: Perform;
}) {
  const eligibility = (subject: string, disasterId: string) =>
    checkEligibility({
      credentials,
      subject,
      kycIssuer: kycIssuer?.address ?? null,
      municipality: municipality?.address ?? null,
      disasterId,
      now,
    });
  const donors = wallets.filter((w) => w.role === "donor");
  const beneficiaries = wallets.filter((w) => w.role === "beneficiary");
  const byAddress = new Map(wallets.map((w) => [w.address, w]));

  const [disasterId, setDisasterId] = useState(DISASTERS[0].id);
  const [donor, setDonor] = useState("");
  const [beneficiary, setBeneficiary] = useState("");
  // null のときは、給付額のルールで求めた残り全額を使う
  const [value, setValue] = useState<string | null>(null);
  const [finishSec, setFinishSec] = useState(15);
  const [cancelSec, setCancelSec] = useState(180);

  // 選択肢が変わったときに未選択なら先頭を使う
  const donorAddress = donors.some((w) => w.address === donor)
    ? donor
    : (donors[0]?.address ?? "");
  const beneficiaryAddress = beneficiaries.some(
    (w) => w.address === beneficiary,
  )
    ? beneficiary
    : (beneficiaries[0]?.address ?? "");
  const donorBalance = accounts.get(donorAddress)?.token ?? null;
  const program = programOf(byAddress.get(donorAddress)?.program);
  const beneficiaryHasLine = accounts.get(beneficiaryAddress)?.token != null;
  const beneficiaryEligibility = beneficiaryAddress
    ? eligibility(beneficiaryAddress, disasterId)
    : null;

  // 給付額の試算(寄付者の種類ごとのルール)。最終的な検証は Escrow の作成時に
  // サーバーがチェーンから読み直して行う
  const disaster = findDisaster(disasterId);
  const quote: PayoutQuote | null =
    disaster && issuer && municipality && beneficiaryEligibility?.ok
      ? quotePayout({
          rule: programRule(program, disaster),
          severity: beneficiaryEligibility.severity,
          repeat: isRepeatHousehold({
            credentials,
            subject: beneficiaryAddress,
            municipality: municipality.address,
            disasterId,
          }),
          allocated: allocatedAmount({
            escrows,
            destination: beneficiaryAddress,
            disasterId,
            program,
            tokenIssuer: issuer.address,
            now,
          }),
        })
      : null;
  const amount = value ?? (quote ? String(quote.remaining) : "");
  const amountNumber = Number(amount);

  const problem = !issuer
    ? "先に発行者を作成してください。"
    : !donorAddress
      ? "寄付者のウォレットがありません。"
      : !beneficiaryAddress
        ? "受益者のウォレットがありません。"
        : cancelSec <= finishSec
          ? "期限は受取開始より後にしてください。"
          : !beneficiaryHasLine
            ? "受益者にトラストラインがありません(ウォレット一覧から設定できます)。"
            : beneficiaryEligibility && !beneficiaryEligibility.ok
              ? `この受益者には給付できません: ${beneficiaryEligibility.reason}`
              : quote && quote.amount <= 0
                ? `この世帯は${DONOR_PROGRAMS[program].label}のルールでは対象外です。`
                : quote && quote.remaining <= 0
                  ? `この世帯への${DONOR_PROGRAMS[program].label}からの配分は、上限に達しています。`
                  : !Number.isFinite(amountNumber) || amountNumber <= 0
                    ? "金額は 0 より大きい数で指定してください。"
                    : quote && roundAmount(amountNumber) > quote.remaining
                      ? `この世帯に配分できるのはあと ${formatAmount(quote.remaining)} ${TOKEN_CODE} です。`
                      : donorBalance === null ||
                          Number(donorBalance) < amountNumber
                        ? `寄付者の ${TOKEN_CODE} 残高が足りません。`
                        : null;

  const submit = () => {
    const donorWallet = byAddress.get(donorAddress);
    if (!donorWallet || !issuer || !kycIssuer || !municipality || problem) {
      return;
    }
    perform("create-escrow", "Escrow の作成", () =>
      createEscrow({
        donorSeed: donorWallet.seed,
        program,
        destination: beneficiaryAddress,
        issuer: issuer.address,
        value: amount,
        finishAfterSec: finishSec,
        cancelAfterSec: cancelSec,
        disasterId,
        kycIssuer: kycIssuer.address,
        municipality: municipality.address,
      }),
    );
  };

  return (
    <Panel
      title="Escrow(配分・給付・返還)"
      description={
        <>
          寄付者の {TOKEN_CODE} を Escrow
          に入れて受益者に配分します。給付ルールは寄付者の種類(国・県・NGO)ごとに違い、
          <br />
          同じ世帯に重ねて配分できます(上限は種類ごと)。受取開始後は受益者へ給付でき、
          <br />
          期限を過ぎて受け取られなかった資金は寄付者へ返還できます。作成時と給付時に、受益者の
          KYC と災害の受給資格(Credential)をチェーンで確認します。
        </>
      }
    >
      <div className="grid gap-3 border-b border-zinc-200 bg-zinc-50 px-5 py-4 text-xs sm:grid-cols-2 lg:grid-cols-4 lg:items-end">
        <Field label="災害">
          <select
            value={disasterId}
            onChange={(e) => {
              setDisasterId(e.target.value);
              setValue(null);
            }}
            className="w-full rounded border border-zinc-300 bg-white px-2 py-1.5"
          >
            {DISASTERS.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="寄付者">
          <select
            value={donorAddress}
            onChange={(e) => setDonor(e.target.value)}
            className="w-full rounded border border-zinc-300 bg-white px-2 py-1.5"
          >
            {donors.map((w) => (
              <option key={w.address} value={w.address}>
                {DONOR_PROGRAMS[programOf(w.program)].label}{" "}
                {w.address.slice(0, 8)}… (
                {formatAmount(accounts.get(w.address)?.token ?? 0)})
              </option>
            ))}
          </select>
        </Field>
        <Field label="受益者">
          <select
            value={beneficiaryAddress}
            onChange={(e) => {
              setBeneficiary(e.target.value);
              setValue(null);
            }}
            className="w-full rounded border border-zinc-300 bg-white px-2 py-1.5"
          >
            {beneficiaries.map((w) => {
              const el = eligibility(w.address, disasterId);
              return (
                <option key={w.address} value={w.address}>
                  {w.identity?.name ?? `${w.address.slice(0, 8)}…`}(
                  {el.ok ? `認定 ${SEVERITY_LABELS[el.severity]}` : "資格なし"})
                </option>
              );
            })}
          </select>
        </Field>
        <Field label={`金額(${TOKEN_CODE})`}>
          <input
            type="number"
            min="0"
            step="any"
            value={amount}
            onChange={(e) => setValue(e.target.value)}
            className="w-full rounded border border-zinc-300 bg-white px-2 py-1.5 tabular-nums"
          />
        </Field>
        <Field label="受取開始">
          <select
            value={finishSec}
            onChange={(e) => setFinishSec(Number(e.target.value))}
            className="w-full rounded border border-zinc-300 bg-white px-2 py-1.5"
          >
            {FINISH_OPTIONS.map((o) => (
              <option key={o.sec} value={o.sec}>
                {o.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="期限(過ぎたら返還)">
          <select
            value={cancelSec}
            onChange={(e) => setCancelSec(Number(e.target.value))}
            className="w-full rounded border border-zinc-300 bg-white px-2 py-1.5"
          >
            {CANCEL_OPTIONS.map((o) => (
              <option key={o.sec} value={o.sec}>
                {o.label}
              </option>
            ))}
          </select>
        </Field>
        <button
          type="button"
          onClick={submit}
          disabled={busy !== null || problem !== null}
          className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-700 disabled:opacity-50"
        >
          {busy === "create-escrow" ? "作成中…" : "Escrow を作成"}
        </button>
        {quote && disaster && (
          <PayoutSummary
            program={program}
            quote={quote}
            onUseRemaining={
              value !== null && quote.remaining > 0
                ? () => setValue(null)
                : undefined
            }
          />
        )}
        {problem && (
          <p className="text-amber-700 sm:col-span-2 lg:col-span-4">
            {problem}
          </p>
        )}
      </div>

      {escrows.length === 0 ? (
        <p className="px-5 py-12 text-center text-sm text-zinc-400">
          まだ Escrow がありません。
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full whitespace-nowrap text-left text-sm">
            <thead className="bg-zinc-50 text-xs text-zinc-500">
              <tr>
                <th className="px-4 py-2 font-medium">状態</th>
                <th className="px-4 py-2 font-medium">寄付者 → 受益者</th>
                <th className="px-4 py-2 text-right font-medium">金額</th>
                <th className="px-4 py-2 font-medium">受取開始 / 期限</th>
                <th className="px-4 py-2 font-medium">記録</th>
                <th className="px-4 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {escrows.map((e) => (
                <EscrowRow
                  key={`${e.owner}-${e.sequence}`}
                  escrow={e}
                  now={now}
                  byAddress={byAddress}
                  credentials={credentials}
                  busy={busy}
                  perform={perform}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}

/** 給付額の内訳と、この世帯にこれから配分できる残り。 */
function PayoutSummary({
  program,
  quote,
  onUseRemaining,
}: {
  program: DonorProgramId;
  quote: PayoutQuote;
  onUseRemaining?: () => void;
}) {
  return (
    <div className="rounded border border-zinc-200 bg-white px-3 py-2 leading-6 text-zinc-600 sm:col-span-2 lg:col-span-4">
      <span
        className="font-medium text-zinc-800"
        title={DONOR_PROGRAMS[program].description}
      >
        {DONOR_PROGRAMS[program].label}の給付ルール
      </span>
      <span className="mx-2 text-zinc-300">|</span>
      基本額 {formatAmount(quote.base)} × {SEVERITY_LABELS[quote.severity]}{" "}
      {quote.multiplier}
      {quote.repeat && <> + 繰り返し被災 {formatAmount(quote.bonus)}</>}
      {quote.uncapped > quote.cap && (
        <> → 世帯の上限 {formatAmount(quote.cap)}</>
      )}
      <span className="mx-2 text-zinc-300">|</span>
      給付額{" "}
      <span className="font-medium tabular-nums text-zinc-800">
        {formatAmount(quote.amount)}
      </span>
      ・配分済み{" "}
      <span className="tabular-nums">{formatAmount(quote.allocated)}</span>
      ・残り{" "}
      <span className="font-medium tabular-nums text-zinc-800">
        {formatAmount(quote.remaining)}
      </span>{" "}
      {TOKEN_CODE}
      {onUseRemaining && (
        <button
          type="button"
          onClick={onUseRemaining}
          className="ml-3 text-blue-700 underline hover:text-blue-900"
        >
          残り全額にする
        </button>
      )}
    </div>
  );
}

function Field({
  label,
  className = "",
  children,
}: {
  label: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: 子要素に入力を置く
    <label className={`block ${className}`}>
      <span className="mb-1 block text-zinc-500">{label}</span>
      {children}
    </label>
  );
}

function EscrowRow({
  escrow: e,
  now,
  byAddress,
  credentials,
  busy,
  perform,
}: {
  escrow: EscrowRecord;
  now: number;
  byAddress: Map<string, StoredWallet>;
  credentials: CredentialInfo[];
  busy: string | null;
  perform: Perform;
}) {
  const status = escrowStatus(e, now);
  const disaster = e.disasterId ? findDisaster(e.disasterId) : undefined;
  // 災害に紐づく Escrow は、給付の時点でも受給資格が有効でなければならない。
  // 判定に使う発行者は、今のウォレット一覧ではなく Escrow の Memo に記録したもの
  const finishCheck = e.disasterId
    ? checkEligibility({
        credentials,
        subject: e.destination,
        kycIssuer: e.kycIssuer,
        municipality: e.municipality,
        disasterId: e.disasterId,
        now,
      })
    : null;
  // XRPL は直前のレジャーの確定時刻で判定するので、ブラウザの時計より少し遅れる。
  // 時刻ちょうどに押すと失敗するため、少し待ってからボタンを出す
  const finishReady =
    e.finishAfter === null || now >= e.finishAfter + LEDGER_MARGIN_MS;
  const cancelReady =
    e.cancelAfter !== null && now >= e.cancelAfter + LEDGER_MARGIN_MS;
  const key = (name: string) => `${name}-${e.owner}-${e.sequence}`;
  const ownerSeed = byAddress.get(e.owner)?.seed;
  const destinationSeed = byAddress.get(e.destination)?.seed;
  // 給付は受益者が、返還は寄付者が送る想定。手元に無ければもう一方で送る(どちらでも有効)
  const finishSeed = destinationSeed ?? ownerSeed;
  const cancelSeed = ownerSeed ?? destinationSeed;

  return (
    <tr className="align-middle">
      <td className="px-4 py-3">
        <StatusBadge status={status} escrow={e} now={now} />
        <p className="mt-1 text-xs text-zinc-400">
          {disaster?.name ?? e.disasterId ?? "災害の指定なし"}
        </p>
      </td>
      <td className="px-4 py-3 text-xs">
        <Badge tone="zinc">{DONOR_PROGRAMS[programOf(e.program)].label}</Badge>{" "}
        <Address value={e.owner} /> <span className="text-zinc-400">→</span>{" "}
        {byAddress.get(e.destination)?.identity?.name && (
          <span className="mr-1">
            {byAddress.get(e.destination)?.identity?.name}
          </span>
        )}
        <Address value={e.destination} />
      </td>
      <td className="px-4 py-3 text-right tabular-nums">
        {formatAmount(e.value)}{" "}
        <span className="text-xs text-zinc-500">{e.currency}</span>
        {e.payout && (
          <p
            className="mt-1 text-xs text-zinc-400"
            title="作成時に給付額のルールで決めた根拠(Memo に記録)"
          >
            {SEVERITY_LABELS[e.payout.severity]}
            {e.payout.repeat && "・繰り返し被災"}・給付額{" "}
            {formatAmount(e.payout.entitlement)}
          </p>
        )}
      </td>
      <td className="px-4 py-3 text-xs leading-5 text-zinc-600 tabular-nums">
        <div>{formatTime(e.finishAfter)} 〜</div>
        <div>{formatTime(e.cancelAfter)}</div>
      </td>
      <td className="px-4 py-3">
        <div className="flex gap-3">
          <TxLink hash={e.createHash} label="作成" />
          {e.closeHash && (
            <TxLink
              hash={e.closeHash}
              label={e.outcome === "finished" ? "給付" : "返還"}
            />
          )}
        </div>
      </td>
      <td className="px-4 py-3 text-right">
        {status === "claimable" && finishCheck && !finishCheck.ok && (
          <span className="text-xs text-red-600" title={finishCheck.reason}>
            資格なし
          </span>
        )}
        {((status === "claimable" && !finishReady) ||
          (status === "expired" && !cancelReady)) && (
          <span className="text-xs text-zinc-400">まもなく操作できます</span>
        )}
        {status === "claimable" &&
          finishReady &&
          finishSeed &&
          finishCheck?.ok !== false && (
            <SmallButton
              tone="primary"
              disabled={busy !== null}
              onClick={() =>
                perform(key("finish"), "給付", () =>
                  finishEscrow({
                    seed: finishSeed,
                    owner: e.owner,
                    sequence: e.sequence,
                  }),
                )
              }
            >
              {busy === key("finish") ? "給付中…" : "給付する"}
            </SmallButton>
          )}
        {status === "expired" && cancelReady && cancelSeed && (
          <SmallButton
            tone="danger"
            disabled={busy !== null}
            onClick={() =>
              perform(key("cancel"), "返還", () =>
                cancelEscrow({
                  seed: cancelSeed,
                  owner: e.owner,
                  sequence: e.sequence,
                }),
              )
            }
          >
            {busy === key("cancel") ? "返還中…" : "寄付者へ返還"}
          </SmallButton>
        )}
      </td>
    </tr>
  );
}

function StatusBadge({
  status,
  escrow: e,
  now,
}: {
  status: EscrowStatus;
  escrow: EscrowRecord;
  now: number;
}) {
  switch (status) {
    case "pending":
      return (
        <Badge tone="violet">
          受取待ち あと {formatRemaining((e.finishAfter ?? now) - now)}
        </Badge>
      );
    case "claimable":
      return (
        <Badge tone="blue">
          受取可能
          {e.cancelAfter !== null &&
            ` 期限まで ${formatRemaining(e.cancelAfter - now)}`}
        </Badge>
      );
    case "expired":
      return <Badge tone="red">期限切れ</Badge>;
    case "finished":
      return <Badge tone="green">給付済み</Badge>;
    case "cancelled":
      return <Badge tone="zinc">返還済み</Badge>;
  }
}

function formatTime(ms: number | null) {
  if (ms === null) return "—";
  return new Date(ms).toLocaleString("ja-JP", {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}
