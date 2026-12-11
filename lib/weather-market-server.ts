/**
 * Weather Data Market との通信(サーバー専用)。
 *
 * - 現在値と3日予報は無料 API から取る。1時間120リクエストの制限があるので、
 *   最新の1件だけをメモリに10分キャッシュする(利用規約で禁じられている「履歴として貯める」ことはしない)。
 * - 条件判定は有料。環境変数 WEATHER_MARKET_API_KEY があれば本物の API を使う。
 *   無い場合は模擬の判定を作る。模擬の結果は操作する人が選ぶ
 *   (無料の値を繰り返し取って判定を推測することは利用規約で禁じられているため)。
 *   模擬の判定はサーバーの秘密鍵で署名し、ID に埋め込む。改ざんされた ID は受け付けない。
 */
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import {
  type CityWeather,
  type Determination,
  type DeterminationOutcome,
  findWeatherCity,
  WEATHER_MARKET_URL,
  type WeatherCityId,
  type WeatherCondition,
} from "./weather-market";

const CACHE_TTL_MS = 10 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 10_000;

// 開発中のホットリロードでモジュールが読み直されても、キャッシュと秘密鍵を保つ
const store = globalThis as typeof globalThis & {
  __weatherCache?: Map<string, { at: number; value: unknown }>;
  __weatherMockSecret?: Buffer;
};
if (!store.__weatherCache) store.__weatherCache = new Map();
const cache = store.__weatherCache;

function apiKey() {
  return process.env.WEATHER_MARKET_API_KEY || null;
}

export function hasLiveDeterminations() {
  return apiKey() !== null;
}

