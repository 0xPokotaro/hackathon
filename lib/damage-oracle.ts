/**
 * 被害オラクル: 複数のデータを組み合わせて、ゾーン(エリア)ごとの被害スコアと被害区分を決める。
 *
 * 1. データごとに、観測値を 0〜1 に正規化する(low 以下で 0、high 以上で 1)。
 * 2. データの事前の信頼度(prior)を重みにして、加重平均でスコアを出す。
 * 3. ほかのデータと食い違うデータほど信頼度を下げて(ガウス重み)、加重平均を出し直す。
 *    これを数回くり返す。1つのデータだけが外れた値を示しても(水増しされた被害報告など)、
 *    スコアが引きずられにくい。
 * 4. スコア(0〜100)を被害区分に変換する。SEVERE_MIN 以上で重度、MODERATE_MIN 以上で中度、
 *    それ未満は対象外。
 *
 * どの値も合成データ。モデルは学習済みの機械学習ではなく、根拠をすべて説明できる重み付けの統合にしている。
 * クライアント(判定の表示)とサーバー(受給資格の発行)の両方で使うので、純粋な関数だけにする。
 */
import type { Area, Disaster, Severity } from "./disasters";

export type SignalDefinition = {
  id: string;
  label: string;
  unit: string;
  /** データの出どころ(すべて合成データ) */
  source: string;
  /** この値以下で被害なし(0) */
  low: number;
  /** この値以上で被害最大(1) */
  high: number;
  /** 事前の信頼度(0〜1)。観測の精度と、改ざんのされにくさで決める */
  prior: number;
};

export const SEVERE_MIN = 65;
export const MODERATE_MIN = 35;

/** 食い違いに対する許容幅(正規化した値の標準偏差) */
const SIGMA = 0.25;
const ITERATIONS = 5;

export type SignalContribution = {
  signal: SignalDefinition;
  value: number;
  /** 0〜1 に正規化した値 */
  normalized: number;
  /** 食い違いで補正したあとの信頼度 */
  trust: number;
  /** スコアへの寄与の割合(0〜1、合計 1) */
  share: number;
};

export type ZoneAssessment = {
  area: Area;
  /** 0〜100 */
  score: number;
  /** 信頼度の補正をしない、単純な加重平均のスコア(比較用) */
  naiveScore: number;
  severity: Severity | null;
  contributions: SignalContribution[];
};

function normalize(value: number, s: SignalDefinition) {
  const x = (value - s.low) / (s.high - s.low);
  return Math.min(1, Math.max(0, x));
}

function weightedMean(xs: number[], ws: number[]) {
  const total = ws.reduce((a, b) => a + b, 0);
  if (total === 0) return 0;
  return xs.reduce((sum, x, i) => sum + x * ws[i], 0) / total;
}

export function severityFromScore(score: number): Severity | null {
  if (score >= SEVERE_MIN) return "SEVERE";
  if (score >= MODERATE_MIN) return "MODERATE";
  return null;
}

/** 1つのゾーンの観測値からスコアを出す。 */
export function assessZone(
  area: Area,
  signals: SignalDefinition[],
  observations: Record<string, number>,
): ZoneAssessment {
  const used = signals.filter((s) => observations[s.id] !== undefined);
  const xs = used.map((s) => normalize(observations[s.id], s));
  const priors = used.map((s) => s.prior);
  let weights = priors;
  let fused = weightedMean(xs, weights);
  const naive = fused;
  for (let i = 0; i < ITERATIONS; i++) {
    weights = priors.map(
      (p, j) => p * Math.exp(-((xs[j] - fused) ** 2) / (2 * SIGMA ** 2)),
    );
    fused = weightedMean(xs, weights);
  }
  const total = weights.reduce((a, b) => a + b, 0);
  const score = Math.round(fused * 100);
  return {
    area,
    score,
    naiveScore: Math.round(naive * 100),
    severity: severityFromScore(score),
    contributions: used.map((signal, j) => ({
      signal,
      value: observations[signal.id],
      normalized: xs[j],
      trust: weights[j],
      share: total === 0 ? 0 : weights[j] / total,
    })),
  };
}

/** 災害の全ゾーンを判定する。 */
export function assessDisaster(disaster: Disaster): ZoneAssessment[] {
  return (Object.keys(disaster.zones) as Area[]).map((area) =>
    assessZone(area, disaster.signals, disaster.zones[area] ?? {}),
  );
}

/** ゾーンの被害区分。対象外なら null。 */
export function zoneSeverity(disaster: Disaster, area: Area): Severity | null {
  const observations = disaster.zones[area];
  if (!observations) return null;
  return assessZone(area, disaster.signals, observations).severity;
}
