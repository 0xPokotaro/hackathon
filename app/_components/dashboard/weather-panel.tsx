"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { DISASTERS, type Disaster } from "@/lib/disasters";
import {
  compare,
  type Determination,
  type DeterminationOutcome,
  describeCondition,
  findWeatherCity,
  OUTCOME_LABELS,
  sameCondition,
  targetHourProblem,
  toTargetHour,
  WEATHER_CITIES,
  WEATHER_MARKET_ATTRIBUTION,
  WEATHER_MARKET_URL,
  type WeatherSnapshot,
} from "@/lib/weather-market";
import type { Perform } from "./dashboard";
import {
  clearDeterminationId,
  getServerSnapshot,
  getSnapshot,
  setDeterminationId,
  subscribe,
} from "./determination-storage";
import { Badge, Panel, SmallButton } from "./ui";
import {
  fetchDetermination,
  fetchOracleMode,
  fetchWeather,
  requestDetermination,
} from "./weather-actions";

export type DeterminationState =
  | { status: "loading" }
  | { status: "ok"; value: Determination }
  | { status: "error"; error: string };

export type WeatherOracle = ReturnType<typeof useWeatherOracle>;

/** 気温と判定を読み直す間隔。サーバー側のキャッシュ(10分)に合わせる */
const RELOAD_MS = 10 * 60 * 1000;

function errorMessage(label: string, error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  return `${label}に失敗しました: ${message}`;
}

/** 気温データと、災害ごとの最新の条件判定を読み込む。 */
export function useWeatherOracle() {
  const ids = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const [weather, setWeather] = useState<WeatherSnapshot | null>(null);
  const [weatherError, setWeatherError] = useState<string | null>(null);
  const [weatherLoading, setWeatherLoading] = useState(false);
  /** 条件判定に本物の API を使うか。確認できるまでは null */
  const [live, setLive] = useState<boolean | null>(null);
  const [modeError, setModeError] = useState<string | null>(null);
  const [byId, setById] = useState<Record<string, DeterminationState>>({});
  // 読み込みを始めた判定 ID(同じ ID を重ねて読まないため)
  const requested = useRef(new Set<string>());
  // 定期的な読み直しで、結果待ちの判定だけを選ぶため
  const byIdRef = useRef(byId);
  byIdRef.current = byId;

  const loadWeather = useCallback(async () => {
    setWeatherLoading(true);
    try {
      const res = await fetchWeather();
      if (res.ok) {
        setWeather(res.data);
        setWeatherError(null);
      } else {
        setWeatherError(res.error);
      }
    } catch (error) {
      setWeatherError(errorMessage("気温データの取得", error));
    } finally {
      setWeatherLoading(false);
    }
  }, []);

  const loadMode = useCallback(async () => {
    try {
      const res = await fetchOracleMode();
      if (res.ok) {
        setLive(res.data.liveDeterminations);
        setModeError(null);
      } else {
        setModeError(res.error);
      }
    } catch (error) {
      setModeError(errorMessage("判定モードの確認", error));
    }
  }, []);

  const loadDetermination = useCallback(async (id: string) => {
    requested.current.add(id);
    setById((prev) =>
      prev[id]?.status === "ok"
        ? prev
        : { ...prev, [id]: { status: "loading" } },
    );
    let next: DeterminationState;
    try {
      const res = await fetchDetermination(id);
      next = res.ok
        ? { status: "ok", value: res.data }
        : { status: "error", error: res.error };
    } catch (error) {
      next = { status: "error", error: errorMessage("条件判定の確認", error) };
    }
    setById((prev) => ({ ...prev, [id]: next }));
  }, []);

  const recordDetermination = useCallback(
    (disasterId: string, det: Determination) => {
      requested.current.add(det.id);
      setById((prev) => ({ ...prev, [det.id]: { status: "ok", value: det } }));
      setDeterminationId(disasterId, det.id);
    },
    [],
  );

  const forgetDetermination = useCallback((disasterId: string) => {
    clearDeterminationId(disasterId);
  }, []);

  useEffect(() => {
    loadWeather();
    loadMode();
  }, [loadWeather, loadMode]);

  // 気温と、結果待ち(open)の本物の判定を定期的に読み直す
  useEffect(() => {
    const timer = setInterval(() => {
      loadWeather();
      for (const [id, state] of Object.entries(byIdRef.current)) {
        if (state.status === "ok" && state.value.status === "open") {
          loadDetermination(id);
        }
      }
    }, RELOAD_MS);
    return () => clearInterval(timer);
  }, [loadWeather, loadDetermination]);

  useEffect(() => {
    for (const id of Object.values(ids)) {
      if (!requested.current.has(id)) loadDetermination(id);
    }
  }, [ids, loadDetermination]);

  const determinationFor = (disasterId: string) => {
    const id = ids[disasterId];
    if (!id) return null;
    return { id, state: byId[id] ?? ({ status: "loading" } as const) };
  };

  return {
    weather,
    weatherError,
    weatherLoading,
    live,
    modeError,
    loadWeather,
    loadMode,
    loadDetermination,
    recordDetermination,
    forgetDetermination,
    determinationFor,
  };
}

