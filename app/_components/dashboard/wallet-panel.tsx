"use client";

import { useState } from "react";
import {
  DONOR_PROGRAM_IDS,
  DONOR_PROGRAMS,
  type DonorProgramId,
  programOf,
} from "@/lib/donor-programs";
import { TESTNET_EXPLORER_URL } from "@/lib/xrpl/constants";
import { TOKEN_CODE } from "@/lib/xrpl/token";
import { createWallet, issueToken, setTrustLine } from "./actions";
import type { Perform } from "./dashboard";
import {
  type AccountState,
  ROLE_LABELS,
  type StoredWallet,
  type WalletRole,
} from "./types";
import { CopyButton, formatAmount, Panel, SmallButton } from "./ui";
import {
  addWallet,
  removeWallet,
  setProgram,
  updateWalletRole,
} from "./wallet-storage";

const ISSUE_AMOUNT = "1000";
const ROLES = Object.keys(ROLE_LABELS) as WalletRole[];

export function WalletPanel({
  wallets,
  accounts,
  issuer,
  busy,
  loading,
  perform,
  onRefresh,
}: {
  wallets: StoredWallet[];
  accounts: Map<string, AccountState>;
  issuer: StoredWallet | null;
  busy: string | null;
  loading: boolean;
  perform: Perform;
  onRefresh: () => void;
}) {
  const [role, setRole] = useState<WalletRole>("donor");

  const create = () =>
    perform(
      `create-${role}`,
      `${ROLE_LABELS[role]}ウォレットの生成`,
      async () => {
        const res = await createWallet({
          role,
          issuer: issuer?.address ?? null,
        });
        if (res.ok) addWallet(res.data);
        return res;
      },
    );

  return (
    <Panel
      title="ウォレット"
      description={
        <>
          生成すると Testnet フォーセットから XRP が自動で入金されます。
          <br />
          一覧はこのブラウザに保存されます。残高はチェーンから読んでいます。
        </>
      }
      action={
        <div className="flex items-center gap-2">
          <SmallButton onClick={onRefresh} disabled={loading}>
            {loading ? "読み込み中…" : "更新"}
          </SmallButton>
          <select
            value={role}
            onChange={(e) => setRole(e.target.value as WalletRole)}
            className="rounded-md border border-zinc-300 px-2 py-2 text-sm"
          >
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {ROLE_LABELS[r]}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={create}
            disabled={busy !== null}
            className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-700 disabled:opacity-50"
          >
            {busy === `create-${role}` ? "生成中…" : "+ ウォレットを生成"}
          </button>
        </div>
      }
    >
      {wallets.length === 0 ? (
        <p className="px-5 py-12 text-center text-sm text-zinc-400">
          まだウォレットがありません。上のセットアップから作成できます。
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full whitespace-nowrap text-left text-sm">
            <thead className="bg-zinc-50 text-xs text-zinc-500">
              <tr>
                <th className="px-4 py-2 font-medium">役割</th>
                <th className="px-4 py-2 font-medium">アドレス</th>
                <th className="px-4 py-2 font-medium">Seed(秘密鍵)</th>
                <th className="px-4 py-2 text-right font-medium">XRP</th>
                <th className="px-4 py-2 text-right font-medium">
                  {TOKEN_CODE}
                </th>
                <th className="px-4 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {wallets.map((wallet) => (
                <WalletRow
                  key={wallet.address}
                  wallet={wallet}
                  account={accounts.get(wallet.address)}
                  issuer={issuer}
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

function WalletRow({
  wallet,
  account,
  issuer,
  busy,
  perform,
}: {
  wallet: StoredWallet;
  account: AccountState | undefined;
  issuer: StoredWallet | null;
  busy: string | null;
  perform: Perform;
}) {
  const [showSeed, setShowSeed] = useState(false);
  // seed はブラウザにしか無いので、削除は2段階で確認する
  const [confirmDelete, setConfirmDelete] = useState(false);
  const isIssuer = wallet.role === "issuer";
  const hasLine = account?.token != null;
  const key = (name: string) => `${name}-${wallet.address}`;

  return (
    <tr className="align-middle">
      <td className="px-4 py-3">
        <select
          value={wallet.role}
          onChange={(e) =>
            updateWalletRole(wallet.address, e.target.value as WalletRole)
          }
          className="rounded border border-zinc-300 px-1.5 py-0.5 text-xs"
        >
          {ROLES.map((r) => (
            <option key={r} value={r}>
              {ROLE_LABELS[r]}
            </option>
          ))}
        </select>
        {wallet.role === "donor" && (
          <select
            value={programOf(wallet.program)}
            onChange={(e) =>
              setProgram(wallet.address, e.target.value as DonorProgramId)
            }
            title="寄付者の種類"
            className="ml-1 rounded border border-zinc-300 px-1.5 py-0.5 text-xs"
          >
            {DONOR_PROGRAM_IDS.map((p) => (
              <option key={p} value={p}>
                {DONOR_PROGRAMS[p].label}
              </option>
            ))}
          </select>
        )}
      </td>
      <td className="px-4 py-3">
        <div className="flex items-center gap-2">
          <a
            href={`${TESTNET_EXPLORER_URL}/accounts/${wallet.address}`}
            target="_blank"
            rel="noopener noreferrer"
            title={wallet.address}
            className="font-mono text-xs text-blue-600 hover:underline"
          >
            {wallet.address.slice(0, 8)}…{wallet.address.slice(-6)}
          </a>
          <CopyButton value={wallet.address} />
        </div>
      </td>
      <td className="px-4 py-3">
        <div className="flex items-center gap-2">
          <code className="font-mono text-xs">
            {showSeed ? wallet.seed : "••••••••••••••••"}
          </code>
          <SmallButton onClick={() => setShowSeed((v) => !v)}>
            {showSeed ? "隠す" : "表示"}
          </SmallButton>
          <CopyButton value={wallet.seed} />
        </div>
      </td>
      <td className="px-4 py-3 text-right tabular-nums">
        {account ? (
          account.exists ? (
            formatAmount(Number(account.xrp).toFixed(2))
          ) : (
            <span className="text-xs text-red-600">アカウントなし</span>
          )
        ) : (
          <span className="text-zinc-300">…</span>
        )}
      </td>
      <td className="px-4 py-3 text-right tabular-nums">
        {isIssuer ? (
          <span className="text-xs text-zinc-400">発行元</span>
        ) : !account ? (
          <span className="text-zinc-300">…</span>
        ) : hasLine ? (
          formatAmount(account.token ?? 0)
        ) : (
          <span className="text-xs text-zinc-400">トラストラインなし</span>
        )}
      </td>
      <td className="px-4 py-3 text-right">
        <div className="flex items-center justify-end gap-2">
          {!isIssuer && issuer && account?.exists && !hasLine && (
            <SmallButton
              disabled={busy !== null}
              onClick={() =>
                perform(key("trust"), "トラストラインの設定", () =>
                  setTrustLine({
                    holderSeed: wallet.seed,
                    issuer: issuer.address,
                  }),
                )
              }
            >
              {busy === key("trust") ? "設定中…" : "トラストライン"}
            </SmallButton>
          )}
          {wallet.role === "donor" && issuer && account?.exists && (
            <SmallButton
              tone="primary"
              disabled={busy !== null}
              onClick={() =>
                perform(key("issue"), `${TOKEN_CODE} の発行`, () =>
                  issueToken({
                    issuerSeed: issuer.seed,
                    holderSeed: wallet.seed,
                    value: ISSUE_AMOUNT,
                  }),
                )
              }
            >
              {busy === key("issue")
                ? "発行中…"
                : `+${formatAmount(ISSUE_AMOUNT)} 発行`}
            </SmallButton>
          )}
          {confirmDelete ? (
            <>
              <SmallButton
                tone="danger"
                disabled={busy !== null}
                onClick={() => removeWallet(wallet.address)}
              >
                seed ごと削除
              </SmallButton>
              <SmallButton onClick={() => setConfirmDelete(false)}>
                やめる
              </SmallButton>
            </>
          ) : (
            <SmallButton
              tone="danger"
              disabled={busy !== null}
              onClick={() => setConfirmDelete(true)}
            >
              削除
            </SmallButton>
          )}
        </div>
      </td>
    </tr>
  );
}
