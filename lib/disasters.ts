/**
 * デモ用の災害データ(すべて架空)。
 * 被害オラクルができたら、area ごとの被害区分をオラクルの判定結果に差し替える。
 */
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
  /** 被災エリアと被害区分。載っていないエリアは対象外。 */
  affectedAreas: Partial<Record<Area, Severity>>;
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
    affectedAreas: { 北区: "SEVERE", 中央区: "MODERATE" },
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
    affectedAreas: { 南区: "SEVERE", 中央区: "MODERATE" },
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