/** 気象条件の判定が「条件を満たした」で確定していれば、その判定 ID を返す。 */
export function metDeterminationId(
  oracle: WeatherOracle,
  disaster: Disaster,
): string | null {
  const d = oracle.determinationFor(disaster.id);
  if (d?.state.status !== "ok") return null;
  const v = d.state.value;
  // サーバー(applyForDisaster)と同じ基準で、使える判定かを見る
  const usable =
    v.status === "resolved" &&
    v.outcome === "met" &&
    v.condition !== null &&
    disaster.weatherTrigger !== undefined &&
    sameCondition(v.condition, disaster.weatherTrigger) &&
    (v.label === null || v.label === disaster.id) &&
    targetHourProblem(v.targetHour, {
      now: Date.now(),
      maxAgeDays: disaster.supportDays,
      allowFuture: false,
    }) === null;
  return usable ? v.id : null;
}

const OUTCOME_TONES: Record<DeterminationOutcome, "green" | "zinc" | "amber"> =
  {
    met: "green",
    not_met: "zinc",
    withheld: "amber",
  };

function formatTemp(v: number | null) {
  return v === null ? "—" : v.toFixed(1);
}

function formatJst(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("ja-JP", {
    timeZone: "Asia/Tokyo",
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/**
 * 被害オラクル(熱波): Weather Data Market の気温データと条件判定。
 * 判定が「条件を満たした」になった災害だけ、自治体が受給資格を発行できる。
 */
export function WeatherPanel({
  oracle,
  busy,
  perform,
}: {
  oracle: WeatherOracle;
  busy: string | null;
  perform: Perform;
}) {
  const { weather, weatherError, weatherLoading, loadWeather } = oracle;
  const triggers = DISASTERS.filter((d) => d.weatherTrigger);

  return (
    <Panel
      title="被害オラクル(気温・Weather Data Market)"
      description={
        <>
          Weather Data Market の気温データで熱波を判定する。条件判定の結果が
          「条件を満たした」になるまで、自治体はその災害の受給資格を発行しない。
        </>
      }
      action={
        <SmallButton onClick={loadWeather} disabled={weatherLoading}>
          {weatherLoading ? "取得中…" : "気温を再取得"}
        </SmallButton>
      }
    >
      <div className="space-y-5 px-5 py-4">
        <div>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="text-xs font-semibold text-zinc-700">
              現在の気温(無料 API・参考値)
            </h3>
            <p className="text-xs text-zinc-400">
              精算には使わない値。10分ごとに自動で再取得
              {weather && `(取得 ${formatJst(weather.fetchedAt)})`}
            </p>
          </div>
          {weatherError && (
            <p className="mt-2 text-xs text-red-600">{weatherError}</p>
          )}
          <div className="mt-2 grid gap-2 sm:grid-cols-3 xl:grid-cols-5">
            {WEATHER_CITIES.map((c) => {
              const w = weather?.cities.find((x) => x.city === c.id);
              const trigger = triggers.find(
                (d) => d.weatherTrigger?.city === c.id,
              )?.weatherTrigger;
              return (
                <div
                  key={c.id}
                  className={`rounded-md border p-3 ${
                    trigger
                      ? "border-orange-200 bg-orange-50/50"
                      : "border-zinc-200"
                  }`}
                >
                  <p className="text-xs font-medium">
                    {c.name}
                    <span className="ml-1 font-normal text-zinc-400">
                      {c.station}
                    </span>
                  </p>
                  <p className="mt-1 text-xl font-semibold tabular-nums">
                    {formatTemp(w?.temp ?? null)}
                    <span className="ml-0.5 text-xs font-normal text-zinc-500">
                      ℃
                    </span>
                  </p>
                  {w?.error && (
                    <p className="mt-1 text-xs text-red-600">取得できません</p>
                  )}
                  {trigger && w && w.forecast.length > 0 && (
                    <ul className="mt-2 space-y-0.5 text-xs text-zinc-500">
                      {w.forecast.map((f) => {
                        const hot = compare(
                          f.tmax,
                          trigger.op,
                          trigger.threshold,
                        );
                        return (
                          <li key={f.date} className="flex justify-between">
                            <span>{f.date.slice(5).replace("-", "/")}</span>
                            <span
                              className={`tabular-nums ${hot ? "font-medium text-red-600" : ""}`}
                            >
                              {formatTemp(f.tmax)} / {formatTemp(f.tmin)}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              );
            })}
          </div>
          <p className="mt-1 text-xs text-zinc-400">
            オレンジの都市は災害の判定に使う観測地点。予報は最高 / 最低(℃)。
          </p>
        </div>

        <div>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="text-xs font-semibold text-zinc-700">
              条件判定(Determinations)
            </h3>
            {oracle.live !== null && (
              <Badge tone={oracle.live ? "blue" : "amber"}>
                {oracle.live ? "本物の判定 API" : "模擬判定(API キー未設定)"}
              </Badge>
            )}
          </div>
          {oracle.modeError && (
            <div className="mt-2 flex items-center gap-2 text-xs text-red-600">
              <span>{oracle.modeError}</span>
              <SmallButton onClick={oracle.loadMode}>再確認</SmallButton>
            </div>
          )}
          <div className="mt-2 space-y-3">
            {triggers.map((d) => (
              <TriggerRow
                key={d.id}
                disaster={d}
                oracle={oracle}
                live={oracle.live}
                busy={busy}
                perform={perform}
              />
            ))}
          </div>
        </div>

        <p className="text-xs text-zinc-500">
          <a
            href={WEATHER_MARKET_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="text-blue-600 hover:underline"
          >
            {WEATHER_MARKET_ATTRIBUTION} ↗
          </a>
        </p>
      </div>
    </Panel>
  );
}

function TriggerRow({
  disaster,
  oracle,
  live,
  busy,
  perform,
}: {
  disaster: Disaster;
  oracle: WeatherOracle;
  /** 判定モードが確認できるまでは null。その間は依頼できない */
  live: boolean | null;
  busy: string | null;
  perform: Perform;
}) {
  const trigger = disaster.weatherTrigger;
  const [targetLocal, setTargetLocal] = useState("");
  const [mockOutcome, setMockOutcome] = useState<DeterminationOutcome>("met");
  if (!trigger) return null;

  const current = oracle.determinationFor(disaster.id);
  const key = `determination-${disaster.id}`;
  const city = findWeatherCity(trigger.city);

  const submit = () => {
    // 空欄なら直前の正時で判定する
    const target = targetLocal
      ? new Date(targetLocal).getTime()
      : Date.now() - 60 * 60 * 1000;
    perform(
      key,
      "条件判定の依頼",
      async () => {
        const res = await requestDetermination({
          disasterId: disaster.id,
          targetHour: toTargetHour(target),
          mockOutcome,
        });
        if (res.ok) oracle.recordDetermination(disaster.id, res.data);
        return res;
      },
      {
        // 判定はチェーンを触らないので、XRPL の読み直しは要らない
        refreshChain: false,
        successText: (data) => {
          const d = data as Determination;
          return d.status === "resolved" && d.outcome
            ? `条件判定の結果: ${d.outcome}(${OUTCOME_LABELS[d.outcome]})`
            : "条件判定を依頼しました。対象時刻の後の毎時処理で結果が出ます。";
        },
      },
    );
  };

  return (
    <div className="rounded-md border border-zinc-200 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs font-medium">{disaster.name}</p>
          <p className="mt-0.5 text-xs text-zinc-500">
            条件: {describeCondition(trigger)}({city?.station})
          </p>
        </div>
        <DeterminationStatus
          disasterId={disaster.id}
          current={current}
          oracle={oracle}
        />
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
        <label className="flex items-center gap-1 text-zinc-600">
          判定する時刻
          <input
            type="datetime-local"
            step={3600}
            value={targetLocal}
            onChange={(e) => setTargetLocal(e.target.value)}
            className="rounded border border-zinc-300 px-1.5 py-0.5"
          />
        </label>
        {live === false && (
          <label className="flex items-center gap-1 text-zinc-600">
            模擬の結果
            <select
              value={mockOutcome}
              onChange={(e) =>
                setMockOutcome(e.target.value as DeterminationOutcome)
              }
              className="rounded border border-zinc-300 px-1.5 py-0.5"
            >
              {(Object.keys(OUTCOME_LABELS) as DeterminationOutcome[]).map(
                (o) => (
                  <option key={o} value={o}>
                    {o}({OUTCOME_LABELS[o]})
                  </option>
                ),
              )}
            </select>
          </label>
        )}
        <SmallButton
          tone="primary"
          disabled={busy !== null || live === null}
          onClick={submit}
        >
          {busy === key ? "依頼中…" : "判定を依頼"}
        </SmallButton>
        <span className="text-zinc-400">
          空欄なら直前の正時。UTC の正時に切り下げて判定する。
          {live === false && "模擬判定では過去の時刻だけ指定できる。"}
          {`過去${disaster.supportDays}日より前の判定は給付に使えない。`}
        </span>
      </div>
    </div>
  );
}

function DeterminationStatus({
  disasterId,
  current,
  oracle,
}: {
  disasterId: string;
  current: ReturnType<WeatherOracle["determinationFor"]>;
  oracle: WeatherOracle;
}) {
  if (!current) return <Badge tone="zinc">判定なし</Badge>;
  const { id, state } = current;
  if (state.status === "loading") {
    return <span className="text-xs text-zinc-400">判定を確認中…</span>;
  }
  if (state.status === "error") {
    return (
      <div className="flex items-center gap-2 text-xs">
        <span className="max-w-xs text-red-600">{state.error}</span>
        <SmallButton onClick={() => oracle.loadDetermination(id)}>
          再確認
        </SmallButton>
        <SmallButton onClick={() => oracle.forgetDetermination(disasterId)}>
          消去
        </SmallButton>
      </div>
    );
  }
  const d = state.value;
  return (
    <div className="max-w-md text-right text-xs">
      <div className="flex items-center justify-end gap-2">
        <Badge tone={d.source === "live" ? "blue" : "violet"}>
          {d.source === "live" ? "本物" : "模擬"}
        </Badge>
        {d.status === "resolved" && d.outcome ? (
          <Badge tone={OUTCOME_TONES[d.outcome]}>
            {d.outcome}({OUTCOME_LABELS[d.outcome]})
          </Badge>
        ) : (
          <Badge tone="blue">判定待ち</Badge>
        )}
        {d.status === "open" && (
          <SmallButton onClick={() => oracle.loadDetermination(id)}>
            結果を確認
          </SmallButton>
        )}
      </div>
      <p className="mt-1 text-zinc-500">
        対象 {d.targetHour ? `${formatJst(d.targetHour)}(JST)` : "不明"}
        {!d.condition && " / 条件を確認できません"}
        {d.value !== null && ` / 観測値 ${formatTemp(d.value)}℃`}
      </p>
      {d.reason && <p className="mt-0.5 text-zinc-400">{d.reason}</p>}
    </div>
  );
}
