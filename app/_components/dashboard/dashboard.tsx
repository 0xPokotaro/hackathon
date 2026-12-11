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
import { DonorPanel } from "./donor-panel";
import { EscrowPanel, escrowStatus } from "./escrow-panel";
import { KycPanel } from "./kyc-panel";
import { SetupPanel } from "./setup-panel";
import type { ActionResult, DashboardData, StoredWallet } from "./types";
import { formatAmount, StatCard, TxLink } from "./ui";
import { WalletPanel } from "./wallet-panel";
import { getServerSnapshot, getSnapshot, subscribe } from "./wallet-storage";
import { useWeatherOracle, WeatherPanel } from "./weather-panel";
import { ZonePanel } from "./zone-panel";

type Notice = { kind: "success" | "error"; text: string; hash?: string };

export type PerformOptions = {
  /** 終わった後にチェーンを読み直すか(既定: true)。チェーンを触らない操作では false にする */
  refreshChain?: boolean;
  /** 成功したときの通知文。省略すると「<label>が完了しました。」 */
  successText?: (data: unknown) => string;
};

/** Server Action を実行し、結果の通知とチェーンの再読み込みをまとめて行う。 */
export type Perform = (
  key: string,
  label: string,
  fn: () => Promise<ActionResult<unknown>>,
  options?: PerformOptions,
) => Promise<boolean>;

const EMPTY_DATA: DashboardData = {
  accounts: [],
  escrows: [],
  credentials: [],
};
const AUTO_REFRESH_MS = 20_000;
/**
 * 操作の後にもう一度読み直すまでの時間。Testnet の接続先は複数ノードに振り分けられ、
 * 新しく繋いだノードが直前のレジャーにまだ追いついていないことがあるため。
 */
const FOLLOW_UP_REFRESH_MS = 5_000;

/** チェーンから読む対象をウォレット一覧から決める。 */
function buildQuery(wallets: StoredWallet[]) {
  return {
    addresses: wallets.map((w) => w.address),
    issuer: wallets.find((w) => w.role === "issuer")?.address ?? null,
    escrowAccounts: wallets
      .filter((w) => w.role === "donor" || w.role === "beneficiary")
      .map((w) => w.address),
    credentialSubjects: wallets
      .filter((w) => w.role === "beneficiary")
      .map((w) => w.address),
  };
}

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
  const oracle = useWeatherOracle();

  const issuer = wallets.find((w) => w.role === "issuer") ?? null;
  const kycIssuer = wallets.find((w) => w.role === "kyc") ?? null;
  const municipality = wallets.find((w) => w.role === "municipality") ?? null;
  // 読む対象が変わったときだけ読み直すためのキー
  const queryKey = JSON.stringify(buildQuery(wallets));

  // 遅れて返ってきた古い読み込み結果で、新しい結果を上書きしないための連番
  const requestId = useRef(0);

  // 読む対象は呼ばれた時点のストアから取る。操作の直後(ウォレット追加の直後など)に
  // 呼ばれても、古いウォレット一覧で読み直すことがない
  const refresh = useCallback(async () => {
    const id = ++requestId.current;
    const query = buildQuery(getSnapshot());
    if (query.addresses.length === 0) {
      setLoading(false);
      setData(EMPTY_DATA);
      return;
    }
    setLoading(true);
    const res = await fetchDashboard(query);
    if (id !== requestId.current) return;
    setLoading(false);
    if (res.ok) setData(res.data);
    else setNotice({ kind: "error", text: res.error });
  }, []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: 読む対象(queryKey)が変わったら読み直す
  useEffect(() => {
    refresh();
  }, [queryKey, refresh]);

  useEffect(() => {
    const id = setInterval(refresh, AUTO_REFRESH_MS);
    return () => clearInterval(id);
  }, [refresh]);

  // 残り時間と Escrow の状態を毎秒更新する
  useEffect(() => {
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const perform: Perform = async (key, label, fn, options) => {
    setBusy(key);
    setNotice(null);
    const res = await fn();
    setBusy(null);
    if (res.ok) {
      setNotice({
        kind: "success",
        text: options?.successText?.(res.data) ?? `${label}が完了しました。`,
        hash: typeof res.data === "string" ? res.data : undefined,
      });
    } else {
      setNotice({ kind: "error", text: res.error });
    }
    if (options?.refreshChain !== false) {
      await refresh();
      setTimeout(refresh, FOLLOW_UP_REFRESH_MS);
    }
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

      <WeatherPanel oracle={oracle} busy={busy} perform={perform} />

      <ZonePanel />

      <KycPanel
        wallets={wallets}
        credentials={data.credentials}
        kycIssuer={kycIssuer}
        municipality={municipality}
        oracle={oracle}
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

      <DonorPanel
        wallets={wallets}
        accounts={accounts}
        escrows={data.escrows}
        now={now}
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
