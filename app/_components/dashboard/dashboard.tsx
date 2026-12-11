"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { TOKEN_CODE } from "@/lib/xrpl/token";
import { fetchDashboard } from "./actions";
import { EscrowPanel, escrowStatus } from "./escrow-panel";
import { KycPanel } from "./kyc-panel";
import { SetupPanel } from "./setup-panel";
import type { ActionResult, DashboardData } from "./types";
import { formatAmount, StatCard, TxLink } from "./ui";
import { WalletPanel } from "./wallet-panel";
import { getServerSnapshot, getSnapshot, subscribe } from "./wallet-storage";

type Notice = { kind: "success" | "error"; text: string; hash?: string };

/** Server Action を実行し、結果の通知とチェーンの再読み込みをまとめて行う。 */
export type Perform = (
  key: string,
  label: string,
  fn: () => Promise<ActionResult<unknown>>,
) => Promise<boolean>;

const EMPTY_DATA: DashboardData = {
  accounts: [],
  escrows: [],
  credentials: [],
};
const AUTO_REFRESH_MS = 20_000;

export function Dashboard() {
  const wallets = useSyncExternalStore(
    subscribe,
    getSnapshot,
    getServerSnapshot,
  );
  const [data, setData] = useState<DashboardData>(EMPTY_DATA);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [now, setNow] = useState(0);

  const issuer = wallets.find((w) => w.role === "issuer") ?? null;
  const kycIssuer = wallets.find((w) => w.role === "kyc") ?? null;
  const municipality = wallets.find((w) => w.role === "municipality") ?? null;
  const addresses = wallets.map((w) => w.address).join(",");
  const escrowOwners = wallets
    .filter((w) => w.role === "donor" || w.role === "beneficiary")
    .map((w) => w.address)
    .join(",");
  const credentialSubjects = wallets
    .filter((w) => w.role === "beneficiary")
    .map((w) => w.address)
    .join(",");
  const issuerAddress = issuer?.address ?? null;

  // 遅れて返ってきた古い読み込み結果で、新しい結果を上書きしないための連番
  const requestId = useRef(0);

  const refresh = useCallback(async () => {
    const id = ++requestId.current;
    if (!addresses) {
      setData(EMPTY_DATA);
      return;
    }
    setLoading(true);
    const res = await fetchDashboard({
      addresses: addresses.split(","),
      issuer: issuerAddress,
      escrowOwners: escrowOwners ? escrowOwners.split(",") : [],
      credentialSubjects: credentialSubjects
        ? credentialSubjects.split(",")
        : [],
    });
    if (id !== requestId.current) return;
    setLoading(false);
    if (res.ok) setData(res.data);
    else setNotice({ kind: "error", text: res.error });
  }, [addresses, issuerAddress, escrowOwners, credentialSubjects]);

  useEffect(() => {
    refresh();
    const id = setInterval(refresh, AUTO_REFRESH_MS);
    return () => clearInterval(id);
  }, [refresh]);

  // 残り時間と Escrow の状態を毎秒更新する
  useEffect(() => {
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const perform: Perform = async (key, label, fn) => {
    setBusy(key);
    setNotice(null);
    const res = await fn();
    setBusy(null);
    if (res.ok) {
      setNotice({
        kind: "success",
        text: `${label}が完了しました。`,
        hash: typeof res.data === "string" ? res.data : undefined,
      });
    } else {
      setNotice({ kind: "error", text: res.error });
    }
    await refresh();
    return res.ok;
  };

  const accounts = useMemo(
    () => new Map(data.accounts.map((a) => [a.address, a])),
    [data.accounts],
  );

  const stats = useMemo(() => {
    const sum = { allocated: 0, finished: 0, expired: 0, cancelled: 0 };
    const count = { allocated: 0, finished: 0, expired: 0, cancelled: 0 };
    for (const e of data.escrows) {
      if (e.currency !== TOKEN_CODE) continue;
      const status = escrowStatus(e, now);
      const key =
        status === "finished"
          ? "finished"
          : status === "cancelled"
            ? "cancelled"
            : status === "expired"
              ? "expired"
              : "allocated";
      sum[key] += Number(e.value);
      count[key] += 1;
    }
    return { sum, count };
  }, [data.escrows, now]);

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="配分中"
          value={formatAmount(stats.sum.allocated)}
          unit={TOKEN_CODE}
          note={`${stats.count.allocated} 件の Escrow`}
          tone="blue"
        />
        <StatCard
          label="給付済み"
          value={formatAmount(stats.sum.finished)}
          unit={TOKEN_CODE}
          note={`${stats.count.finished} 件`}
          tone="green"
        />
        <StatCard
          label="期限切れ(返還待ち)"
          value={formatAmount(stats.sum.expired)}
          unit={TOKEN_CODE}
          note={`${stats.count.expired} 件`}
          tone="red"
        />
        <StatCard
          label="返還済み"
          value={formatAmount(stats.sum.cancelled)}
          unit={TOKEN_CODE}
          note={`${stats.count.cancelled} 件`}
          tone="zinc"
        />
      </div>

      {notice && (
        <div
          aria-live="polite"
          className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-4 py-3 text-sm ${
            notice.kind === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-red-200 bg-red-50 text-red-700"
          }`}
        >
          <span>{notice.text}</span>
          <span className="flex items-center gap-3">
            {notice.hash && (
              <TxLink hash={notice.hash} label="トランザクション" />
            )}
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="text-xs opacity-60 hover:opacity-100"
            >
              閉じる
            </button>
          </span>
        </div>
      )}

      <SetupPanel
        wallets={wallets}
        accounts={accounts}
        busy={busy}
        perform={perform}
      />

      <KycPanel
        wallets={wallets}
        credentials={data.credentials}
        kycIssuer={kycIssuer}
        municipality={municipality}
        now={now}
        busy={busy}
        perform={perform}
      />

      <EscrowPanel
        wallets={wallets}
        accounts={accounts}
        escrows={data.escrows}
        credentials={data.credentials}
        issuer={issuer}
        kycIssuer={kycIssuer}
        municipality={municipality}
        now={now}
        busy={busy}
        perform={perform}
      />

      <WalletPanel
        wallets={wallets}
        accounts={accounts}
        issuer={issuer}
        busy={busy}
        loading={loading}
        perform={perform}
        onRefresh={refresh}
      />
    </div>
  );
}
