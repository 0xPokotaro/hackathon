/**
 * 給付額のルールエンジン。
 *
 * 1世帯(= 受益者のウォレット1つ)が1つの災害で、1種類の寄付者(国・県・NGO)から受け取れる額を、
 * 次の順で決める。ルールは寄付者の種類ごとに違う(lib/donor-programs.ts)。
 *   1. 基本額 × 被害区分の係数
 *   2. 繰り返し被災した世帯なら上乗せ
 *   3. 世帯ごとの上限で頭打ち
 * 同じ種類の寄付者が複数いて同じ世帯に配分してもよいが、その種類の合計がこの額を超えないようにする。
 *
 * クライアント(画面の試算)とサーバー(Escrow 作成時の検証)の両方で使うので、純粋な関数だけにする。
 */
import { type CredentialInfo, parseDisasterCredential } from "./credentials";
import type { Severity } from "./disasters";
import { type DonorProgramId, programOf } from "./donor-programs";

export type PayoutRule = {
  /** 1世帯あたりの基本額(RLUSD) */
  base: number;
  /** 被害区分ごとの係数 */
  severityMultiplier: Record<Severity, number>;
  /** 繰り返し被災した世帯への上乗せ額(RLUSD) */
  repeatBonus: number;
  /** 1世帯がこの災害でこの種類の寄付者から受け取れる上限(RLUSD、同じ種類の寄付者の合計) */
  householdCap: number;
};

export type Entitlement = {
  severity: Severity;
  repeat: boolean;
  base: number;
  multiplier: number;
  bonus: number;
  /** 上限をかける前の額 */
  uncapped: number;
  cap: number;
  /** この世帯がこの災害で受け取れる額 */
  amount: number;
};

/** RLUSD の額を小数6桁に丸める(浮動小数の誤差を比較に持ち込まない)。 */
export function roundAmount(value: number) {
  return Math.round(value * 1e6) / 1e6;
}

export function computeEntitlement(
  rule: PayoutRule,
  severity: Severity,
  repeat: boolean,
): Entitlement {
  const multiplier = rule.severityMultiplier[severity];
  const bonus = repeat ? rule.repeatBonus : 0;
  const uncapped = roundAmount(rule.base * multiplier + bonus);
  return {
    severity,
    repeat,
    base: rule.base,
    multiplier,
    bonus,
    uncapped,
    cap: rule.householdCap,
    amount: Math.min(uncapped, rule.householdCap),
  };
}

/**
 * 繰り返し被災した世帯か。同じ自治体から、別の災害の受給資格を受け取ったことがあれば該当する。
 * 過去の災害の資格は期限切れでもよい(被災した事実は変わらないため)。
 */
export function isRepeatHousehold(input: {
  credentials: CredentialInfo[];
  subject: string;
  municipality: string;
  disasterId: string;
}) {
  return input.credentials.some((c) => {
    if (c.subject !== input.subject || c.issuer !== input.municipality) {
      return false;
    }
    if (!c.accepted) return false;
    const parsed = parseDisasterCredential(c.type);
    return parsed !== null && parsed.disasterId !== input.disasterId;
  });
}

/** 配分済みの額を数えるのに使う、Escrow の最小限の情報。 */
export type AllocatedEscrow = {
  destination: string;
  disasterId: string | null;
  /** 寄付者の種類。記録が無い Escrow は国として数える */
  program: DonorProgramId | null;
  tokenIssuer: string | null;
  value: string;
  outcome: "active" | "finished" | "cancelled";
  /** UNIX ミリ秒 */
  cancelAfter: number | null;
};

/**
 * この世帯にこの災害で、この種類の寄付者が配分済みの額(同じ種類の寄付者の合計)。
 * 給付済みと、まだ受け取れる Escrow を数える。返還済みと期限切れ(もう給付できない)は数えない。
 */
export function allocatedAmount(input: {
  escrows: AllocatedEscrow[];
  destination: string;
  disasterId: string;
  program: DonorProgramId;
  tokenIssuer: string;
  now: number;
}) {
  let sum = 0;
  for (const e of input.escrows) {
    if (
      e.destination !== input.destination ||
      e.disasterId !== input.disasterId ||
      programOf(e.program) !== input.program ||
      e.tokenIssuer !== input.tokenIssuer
    ) {
      continue;
    }
    if (e.outcome === "cancelled") continue;
    if (
      e.outcome === "active" &&
      e.cancelAfter !== null &&
      input.now >= e.cancelAfter
    ) {
      continue;
    }
    sum += Number(e.value);
  }
  return roundAmount(sum);
}

export type PayoutQuote = Entitlement & {
  allocated: number;
  /** これから配分できる残り */
  remaining: number;
};

export function quotePayout(input: {
  rule: PayoutRule;
  severity: Severity;
  repeat: boolean;
  allocated: number;
}): PayoutQuote {
  const entitlement = computeEntitlement(
    input.rule,
    input.severity,
    input.repeat,
  );
  return {
    ...entitlement,
    allocated: input.allocated,
    remaining: Math.max(0, roundAmount(entitlement.amount - input.allocated)),
  };
}

/** 給付額の内訳を1行で表す(例: 100 × 2.5 + 80 = 330 → 上限 300)。 */
export function describeEntitlement(e: Entitlement) {
  const formula = `${e.base} × ${e.multiplier}${e.bonus ? ` + ${e.bonus}` : ""} = ${e.uncapped}`;
  return e.uncapped > e.cap ? `${formula} → 上限 ${e.cap}` : formula;
}
