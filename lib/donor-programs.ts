/**
 * 寄付者の種類と、種類ごとの給付ルール。
 *
 * 国・県・NGO の資金は同じ世帯に重ねて配分できる。上限は寄付者の種類ごとに別々で、
 * ある種類の配分が、ほかの種類の上限を使うことはない。
 * クライアント(画面の試算)とサーバー(Escrow 作成時の検証)の両方で使うので、純粋な関数だけにする。
 */
import type { Disaster } from "./disasters";
import type { PayoutRule } from "./payout-rules";

export const DONOR_PROGRAM_IDS = ["national", "prefecture", "ngo"] as const;
export type DonorProgramId = (typeof DONOR_PROGRAM_IDS)[number];

export type DonorProgram = {
  id: DonorProgramId;
  label: string;
  /** ルールの説明(画面に出す) */
  description: string;
};

export const DONOR_PROGRAMS: Record<DonorProgramId, DonorProgram> = {
  national: {
    id: "national",
    label: "国",
    description:
      "基本給付。災害ごとのルール(基本額 × 被害区分 + 繰り返し被災の上乗せ、世帯の上限)に従う",
  },
  prefecture: {
    id: "prefecture",
    label: "県",
    description: "見舞金。被害区分にかかわらず、認定された世帯に一律 50",
  },
  ngo: {
    id: "ngo",
    label: "NGO",
    description:
      "重点支援。重度の世帯に 40、繰り返し被災した世帯に 40 を上乗せ(上限 80)。中度で初めての被災は対象外",
  },
};

/** 国以外の寄付者のルール。国のルールは災害ごとに決める(Disaster.payout)。 */
const PREFECTURE_RULE: PayoutRule = {
  base: 50,
  severityMultiplier: { SEVERE: 1, MODERATE: 1 },
  repeatBonus: 0,
  householdCap: 50,
};

const NGO_RULE: PayoutRule = {
  base: 40,
  severityMultiplier: { SEVERE: 1, MODERATE: 0 },
  repeatBonus: 40,
  householdCap: 80,
};

export function programRule(
  program: DonorProgramId,
  disaster: Disaster,
): PayoutRule {
  switch (program) {
    case "national":
      return disaster.payout;
    case "prefecture":
      return PREFECTURE_RULE;
    case "ngo":
      return NGO_RULE;
  }
}

export function isDonorProgram(value: unknown): value is DonorProgramId {
  return DONOR_PROGRAM_IDS.includes(value as DonorProgramId);
}

/** 種類の記録が無い(この仕組みより前の)寄付者と Escrow は、国として扱う。 */
export function programOf(value: unknown): DonorProgramId {
  return isDonorProgram(value) ? value : "national";
}
