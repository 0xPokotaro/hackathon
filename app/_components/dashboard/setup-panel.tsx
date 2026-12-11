"use client";

import {
  DONOR_PROGRAM_IDS,
  DONOR_PROGRAMS,
  type DonorProgramId,
  programOf,
} from "@/lib/donor-programs";
import { TOKEN_CODE } from "@/lib/xrpl/token";
import { createWallet, setupIssuer } from "./actions";
import type { Perform } from "./dashboard";
import {
  type AccountState,
  ROLE_LABELS,
  type StoredWallet,
  type WalletRole,
} from "./types";
import { Address, SmallButton } from "./ui";
import { addWallet } from "./wallet-storage";

/** デモの準備手順。どこまで済んでいるかをチェックリストで見せる。 */
export function SetupPanel({
  wallets,
  accounts,
  busy,
  perform,
}: {
  wallets: StoredWallet[];
  accounts: Map<string, AccountState>;
  busy: string | null;
  perform: Perform;
}) {
  const issuer = wallets.find((w) => w.role === "issuer") ?? null;
  const issuerState = issuer ? accounts.get(issuer.address) : undefined;
  const kycIssuer = wallets.find((w) => w.role === "kyc") ?? null;
  const municipality = wallets.find((w) => w.role === "municipality") ?? null;
  const donors = wallets.filter((w) => w.role === "donor");
  const beneficiaries = wallets.filter((w) => w.role === "beneficiary");
  const fundedDonors = donors.filter(
    (w) => Number(accounts.get(w.address)?.token ?? 0) > 0,
  );

  const donorPrograms = new Set(donors.map((w) => programOf(w.program)));

  const create = (role: WalletRole, program?: DonorProgramId) =>
    perform(
      program ? `create-${role}-${program}` : `create-${role}`,
      `${program ? DONOR_PROGRAMS[program].label : ROLE_LABELS[role]}ウォレットの生成`,
      async () => {
        const res = await createWallet({
          role,
          issuer: issuer?.address ?? null,
          program,
        });
        if (res.ok) addWallet(res.data);
        return res;
      },
    );

  const steps = [
    {
      done: Boolean(issuer && issuerState?.allowTrustLineLocking),
      title: `${TOKEN_CODE} の発行者を作る`,
      detail: issuer ? (
        <>
          <Address value={issuer.address} />
          {issuerState && !issuerState.allowTrustLineLocking && (
            <span className="ml-2 text-red-600">Escrow 許可が未設定</span>
          )}
        </>
      ) : (
        "テスト用トークンを発行し、Escrow に使えるよう設定します。"
      ),
      action: !issuer ? (
        <SmallButton
          tone="primary"
          disabled={busy !== null}
          onClick={() => create("issuer")}
        >
          {busy === "create-issuer" ? "作成中…" : "発行者を作成"}
        </SmallButton>
      ) : issuerState && !issuerState.allowTrustLineLocking ? (
        <SmallButton
          tone="primary"
          disabled={busy !== null}
          onClick={() =>
            perform("setup-issuer", "発行者の設定", () =>
              setupIssuer({ issuerSeed: issuer.seed }),
            )
          }
        >
          {busy === "setup-issuer" ? "設定中…" : "Escrow を許可"}
        </SmallButton>
      ) : null,
    },
    {
      done: kycIssuer !== null,
      title: "KYC 機関を作る",
      detail: kycIssuer ? (
        <Address value={kycIssuer.address} />
      ) : (
        "本人確認済みの資格を発行します(全災害で共通)。"
      ),
      action: !kycIssuer ? (
        <SmallButton disabled={busy !== null} onClick={() => create("kyc")}>
          {busy === "create-kyc" ? "作成中…" : "+ KYC 機関"}
        </SmallButton>
      ) : null,
    },
    {
      done: municipality !== null,
      title: "自治体を作る",
      detail: municipality ? (
        <Address value={municipality.address} />
      ) : (
        "災害ごとの受給資格を発行します。"
      ),
      action: !municipality ? (
        <SmallButton
          disabled={busy !== null}
          onClick={() => create("municipality")}
        >
          {busy === "create-municipality" ? "作成中…" : "+ 自治体"}
        </SmallButton>
      ) : null,
    },
    {
      // 資金が重なるところを見せるため、2種類以上の寄付者をそろえる
      done: donorPrograms.size >= 2,
      title: "寄付者(国・県・NGO)を作る",
      detail:
        donors.length > 0
          ? DONOR_PROGRAM_IDS.map(
              (p) =>
                `${DONOR_PROGRAMS[p].label} ${donors.filter((w) => programOf(w.program) === p).length}`,
            ).join("・")
          : "種類ごとに給付ルールが違います。2種類以上作ってください。",
      action: (
        <div className="flex shrink-0 gap-1">
          {DONOR_PROGRAM_IDS.map((p) => (
            <SmallButton
              key={p}
              disabled={busy !== null || !issuer}
              onClick={() => create("donor", p)}
            >
              {busy === `create-donor-${p}`
                ? "作成中…"
                : `+ ${DONOR_PROGRAMS[p].label}`}
            </SmallButton>
          ))}
        </div>
      ),
    },
    {
      done: beneficiaries.length > 0,
      title: "受益者を作る",
      detail: `${beneficiaries.length} 件`,
      action: (
        <SmallButton
          disabled={busy !== null || !issuer}
          onClick={() => create("beneficiary")}
        >
          {busy === "create-beneficiary" ? "作成中…" : "+ 受益者"}
        </SmallButton>
      ),
    },
    {
      done: fundedDonors.length > 0,
      title: `寄付者に ${TOKEN_CODE} を発行する`,
      detail:
        donors.length > 0
          ? `${fundedDonors.length} / ${donors.length} 件に残高あり(ウォレット一覧の「発行」から)`
          : "寄付者を作ると発行できます。",
      action: null,
    },
  ];

  return (
    <section className="rounded-lg border border-zinc-200 bg-white px-5 py-4">
      <h2 className="text-sm font-semibold">セットアップ</h2>
      <ol className="mt-3 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {steps.map((step, i) => (
          <li
            key={step.title}
            className="flex items-center justify-between gap-3 rounded-md border border-zinc-100 bg-zinc-50 px-3 py-2"
          >
            <div className="flex min-w-0 items-center gap-3">
              <span
                className={`flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-medium ${
                  step.done
                    ? "bg-emerald-500 text-white"
                    : "bg-white text-zinc-500 ring-1 ring-zinc-300"
                }`}
              >
                {step.done ? "✓" : i + 1}
              </span>
              <div className="min-w-0">
                <p className="text-xs font-medium">{step.title}</p>
                <p className="truncate text-xs text-zinc-500">{step.detail}</p>
              </div>
            </div>
            {step.action}
          </li>
        ))}
      </ol>
    </section>
  );
}
