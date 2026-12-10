"use client";

import {
  useActionState,
  useEffect,
  useState,
  useSyncExternalStore,
} from "react";
import { TESTNET_EXPLORER_URL } from "@/lib/xrpl/client";
import {
  type CreateWalletState,
  createFundedWallet,
  type GeneratedWallet,
} from "./actions";
import {
  addWallet,
  getServerSnapshot,
  getSnapshot,
  removeWallet,
  subscribe,
} from "./wallet-storage";

const initialState: CreateWalletState = { status: "idle" };

export function WalletDashboard() {
  const [state, formAction, pending] = useActionState(
    createFundedWallet,
    initialState,
  );
  const wallets = useSyncExternalStore(
    subscribe,
    getSnapshot,
    getServerSnapshot,
  );

  useEffect(() => {
    if (state.status === "success") {
      addWallet(state.wallet);
    }
  }, [state]);

  const totalBalance = wallets.reduce((sum, w) => sum + w.balance, 0);

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="生成したウォレット" value={`${wallets.length}`} />
        <StatCard
          label="合計残高"
          value={totalBalance.toLocaleString("ja-JP")}
          unit="XRP"
        />
        <StatCard label="ネットワーク" value="Testnet" />
      </div>

      <section className="rounded-lg border border-zinc-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-zinc-200 px-5 py-4">
          <div>
            <h2 className="text-sm font-semibold">ウォレット</h2>
            <p className="mt-1 text-xs leading-5 text-zinc-500">
              生成すると Testnet フォーセットから XRP が自動で入金されます。
              <br />
              一覧はこのブラウザに保存されます。
            </p>
          </div>
          <form action={formAction}>
            <button
              type="submit"
              disabled={pending}
              className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-700 disabled:opacity-50"
            >
              {pending ? "生成中…" : "+ ウォレットを生成"}
            </button>
          </form>
        </div>

        {state.status === "error" && (
          <p
            aria-live="polite"
            className="border-b border-zinc-200 bg-red-50 px-5 py-3 text-sm text-red-700"
          >
            {state.message}
          </p>
        )}

        {wallets.length === 0 ? (
          <p className="px-5 py-12 text-center text-sm text-zinc-400">
            {pending
              ? "ウォレットを生成しています(数秒かかります)…"
              : "まだウォレットがありません。右上のボタンから生成できます。"}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full whitespace-nowrap text-left text-sm">
              <thead className="bg-zinc-50 text-xs text-zinc-500">
                <tr>
                  <th className="px-5 py-2 font-medium">アドレス</th>
                  <th className="px-5 py-2 font-medium">Seed(秘密鍵)</th>
                  <th className="px-5 py-2 text-right font-medium">残高</th>
                  <th className="px-5 py-2 font-medium">生成日時</th>
                  <th className="px-5 py-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {wallets.map((wallet) => (
                  <WalletRow key={wallet.address} wallet={wallet} />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

function StatCard({
  label,
  value,
  unit,
}: {
  label: string;
  value: string;
  unit?: string;
}) {
  return (
    <div className="rounded-lg border border-zinc-200 bg-white p-5">
      <p className="text-xs text-zinc-500">{label}</p>
      <p className="mt-2 text-2xl font-semibold tabular-nums">
        {value}
        {unit && (
          <span className="ml-1 text-sm font-normal text-zinc-500">{unit}</span>
        )}
      </p>
    </div>
  );
}

function WalletRow({ wallet }: { wallet: GeneratedWallet }) {
  const [showSeed, setShowSeed] = useState(false);

  return (
    <tr className="align-middle">
      <td className="px-5 py-3">
        <div className="flex items-center gap-2">
          <code className="font-mono text-xs">{wallet.address}</code>
          <CopyButton value={wallet.address} />
        </div>
      </td>
      <td className="px-5 py-3">
        <div className="flex items-center gap-2">
          <code className="font-mono text-xs">
            {showSeed ? wallet.seed : "••••••••••••••••"}
          </code>
          <button
            type="button"
            onClick={() => setShowSeed((v) => !v)}
            className="rounded border border-zinc-300 px-2 py-0.5 text-xs hover:bg-zinc-50"
          >
            {showSeed ? "隠す" : "表示"}
          </button>
          <CopyButton value={wallet.seed} />
        </div>
      </td>
      <td className="px-5 py-3 text-right tabular-nums">
        {wallet.balance.toLocaleString("ja-JP")}{" "}
        <span className="text-xs text-zinc-500">XRP</span>
      </td>
      <td className="px-5 py-3 text-xs text-zinc-500 tabular-nums">
        {new Date(wallet.createdAt).toLocaleTimeString("ja-JP")}
      </td>
      <td className="px-5 py-3 text-right">
        <a
          href={`${TESTNET_EXPLORER_URL}/accounts/${wallet.address}`}
          target="_blank"
          rel="noopener noreferrer"
          className="text-xs text-blue-600 hover:underline"
        >
          エクスプローラ ↗
        </a>
        <button
          type="button"
          onClick={() => removeWallet(wallet.address)}
          className="ml-3 rounded border border-zinc-300 px-2 py-0.5 text-xs text-red-600 hover:bg-red-50"
        >
          削除
        </button>
      </td>
    </tr>
  );
}

function CopyButton({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    await navigator.clipboard.writeText(value);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  return (
    <button
      type="button"
      onClick={copy}
      className="rounded border border-zinc-300 px-2 py-0.5 text-xs hover:bg-zinc-50"
    >
      {copied ? "コピー済み" : "コピー"}
    </button>
  );
}