async function request(
  path: string,
  init: { method?: "GET" | "POST"; body?: unknown; auth?: boolean } = {},
): Promise<unknown> {
  const headers: Record<string, string> = { accept: "application/json" };
  if (init.body !== undefined) headers["content-type"] = "application/json";
  if (init.auth) {
    const key = apiKey();
    if (!key) throw new Error("WEATHER_MARKET_API_KEY が設定されていません。");
    headers["x-api-key"] = key;
  }
  const res = await fetch(`${WEATHER_MARKET_URL}${path}`, {
    method: init.method ?? "GET",
    headers,
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    cache: "no-store",
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(
      `Weather Data Market が ${res.status} を返しました${text ? `: ${text.slice(0, 200)}` : ""}`,
    );
  }
  return res.json();
}

async function cachedGet(path: string) {
  const hit = cache.get(path);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.value;
  const value = await request(path);
  cache.set(path, { at: Date.now(), value });
  return value;
}

function asRecord(v: unknown): Record<string, unknown> {
  return typeof v === "object" && v !== null
    ? (v as Record<string, unknown>)
    : {};
}

function asNumber(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

function asString(v: unknown): string | null {
  return typeof v === "string" ? v : null;
}

/** 無料 API から、1都市の現在値と3日予報を取る。失敗しても例外にせず error に入れる。 */
export async function getCityWeather(
  city: WeatherCityId,
  withForecast: boolean,
): Promise<CityWeather> {
  const result: CityWeather = {
    city,
    temp: null,
    humidity: null,
    asOf: null,
    forecast: [],
    error: null,
  };
  try {
    const index = asRecord(await cachedGet(`/api/v1/index?city=${city}`));
    const row = (Array.isArray(index.cities) ? index.cities : [])
      .map(asRecord)
      .find((c) => c.city === city);
    const values = asRecord(row?.index);
    result.temp = asNumber(values.temp);
    result.humidity = asNumber(values.humi);
    result.asOf = asString(index.asOf);
    if (withForecast) {
      const fc = asRecord(await cachedGet(`/api/v1/forecast?city=${city}`));
      result.forecast = (Array.isArray(fc.forecast) ? fc.forecast : [])
        .map(asRecord)
        .flatMap((d) => {
          const date = asString(d.date);
          const tmax = asNumber(d.tmax);
          const tmin = asNumber(d.tmin);
          return date && tmax !== null && tmin !== null
            ? [{ date, tmax, tmin }]
            : [];
        });
    }
  } catch (error) {
    result.error = error instanceof Error ? error.message : String(error);
  }
  return result;
}

// ---- 条件判定 ----

const MOCK_PREFIX = "mock.";

function mockSecret() {
  const env = process.env.WEATHER_ORACLE_SECRET;
  if (env) return Buffer.from(env);
  // 未設定ならプロセスごとの乱数。サーバーを再起動すると、それまでの模擬判定は検証できなくなる
  store.__weatherMockSecret ??= randomBytes(32);
  return store.__weatherMockSecret;
}

function sign(payload: string) {
  return createHmac("sha256", mockSecret()).update(payload).digest("base64url");
}

type MockPayload = {
  condition: WeatherCondition;
  targetHour: string;
  label: string | null;
  outcome: DeterminationOutcome;
};

const MOCK_REASONS: Record<DeterminationOutcome, string> = {
  met: "模擬の判定: 条件を満たしたものとして扱う(実データではない)。",
  not_met: "模擬の判定: 条件を満たさなかったものとして扱う(実データではない)。",
  withheld:
    "模擬の判定: 観測が割れたなどで判定できなかったものとして扱う(実データではない)。",
};

function mockDetermination(id: string, p: MockPayload): Determination {
  return {
    id,
    source: "mock",
    status: "resolved",
    outcome: p.outcome,
    condition: p.condition,
    targetHour: p.targetHour,
    label: p.label,
    reason: MOCK_REASONS[p.outcome],
    value: null,
  };
}

function parseLive(raw: unknown, fallback?: MockPayload): Determination {
  const r = asRecord(raw);
  const c = asRecord(r.condition);
  const report = asRecord(r.report);
  const outcome = asString(r.outcome);
  const city = asString(c.city) ?? fallback?.condition.city;
  const op = asString(c.op) ?? fallback?.condition.op;
  const threshold = asNumber(c.threshold) ?? fallback?.condition.threshold;
  const id = asString(r.id);
  if (!id || !city || !findWeatherCity(city) || !op || threshold == null) {
    throw new Error("判定の応答を読めませんでした。");
  }
  return {
    id,
    source: "live",
    status: asString(r.status) === "resolved" ? "resolved" : "open",
    outcome:
      outcome === "met" || outcome === "not_met" || outcome === "withheld"
        ? outcome
        : null,
    condition: {
      city: city as WeatherCityId,
      metric: "temp",
      op: op as WeatherCondition["op"],
      threshold,
    },
    targetHour:
      asString(c.targetHour) ??
      asString(r.targetHour) ??
      fallback?.targetHour ??
      "",
    label: asString(r.label) ?? asString(c.label) ?? fallback?.label ?? null,
    reason: asString(report.reason) ?? asString(r.next),
    value: asNumber(report.value),
  };
}

/**
 * 判定を依頼する。API キーがあれば本物の API に登録し(結果は対象時刻の後の毎時処理で出る)、
 * 無ければ指定された結果で模擬の判定をすぐに作る。
 */
export async function openDetermination(input: {
  condition: WeatherCondition;
  targetHour: string;
  label: string | null;
  mockOutcome: DeterminationOutcome;
}): Promise<Determination> {
  if (hasLiveDeterminations()) {
    const body = {
      ...input.condition,
      targetHour: input.targetHour,
      ...(input.label ? { label: input.label } : {}),
    };
    const raw = await request("/api/v1/determinations", {
      method: "POST",
      body,
      auth: true,
    });
    return parseLive(raw, { ...input, outcome: "withheld" });
  }
  const payload: MockPayload = {
    condition: input.condition,
    targetHour: input.targetHour,
    label: input.label,
    outcome: input.mockOutcome,
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const id = `${MOCK_PREFIX}${encoded}.${sign(encoded)}`;
  return mockDetermination(id, payload);
}

/** 判定の現在の状態を読む。模擬の判定は署名を確かめてから中身を返す。 */
export async function readDetermination(id: string): Promise<Determination> {
  if (id.startsWith(MOCK_PREFIX)) {
    // 本物の API を使う設定のときは、模擬の判定を受け付けない
    if (hasLiveDeterminations()) {
      throw new Error(
        "本物の判定 API を使う設定では、模擬の判定は使えません。",
      );
    }
    const [encoded, signature] = id.slice(MOCK_PREFIX.length).split(".");
    const expected = Buffer.from(sign(encoded ?? ""));
    const actual = Buffer.from(signature ?? "");
    if (
      !encoded ||
      expected.length !== actual.length ||
      !timingSafeEqual(expected, actual)
    ) {
      throw new Error(
        "模擬の判定の署名を確認できません(サーバーの再起動で秘密鍵が変わった可能性があります)。",
      );
    }
    const payload = JSON.parse(
      Buffer.from(encoded, "base64url").toString(),
    ) as MockPayload;
    return mockDetermination(id, payload);
  }
  if (!/^[\w-]+$/.test(id)) throw new Error("判定 ID の形式が不正です。");
  return parseLive(
    await request(`/api/v1/determinations/${id}`, { auth: true }),
  );
}
