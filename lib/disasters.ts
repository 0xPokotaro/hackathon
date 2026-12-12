/**
 * デモ用の災害データ(すべて架空・合成データ)。
 * エリアごとの被害区分は固定せず、観測データから被害オラクル(lib/damage-oracle.ts)が決める。
 */
import type { SignalDefinition } from "./damage-oracle";
import type { PayoutRule } from "./payout-rules";
import type { WeatherCondition } from "./weather-market";

export type Severity = "SEVERE" | "MODERATE";

export const SEVERITY_LABELS: Record<Severity, string> = {
  SEVERE: "重度",
  MODERATE: "中度",
};

export const AREAS = ["北区", "中央区", "南区"] as const;
export type Area = (typeof AREAS)[number];

export type Disaster = {
  id: string;
  name: string;
  /** 被害オラクルが使うデータの定義 */
  signals: SignalDefinition[];
  /** エリアごとの観測値(signal id → 値)。載っていないエリアは対象外 */
  zones: Partial<Record<Area, Record<string, number>>>;
  /** 受給資格(Credential)の有効日数 */
  supportDays: number;
  /** 給付額のルール(基本額・被害区分の係数・繰り返し被災の上乗せ・世帯ごとの上限) */
  payout: PayoutRule;
  /**
   * 気象条件のきっかけ。あれば、Weather Data Market の条件判定が met になるまで
   * 自治体は受給資格を発行しない。
   */
  weatherTrigger?: WeatherCondition;
};

export const DISASTERS: Disaster[] = [
  {
    id: "2026-HEATWAVE",
    name: "架空市 熱波災害 2026",
    signals: [
      {
        id: "lst",
        label: "地表面温度(日中の最高)",
        unit: "℃",
        source: "衛星の熱赤外観測",
        low: 32,
        high: 45,
        prior: 0.8,
      },
      {
        id: "sensor",
        label: "地上センサーの最高気温",
        unit: "℃",
        source: "街区の気象センサー網",
        low: 30,
        high: 40,
        prior: 0.9,
      },
      {
        id: "ems",
        label: "熱中症の救急搬送",
        unit: "人/1万人",
        source: "消防の搬送記録",
        low: 0,
        high: 10,
        prior: 0.7,
      },
      {
        id: "reports",
        label: "位置情報付きの被害報告",
        unit: "件",
        source: "住民アプリ(だれでも投稿できる)",
        low: 0,
        high: 50,
        prior: 0.4,
      },
    ],
    zones: {
      北区: { lst: 44, sensor: 38.5, ems: 8.2, reports: 41 },
      中央区: { lst: 39, sensor: 36, ems: 4.5, reports: 18 },
      // 被害報告だけが多い(水増しの疑い)。単純な平均なら中度になるが、
      // ほかのデータと食い違うので報告の信頼度が下がり、対象外になる
      南区: { lst: 35, sensor: 34, ems: 1, reports: 50 },
    },
    supportDays: 30,
    payout: {
      base: 100,
      severityMultiplier: { SEVERE: 2.5, MODERATE: 1 },
      repeatBonus: 80,
      householdCap: 300,
    },
    // 架空市の気温は、最寄りの観測地点として東京(羽田)の値で判定する
    weatherTrigger: { city: "tokyo", metric: "temp", op: "gte", threshold: 35 },
  },
  {
    id: "2026-FLOOD",
    name: "架空市 豪雨災害 2026",
    signals: [
      {
        id: "extent",
        label: "浸水面積の割合",
        unit: "%",
        source: "衛星レーダー(SAR)の浸水域",
        low: 0,
        high: 40,
        prior: 0.85,
      },
      {
        id: "level",
        label: "河川水位(氾濫危険水位からの超過)",
        unit: "m",
        source: "河川の水位計",
        low: 0,
        high: 2,
        prior: 0.9,
      },
      {
        id: "rain",
        label: "24時間降水量",
        unit: "mm",
        source: "気象レーダー",
        low: 80,
        high: 300,
        prior: 0.7,
      },
      {
        id: "reports",
        label: "位置情報付きの被害報告",
        unit: "件",
        source: "住民アプリ(だれでも投稿できる)",
        low: 0,
        high: 50,
        prior: 0.4,
      },
    ],
    zones: {
      南区: { extent: 32, level: 1.6, rain: 260, reports: 44 },
      中央区: { extent: 15, level: 0.8, rain: 210, reports: 20 },
      北区: { extent: 1, level: 0, rain: 190, reports: 6 },
    },
    supportDays: 30,
    payout: {
      base: 120,
      severityMultiplier: { SEVERE: 2, MODERATE: 1 },
      repeatBonus: 60,
      householdCap: 280,
    },
  },
];

export function findDisaster(id: string) {
  return DISASTERS.find((d) => d.id === id);
}
