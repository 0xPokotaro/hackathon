"use client";

import { useState } from "react";
import { findDisaster, SEVERITY_LABELS } from "@/lib/disasters";
import {
  DONOR_PROGRAM_IDS,
  DONOR_PROGRAMS,
  type DonorProgramId,
  programOf,
} from "@/lib/donor-programs";
import { roundAmount } from "@/lib/payout-rules";
import { TOKEN_CODE } from "@/lib/xrpl/token";
import { type EscrowStatus, escrowStatus } from "./escrow-panel";
import type { AccountState, EscrowRecord, StoredWallet } from "./types";
import { Address, Badge, formatAmount, Panel, TxLink } from "./ui";

type Totals = Record<
  "allocated" | "finished" | "expired" | "cancelled",
  number
>;

const EMPTY_TOTALS: Totals = {
  allocated: 0,
  finished: 0,
  expired: 0,
  cancelled: 0,
};

function bucket(status: EscrowStatus): keyof Totals {
  if (status === "finished") return "finished";
  if (status === "cancelled") return "cancelled";
  if (status === "expired") return "expired";
  return "allocated";
}

function totalsOf(escrows: EscrowRecord[], now: number): Totals {
  const t = { ...EMPTY_TOTALS };
  for (const e of escrows) {
    const k = bucket(escrowStatus(e, now));
    t[k] = roundAmount(t[k] + Number(e.value));
  }
  return t;
}

const STATUS_BADGE: Record<
  EscrowStatus,
  { label: string; tone: "violet" | "blue" | "red" | "green" | "zinc" }
> = {
  pending: { label: "受取待ち", tone: "violet" },
  claimable: { label: "受取可能", tone: "blue" },
  expired: { label: "期限切れ", tone: "red" },
  finished: { label: "給付済み", tone: "green" },
  cancelled: { label: "返還済み", tone: "zinc" },
};

/**
 * 寄付者向けのダッシュボード。寄付者ごとに、配分・給付・期限切れ・返還の額と、
 * 自分の資金がどの受益者に届いたか(作成と給付・返還のトランザクション)を見せる。
 * 受益者ごとに、種類の違う寄付者の資金がどう重なったかも見せる。
 */
