/**
 * Weather Data Market(wellbian)の気温データと条件判定(Determinations)の型と定数。
 * クライアントとサーバーの両方で使うので、ここは純粋な値と関数だけにする。
 * 通信は lib/weather-market-server.ts で行う。
 *
 * 詳細: docs/weather-data-market.md
 */

export const WEATHER_MARKET_URL = "https://weathermarket.io";
export const WEATHER_MARKET_ATTRIBUTION = "Powered by Weather Data Market";

/** 日本の対象都市。値は都市ごとに1つ(空港の観測地点)。 */
export const WEATHER_CITIES = [
  { id: "tokyo", name: "東京", station: "羽田 RJTT" },
  { id: "osaka", name: "大阪", station: "関西 RJBB" },
  { id: "nagoya", name: "名古屋", station: "中部 RJGG" },
  { id: "fukuoka", name: "福岡", station: "福岡 RJFF" },
  { id: "sapporo", name: "札幌", station: "新千歳 RJCC" },
] as const;

export type WeatherCityId = (typeof WEATHER_CITIES)[number]["id"];

export function findWeatherCity(id: string) {
  return WEATHER_CITIES.find((c) => c.id === id);
}

export type ComparisonOp = "gt" | "gte" | "lt" | "lte";

export const OP_LABELS: Record<ComparisonOp, string> = {
  gt: ">",
  gte: "≥",
  lt: "<",
  lte: "≤",
};

/** 判定する条件。今は気温(temp, ℃)だけを使う。 */
export type WeatherCondition = {
  city: WeatherCityId;
  metric: "temp";
  op: ComparisonOp;
  threshold: number;
};

export function describeCondition(c: WeatherCondition) {
  const city = findWeatherCity(c.city);
  return `${city?.name ?? c.city}の気温 ${OP_LABELS[c.op]} ${c.threshold}℃`;
}

export function sameCondition(a: WeatherCondition, b: WeatherCondition) {
  return (
    a.city === b.city &&
    a.metric === b.metric &&
    a.op === b.op &&
    a.threshold === b.threshold
  );
}

/**
 * 判定の結果。
 * - met: 条件を満たした → 受給資格を出せる
 * - not_met: 満たさなかった → 出さない
 * - withheld: 観測が割れた・データ不足などで判定できない → 出さない(再判定を待つ)
 */
export type DeterminationOutcome = "met" | "not_met" | "withheld";

export const OUTCOME_LABELS: Record<DeterminationOutcome, string> = {
  met: "条件を満たした",
  not_met: "条件を満たさない",
  withheld: "判定保留",
};

export type Determination = {
  id: string;
  /** live: Weather Data Market の本物の判定 / mock: このアプリが署名した模擬の判定 */
  source: "live" | "mock";
  status: "open" | "resolved";
  outcome: DeterminationOutcome | null;
  /** 判定元が返した条件。本物の API が返さなかったときは null(確認できない) */
  condition: WeatherCondition | null;
  /** 判定する時刻(UTC の正時、ISO 8601)。返ってこなかったときは null */
  targetHour: string | null;
  label: string | null;
  /** 判定の理由(live は API のレポート) */
  reason: string | null;
  /** 判定に使ったコンセンサス値(℃) */
  value: number | null;
};

/** 無料 API の現在値と3日予報。精算には使えない参考値。 */
export type CityWeather = {
  city: WeatherCityId;
  /** 現在のコンセンサス気温(℃)。取れなければ null */
  temp: number | null;
  humidity: number | null;
  asOf: string | null;
  forecast: { date: string; tmax: number; tmin: number }[];
  error: string | null;
};

export type WeatherSnapshot = {
  cities: CityWeather[];
  fetchedAt: string;
  /** 条件判定に本物の API を使うか(API キーの有無) */
  liveDeterminations: boolean;
};

/** 日時を UTC の正時に切り下げて ISO 8601 にする。 */
export function toTargetHour(ms: number) {
  const d = new Date(ms);
  d.setUTCMinutes(0, 0, 0);
  return d.toISOString().replace(".000Z", "Z");
}

export function compare(value: number, op: ComparisonOp, threshold: number) {
  switch (op) {
    case "gt":
      return value > threshold;
    case "gte":
      return value >= threshold;
    case "lt":
      return value < threshold;
    case "lte":
      return value <= threshold;
  }
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * 判定の対象時刻が、給付のきっかけとして使える範囲にあるかを確かめる。
 * 過去 maxAgeDays 日以内で、allowFuture でなければ現在より前であること。
 * 問題なければ null、あれば理由を返す。
 */
export function targetHourProblem(
  targetHour: string | null,
  input: { now: number; maxAgeDays: number; allowFuture: boolean },
): string | null {
  if (!targetHour) return "判定の対象時刻を確認できません。";
  const t = Date.parse(targetHour);
  if (Number.isNaN(t)) return "判定の対象時刻が不正です。";
  if (!input.allowFuture && t > input.now) {
    return "判定の対象時刻がまだ来ていません。";
  }
  if (t < input.now - input.maxAgeDays * DAY_MS) {
    return `判定の対象時刻が古すぎます(${input.maxAgeDays}日以内の判定が必要です)。`;
  }
  return null;
}
