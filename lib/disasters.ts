/**
 * デモ用の災害データ(すべて架空)。
 * 被害オラクルができたら、area ごとの被害区分をオラクルの判定結果に差し替える。
 */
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
};

export const DISASTERS: Disaster[] = [
  {
    id: "2026-HEATWAVE",
    name: "架空市 熱波災害 2026",
    affectedAreas: { 北区: "SEVERE", 中央区: "MODERATE" },
    supportDays: 30,
  },
  {
    id: "2026-FLOOD",
    name: "架空市 豪雨災害 2026",
    affectedAreas: { 南区: "SEVERE", 中央区: "MODERATE" },
    supportDays: 30,
  },
];

export function findDisaster(id: string) {
  return DISASTERS.find((d) => d.id === id);
}