export function DonorPanel({
  wallets,
  accounts,
  escrows,
  now,
}: {
  wallets: StoredWallet[];
  accounts: Map<string, AccountState>;
  escrows: EscrowRecord[];
  now: number;
}) {
  const tokenEscrows = escrows.filter((e) => e.currency === TOKEN_CODE);
  const donors = wallets.filter((w) => w.role === "donor");
  const byAddress = new Map(wallets.map((w) => [w.address, w]));
  const [selected, setSelected] = useState("");
  const selectedAddress = donors.some((w) => w.address === selected)
    ? selected
    : (donors[0]?.address ?? "");
  const selectedEscrows = tokenEscrows.filter(
    (e) => e.owner === selectedAddress,
  );

  // 受益者ごとに、寄付者の種類別の額(返還済みと期限切れは除く)
  const stacks = new Map<string, Record<DonorProgramId, number>>();
  for (const e of tokenEscrows) {
    const status = escrowStatus(e, now);
    if (status === "cancelled" || status === "expired") continue;
    const row = stacks.get(e.destination) ?? {
      national: 0,
      prefecture: 0,
      ngo: 0,
    };
    const p = programOf(e.program);
    row[p] = roundAmount(row[p] + Number(e.value));
    stacks.set(e.destination, row);
  }

  const beneficiaryLabel = (address: string) => {
    const identity = byAddress.get(address)?.identity;
    return identity ? `${identity.name}(${identity.area})` : null;
  };

  return (
    <Panel
      title="寄付者ダッシュボード(資金の流れ)"
      description={
        <>
          寄付者ごとに、配分・給付・期限切れ・返還の額を集計します。寄付者を選ぶと、その寄付者の資金が
          どの受益者に届いたかを、チェーン上のトランザクションで追えます。
        </>
      }
    >
      {donors.length === 0 ? (
        <p className="px-5 py-12 text-center text-sm text-zinc-400">
          まだ寄付者がいません。
        </p>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full whitespace-nowrap text-left text-sm">
              <thead className="bg-zinc-50 text-xs text-zinc-500">
                <tr>
                  <th className="px-4 py-2 font-medium">寄付者</th>
                  <th className="px-4 py-2 text-right font-medium">残高</th>
                  <th className="px-4 py-2 text-right font-medium">配分中</th>
                  <th className="px-4 py-2 text-right font-medium">給付済み</th>
                  <th className="px-4 py-2 text-right font-medium">
                    期限切れ(返還待ち)
                  </th>
                  <th className="px-4 py-2 text-right font-medium">返還済み</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {donors.map((w) => {
                  const t = totalsOf(
                    tokenEscrows.filter((e) => e.owner === w.address),
                    now,
                  );
                  const active = w.address === selectedAddress;
                  return (
                    <tr
                      key={w.address}
                      className={active ? "bg-blue-50" : undefined}
                    >
                      <td className="px-4 py-3 text-xs">
                        <button
                          type="button"
                          onClick={() => setSelected(w.address)}
                          aria-pressed={active}
                          className="inline-flex items-center gap-1.5 rounded hover:underline"
                        >
                          <Badge tone={active ? "blue" : "zinc"}>
                            {DONOR_PROGRAMS[programOf(w.program)].label}
                          </Badge>
                          <Address value={w.address} />
                        </button>
                      </td>
                      <Amount value={accounts.get(w.address)?.token ?? 0} />
                      <Amount value={t.allocated} />
                      <Amount value={t.finished} tone="text-emerald-700" />
                      <Amount value={t.expired} tone="text-red-600" />
                      <Amount value={t.cancelled} />
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="border-t border-zinc-200 px-5 py-4">
            <h3 className="text-xs font-semibold text-zinc-700">
              {
                DONOR_PROGRAMS[
                  programOf(byAddress.get(selectedAddress)?.program)
                ].label
              }{" "}
              <Address value={selectedAddress} /> の資金の行き先
            </h3>
            <p className="mt-1 text-xs text-zinc-500">
              給付ルール:
              {
                DONOR_PROGRAMS[
                  programOf(byAddress.get(selectedAddress)?.program)
                ].description
              }
            </p>
            {selectedEscrows.length === 0 ? (
              <p className="mt-3 text-xs text-zinc-400">
                この寄付者の Escrow はまだありません。
              </p>
            ) : (
              <ol className="mt-3 space-y-2">
                {selectedEscrows.map((e) => {
                  const status = escrowStatus(e, now);
                  const badge = STATUS_BADGE[status];
                  const disaster = e.disasterId
                    ? findDisaster(e.disasterId)
                    : undefined;
                  return (
                    <li
                      key={`${e.owner}-${e.sequence}`}
                      className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border border-zinc-100 bg-zinc-50 px-3 py-2 text-xs"
                    >
                      <Badge tone={badge.tone}>{badge.label}</Badge>
                      <span className="tabular-nums font-medium">
                        {formatAmount(e.value)} {TOKEN_CODE}
                      </span>
                      <span className="text-zinc-400">→</span>
                      <span>
                        {beneficiaryLabel(e.destination) ?? ""}{" "}
                        <Address value={e.destination} />
                      </span>
                      <span className="text-zinc-500">
                        {disaster?.name ?? e.disasterId ?? "災害の指定なし"}
                        {e.payout &&
                          `・${SEVERITY_LABELS[e.payout.severity]}${e.payout.repeat ? "・繰り返し被災" : ""}`}
                      </span>
                      <span className="ml-auto flex gap-3">
                        <TxLink hash={e.createHash} label="配分" />
                        {e.closeHash && (
                          <TxLink
                            hash={e.closeHash}
                            label={e.outcome === "finished" ? "給付" : "返還"}
                          />
                        )}
                      </span>
                    </li>
                  );
                })}
              </ol>
            )}
          </div>

          {stacks.size > 0 && (
            <div className="border-t border-zinc-200 px-5 py-4">
              <h3 className="text-xs font-semibold text-zinc-700">
                受益者ごとの支援の重なり(配分中と給付済み)
              </h3>
              <div className="mt-2 overflow-x-auto">
                <table className="w-full whitespace-nowrap text-left text-xs">
                  <thead className="text-zinc-500">
                    <tr>
                      <th className="py-1 pr-4 font-medium">受益者</th>
                      {DONOR_PROGRAM_IDS.map((p) => (
                        <th
                          key={p}
                          className="py-1 pr-4 text-right font-medium"
                        >
                          {DONOR_PROGRAMS[p].label}
                        </th>
                      ))}
                      <th className="py-1 text-right font-medium">合計</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100">
                    {[...stacks].map(([address, row]) => (
                      <tr key={address}>
                        <td className="py-1.5 pr-4">
                          {beneficiaryLabel(address) ?? ""}{" "}
                          <Address value={address} />
                        </td>
                        {DONOR_PROGRAM_IDS.map((p) => (
                          <td
                            key={p}
                            className="py-1.5 pr-4 text-right tabular-nums"
                          >
                            {row[p] > 0 ? formatAmount(row[p]) : "—"}
                          </td>
                        ))}
                        <td className="py-1.5 text-right font-medium tabular-nums">
                          {formatAmount(
                            roundAmount(
                              row.national + row.prefecture + row.ngo,
                            ),
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </Panel>
  );
}

function Amount({
  value,
  tone = "",
}: {
  value: string | number;
  tone?: string;
}) {
  return (
    <td className={`px-4 py-3 text-right tabular-nums ${tone}`}>
      {formatAmount(value)}
    </td>
  );
}
